// Revogação do "Entrar com a Apple" quando a pessoa exclui a conta (exigência da Apple,
// App Review Guideline 5.1.1(v)). SERVIDOR APENAS. Sem dependências do Deno: testado com o Jest.
//
// Fluxo: o app pede um login novo com a Apple antes de excluir e envia o "authorizationCode".
// Aqui trocamos o código por um refresh_token e o revogamos.
// Docs: https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens
//       https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret

export const APPLE_AUTH = 'https://appleid.apple.com';

export interface AppleConfig {
  teamId: string;
  keyId: string;
  /** Conteúdo do arquivo .p8 (PEM PKCS#8). */
  privateKey: string;
  /** Bundle ID do app (login nativo no iPhone). */
  clientId: string;
}

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64urlJson = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

function pemToPkcs8(pem: string): Uint8Array {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\\n|\s/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** JWT ES256 de 5 minutos usado como client_secret nas chamadas à Apple. */
export async function createAppleClientSecret(
  cfg: AppleConfig,
  now: Date = new Date(),
  subtle: SubtleCrypto = globalThis.crypto.subtle,
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  const header = { alg: 'ES256', kid: cfg.keyId };
  const payload = { iss: cfg.teamId, iat, exp: iat + 300, aud: APPLE_AUTH, sub: cfg.clientId };
  const input = `${b64urlJson(header)}.${b64urlJson(payload)}`;
  const key = await subtle.importKey(
    'pkcs8',
    pemToPkcs8(cfg.privateKey) as BufferSource,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  // WebCrypto devolve a assinatura no formato r||s (64 bytes), o mesmo exigido pelo JWT.
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(input)));
  return `${input}.${b64url(sig)}`;
}

export type RevokeResult = 'revogado' | 'sem_configuracao' | 'sem_codigo' | 'falhou';

/** Troca o código por um refresh_token e o revoga. Nunca lança: a exclusão da conta segue. */
export async function revokeAppleWithCode(
  code: string | null | undefined,
  cfg: AppleConfig | null,
  fetchFn: typeof fetch = fetch,
  subtle?: SubtleCrypto,
): Promise<RevokeResult> {
  if (!cfg) return 'sem_configuracao';
  if (!code || typeof code !== 'string' || code.length > 2000) return 'sem_codigo';
  try {
    const secret = await createAppleClientSecret(cfg, new Date(), subtle);
    const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const tok = await fetchFn(`${APPLE_AUTH}/auth/token`, {
      method: 'POST',
      headers,
      body: form({ client_id: cfg.clientId, client_secret: secret, code, grant_type: 'authorization_code' }),
    });
    if (!tok.ok) return 'falhou';
    const { refresh_token, access_token } = (await tok.json()) as { refresh_token?: string; access_token?: string };
    const token = refresh_token ?? access_token;
    if (!token) return 'falhou';
    const rev = await fetchFn(`${APPLE_AUTH}/auth/revoke`, {
      method: 'POST',
      headers,
      body: form({
        client_id: cfg.clientId,
        client_secret: secret,
        token,
        token_type_hint: refresh_token ? 'refresh_token' : 'access_token',
      }),
    });
    return rev.ok ? 'revogado' : 'falhou';
  } catch {
    return 'falhou';
  }
}

/** Lê a configuração dos segredos da função (todos obrigatórios; senão, null). */
export function appleConfigFromEnv(get: (k: string) => string | undefined): AppleConfig | null {
  const teamId = get('APPLE_TEAM_ID');
  const keyId = get('APPLE_KEY_ID');
  const privateKey = get('APPLE_PRIVATE_KEY');
  const clientId = get('APPLE_CLIENT_ID');
  return teamId && keyId && privateKey && clientId ? { teamId, keyId, privateKey, clientId } : null;
}
