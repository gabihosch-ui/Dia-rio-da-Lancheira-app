/**
 * Regras puras do login com Google e Apple (sem chamadas de rede), testadas em social-auth.test.ts.
 */

export type SocialProvider = 'google' | 'apple';

export interface EnabledProviders {
  google: boolean;
  apple: boolean;
}

/**
 * Lê a resposta pública de `/auth/v1/settings` do Supabase e diz quais provedores
 * estão ligados no painel. Assim os botões só aparecem depois que a configuração
 * do Supabase estiver pronta (sem depender de uma flag no app).
 */
export function enabledProvidersFromSettings(settings: unknown): EnabledProviders {
  const external = (settings as { external?: Record<string, unknown> } | null)?.external ?? {};
  return { google: external.google === true, apple: external.apple === true };
}

export type AuthRedirect =
  | { kind: 'tokens'; access_token: string; refresh_token: string }
  | { kind: 'error'; message: string }
  | null;

/**
 * Lê o endereço de retorno do login (Google) ou do link de recuperação de senha.
 * O Supabase devolve os tokens no fragmento (#) e os erros no fragmento ou na query (?).
 */
export function parseAuthRedirect(url: string | null | undefined): AuthRedirect {
  if (!url) return null;
  const [beforeHash, hash = ''] = url.split('#');
  const query = beforeHash.split('?')[1] ?? '';
  const params = new URLSearchParams(hash);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (access_token && refresh_token) return { kind: 'tokens', access_token, refresh_token };
  const err = params.get('error') ?? new URLSearchParams(query).get('error');
  if (err) {
    const description = params.get('error_description') ?? new URLSearchParams(query).get('error_description');
    return { kind: 'error', message: description ?? err };
  }
  return null;
}

/** Nome completo enviado pelo Google (ou pelo app, no caso da Apple), aparado e limitado. */
export function fullNameFromMetadata(meta: Record<string, unknown> | null | undefined): string {
  const raw = [meta?.full_name, meta?.name].find((v) => typeof v === 'string' && v.trim());
  return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
}

/** Sugere o nome público a partir do nome completo: o primeiro nome (2 a 40 caracteres). */
export function publicNameFromFullName(fullName: string): string | null {
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  const candidate = first.length >= 2 ? first : fullName.trim();
  if (candidate.length < 2) return null;
  return candidate.slice(0, 40);
}

/** O banco cria "Membro xxxx" quando o cadastro chega sem nome público (caso do Google e da Apple). */
export function isPlaceholderPublicName(name: string): boolean {
  return /^Membro [0-9a-f]{4}$/i.test(name);
}

/** Formas de login da conta (ex.: ['email', 'google']), para escolher como confirmar a identidade. */
export function accountProviders(appMetadata: Record<string, unknown> | null | undefined): string[] {
  const list = appMetadata?.providers;
  if (Array.isArray(list)) return list.filter((p): p is string => typeof p === 'string');
  return typeof appMetadata?.provider === 'string' ? [appMetadata.provider] : [];
}
