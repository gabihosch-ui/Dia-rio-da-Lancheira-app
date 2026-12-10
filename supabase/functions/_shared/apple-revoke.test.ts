import { webcrypto } from 'node:crypto';

import { appleConfigFromEnv, createAppleClientSecret, revokeAppleWithCode, type AppleConfig } from './apple-revoke';
import { deleteSubscriber } from './revenuecat';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;

async function testConfig(): Promise<{ cfg: AppleConfig; publicKey: CryptoKey }> {
  const pair = (await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pkcs8 = Buffer.from(await subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----`;
  return {
    cfg: { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem, clientId: 'br.com.diariodalancheira.app' },
    publicKey: pair.publicKey,
  };
}

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
const res = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe('Entrar com a Apple: revogação na exclusão de conta', () => {
  it('gera client_secret ES256 válido, de 5 minutos, para o app', async () => {
    const { cfg, publicKey } = await testConfig();
    const jwt = await createAppleClientSecret(cfg, new Date('2026-12-10T12:00:00Z'), subtle);
    const [h, p, s] = jwt.split('.');
    expect(decode(h)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(decode(p)).toEqual({
      iss: 'TEAM123456',
      iat: 1796904000,
      exp: 1796904300,
      aud: 'https://appleid.apple.com',
      sub: 'br.com.diariodalancheira.app',
    });
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      Buffer.from(s, 'base64url'),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });

  it('aceita a chave .p8 com quebras de linha escapadas (como fica no segredo)', async () => {
    const { cfg } = await testConfig();
    const escaped = { ...cfg, privateKey: cfg.privateKey.replace(/\n/g, '\\n') };
    await expect(createAppleClientSecret(escaped, new Date(), subtle)).resolves.toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
  });

  it('troca o código e revoga o refresh_token', async () => {
    const { cfg } = await testConfig();
    const calls: { url: string; body: URLSearchParams }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: new URLSearchParams(String(init.body)) });
      return url.endsWith('/auth/token') ? res(200, { refresh_token: 'rt-1', access_token: 'at-1' }) : res(200);
    }) as unknown as typeof fetch;
    expect(await revokeAppleWithCode('codigo', cfg, fetchFn, subtle)).toBe('revogado');
    expect(calls.map((c) => c.url)).toEqual(['https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/revoke']);
    expect(calls[0].body.get('grant_type')).toBe('authorization_code');
    expect(calls[0].body.get('code')).toBe('codigo');
    expect(calls[1].body.get('token')).toBe('rt-1');
    expect(calls[1].body.get('token_type_hint')).toBe('refresh_token');
  });

  it('não chama a Apple sem configuração ou sem código, e não lança em erro', async () => {
    const { cfg } = await testConfig();
    const never = jest.fn() as unknown as typeof fetch;
    expect(await revokeAppleWithCode('c', null, never, subtle)).toBe('sem_configuracao');
    expect(await revokeAppleWithCode(undefined, cfg, never, subtle)).toBe('sem_codigo');
    expect(never).not.toHaveBeenCalled();
    const boom = (async () => {
      throw new Error('rede');
    }) as unknown as typeof fetch;
    expect(await revokeAppleWithCode('c', cfg, boom, subtle)).toBe('falhou');
    expect(await revokeAppleWithCode('c', cfg, (async () => res(400)) as unknown as typeof fetch, subtle)).toBe('falhou');
  });

  it('lê a configuração dos segredos só quando todos existem', () => {
    const env: Record<string, string> = { APPLE_TEAM_ID: 't', APPLE_KEY_ID: 'k', APPLE_PRIVATE_KEY: 'p' };
    expect(appleConfigFromEnv((k) => env[k])).toBeNull();
    env.APPLE_CLIENT_ID = 'br.com.diariodalancheira.app';
    expect(appleConfigFromEnv((k) => env[k])).toEqual({ teamId: 't', keyId: 'k', privateKey: 'p', clientId: 'br.com.diariodalancheira.app' });
  });
});

describe('RevenueCat: apagar a pessoa na exclusão de conta', () => {
  it('usa DELETE com a chave secreta e trata 404 como já apagado', async () => {
    const seen: RequestInit[] = [];
    const ok = (async (_u: string, init: RequestInit) => (seen.push(init), res(200))) as unknown as typeof fetch;
    expect(await deleteSubscriber('abc', 'sk_test', ok)).toBe('apagado');
    expect(seen[0].method).toBe('DELETE');
    expect((seen[0].headers as Record<string, string>).Authorization).toBe('Bearer sk_test');
    expect(await deleteSubscriber('abc', 'sk', (async () => res(404)) as unknown as typeof fetch)).toBe('inexistente');
    await expect(deleteSubscriber('abc', 'sk', (async () => res(500)) as unknown as typeof fetch)).rejects.toThrow('revenuecat_500');
  });
});
