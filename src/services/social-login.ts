/**
 * Login com Google (navegador seguro do sistema + Supabase OAuth) e com Apple
 * (tela nativa do iPhone + token de identidade validado pelo Supabase).
 *
 * Segurança: o app nunca recebe nem guarda segredos do Google ou da Apple. O
 * Supabase valida o retorno do provedor e devolve a sessão; a identidade da
 * pessoa continua vindo do token (auth.uid()) no servidor.
 */
import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import {
  enabledProvidersFromSettings,
  parseAuthRedirect,
  type EnabledProviders,
  type SocialProvider,
} from '@/lib/social-auth';
import { getSupabase } from '@/lib/supabase';

export type SocialFailure = { ok: false; cancelled: boolean; message: string };
export type SocialResult =
  | { ok: true; session: Session; suggestedFullName: string; appleAuthorizationCode?: string | null }
  | SocialFailure;

const GENERIC = 'Não foi possível entrar agora. Tente novamente.';
const cancelled: SocialFailure = { ok: false, cancelled: true, message: '' };

function failed(message = GENERIC, detail?: string): SocialFailure {
  if (__DEV__ && detail) console.warn('[login social]', detail);
  return { ok: false, cancelled: false, message };
}

/** Quais botões mostrar: o provedor precisa estar ligado no Supabase e disponível no aparelho. */
export async function loadEnabledProviders(): Promise<EnabledProviders> {
  const none = { google: false, apple: false };
  if (Platform.OS === 'web') return none;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return none;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    if (!res.ok) return none;
    const enabled = enabledProvidersFromSettings(await res.json());
    const appleOnDevice = Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync());
    return { google: enabled.google, apple: enabled.apple && appleOnDevice };
  } catch {
    return none;
  }
}

/** Abre o Google no navegador seguro e devolve os tokens, sem ainda trocar a sessão do app. */
async function googleTokens(): Promise<{ ok: true; access_token: string; refresh_token: string } | SocialFailure> {
  const sb = getSupabase();
  // Retorno para o app (precisa estar em Supabase › Authentication › URL Configuration › Redirect URLs).
  const redirectTo = Linking.createURL('/auth-retorno');
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data?.url) return failed(GENERIC, error?.message);

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return cancelled;

  const parsed = parseAuthRedirect(result.url);
  if (parsed?.kind === 'tokens') return { ok: true, ...parsed };
  if (parsed?.kind === 'error' && /denied|cancel/i.test(parsed.message)) {
    return cancelled;
  }
  return failed(GENERIC, parsed?.kind === 'error' ? parsed.message : 'retorno sem tokens');
}

async function signInWithGoogle(): Promise<SocialResult> {
  const tokens = await googleTokens();
  if (!tokens.ok) return tokens;
  const { data, error } = await getSupabase().auth.setSession(tokens);
  if (error || !data.session) return failed(GENERIC, error?.message);
  return { ok: true, session: data.session, suggestedFullName: '' };
}

async function signInWithApple(): Promise<SocialResult> {
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (e) {
    if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return cancelled;
    return failed(GENERIC, e instanceof Error ? e.message : 'erro Apple');
  }
  if (!credential.identityToken) return failed(GENERIC, 'Apple sem identityToken');

  const { data, error } = await getSupabase().auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
  });
  if (error || !data.session) return failed(GENERIC, error?.message);

  // A Apple só envia o nome no PRIMEIRO login; ele não vem dentro do token.
  const suggestedFullName =
    credential.fullName?.givenName || credential.fullName?.familyName
      ? AppleAuthentication.formatFullName(credential.fullName)
      : '';
  return { ok: true, session: data.session, suggestedFullName, appleAuthorizationCode: credential.authorizationCode };
}

export function signInWithProvider(provider: SocialProvider): Promise<SocialResult> {
  return provider === 'google' ? signInWithGoogle() : signInWithApple();
}

/**
 * Confirma de novo a identidade (login recente), usado antes de excluir a conta de quem
 * entrou só com Google ou Apple e não tem senha. Recusa se voltar outra conta.
 */
export async function reauthenticateWithProvider(
  provider: SocialProvider,
  expectedUserId: string,
): Promise<{ ok: true; appleAuthorizationCode?: string | null } | SocialFailure> {
  const sb = getSupabase();
  const wrongAccount: SocialFailure = {
    ok: false,
    cancelled: false,
    message: `Use a mesma conta ${provider === 'google' ? 'Google' : 'Apple'} com que você entra no app.`,
  };

  if (provider === 'google') {
    const tokens = await googleTokens();
    if (!tokens.ok) return tokens;
    // Confere de quem é o token ANTES de trocar a sessão do app.
    const { data } = await sb.auth.getUser(tokens.access_token);
    if (data.user?.id !== expectedUserId) return wrongAccount;
    const { error } = await sb.auth.setSession(tokens);
    return error ? failed(GENERIC, error.message) : { ok: true };
  }

  const r = await signInWithApple();
  if (!r.ok) return r;
  if (r.session.user.id !== expectedUserId) {
    await sb.auth.signOut({ scope: 'local' });
    return wrongAccount;
  }
  // Usado pela exclusão de conta para revogar o acesso na Apple (exigência da App Store).
  return { ok: true, appleAuthorizationCode: r.appleAuthorizationCode ?? null };
}
