/**
 * Sessão de login (Supabase Auth) e dados da conta da pessoa logada.
 * A sessão fica no armazenamento seguro do aparelho (ver lib/secure-session-storage).
 */
import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { TERMS_VERSION } from '@/content/legal-texts';
import { authErrorMessage } from '@/lib/auth-errors';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { disablePushForThisDevice } from '@/lib/push';
import { needsTermsAcceptance } from '@/lib/terms';
import type { EnabledProviders, SocialProvider } from '@/lib/social-auth';
import {
  completeProfileAfterSocialLogin,
  loadMyAccount,
  recordTermsAcceptance,
  type MyAccount,
} from '@/services/account';
import { loadEnabledProviders, signInWithProvider } from '@/services/social-login';

type Result = { ok: true } | { ok: false; message: string };
/** cancelled = a pessoa fechou a tela do Google/Apple: não mostrar erro. */
type SocialSignInResult = { ok: true } | { ok: false; cancelled: boolean; message: string };
type SignUpResult = { ok: true; needsEmailConfirmation: boolean } | { ok: false; message: string };

/** Sem resposta do servidor neste tempo, o app abre mesmo assim (a conta termina de carregar depois). */
const ACCOUNT_WAIT_MS = 5000;

interface AuthContextValue {
  isConfigured: boolean;
  /** Abrindo o app: a sessão guardada e a conta dela ainda não foram lidas. */
  isLoading: boolean;
  /** Acabou de entrar e a conta ainda não carregou: não dá para saber qual é a primeira tela. */
  accountPending: boolean;
  /** Termos/Política ainda não aceitos na versão atual. */
  mustAcceptTerms: boolean;
  session: Session | null;
  account: MyAccount | null;
  accountError: string | null;
  refreshAccount: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<Result>;
  /** Botões de login social disponíveis (ligados no Supabase e no aparelho). */
  socialProviders: EnabledProviders;
  signInWithSocial: (provider: SocialProvider) => Promise<SocialSignInResult>;
  signUp: (input: { email: string; password: string; fullName: string; publicName: string }) => Promise<SignUpResult>;
  requestPasswordReset: (email: string) => Promise<Result>;
  updatePassword: (password: string) => Promise<Result>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [readingSession, setReadingSession] = useState(isSupabaseConfigured);
  /** Pessoa que já estava logada quando o app abriu. */
  const [storedUserId, setStoredUserId] = useState<string | null>(null);
  /** Pessoa cuja conta já carregou (ou demorou demais). */
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);
  const [account, setAccount] = useState<MyAccount | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [socialProviders, setSocialProviders] = useState<EnabledProviders>({ google: false, apple: false });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    void loadEnabledProviders().then(setSocialProviders);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const sb = getSupabase();
    sb.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session);
        setStoredUserId(data.session?.user.id ?? null);
      })
      .finally(() => setReadingSession(false));
    const { data } = sb.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  const accountPending = !!userId && resolvedUserId !== userId;
  const isLoading = readingSession || (accountPending && storedUserId === userId);
  // (acceptedTermsVersion undefined = servidor sem a migração 10: não bloqueia.)
  const mustAcceptTerms =
    !!session &&
    !!account &&
    account.acceptedTermsVersion !== undefined &&
    needsTermsAcceptance(account.acceptedTermsVersion);

  const load = useCallback(
    (s: Session) =>
      loadMyAccount(s).then(
        (loaded) => {
          setAccount(loaded);
          setAccountError(null);
        },
        (e: unknown) => setAccountError(e instanceof Error ? e.message : 'Não foi possível carregar seu perfil.'),
      ),
    [],
  );

  const refreshAccount = useCallback(async () => {
    if (session) await load(session);
  }, [session, load]);

  // Carrega a conta quando a pessoa logada muda (não a cada renovação de token).
  useEffect(() => {
    if (!session || !userId) return;
    let current = true;
    const resolve = () => {
      if (current) setResolvedUserId(userId);
    };
    const timer = setTimeout(resolve, ACCOUNT_WAIT_MS);
    void load(session).finally(resolve);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, load]);

  const signIn = useCallback(async (email: string, password: string): Promise<Result> => {
    const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
    return error ? { ok: false, message: authErrorMessage(error) } : { ok: true };
  }, []);

  const signInWithSocial = useCallback(
    async (provider: SocialProvider): Promise<SocialSignInResult> => {
      const r = await signInWithProvider(provider);
      if (!r.ok) return r;
      try {
        await completeProfileAfterSocialLogin(r.session, r.suggestedFullName);
        await load(r.session);
      } catch {
        // O login já valeu; o nome pode ser ajustado depois em Editar perfil.
      }
      return { ok: true };
    },
    [load],
  );

  const signUp = useCallback<AuthContextValue['signUp']>(async ({ email, password, fullName, publicName }) => {
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      // A versão aceita no cadastro vai junto: se o projeto exigir confirmação por e-mail,
      // o aceite é gravado no servidor no primeiro acesso (tela aceitar-termos), sem perguntar de novo.
      options: { data: { nome: fullName.trim(), nome_publico: publicName.trim(), termos_versao: TERMS_VERSION } },
    });
    if (error) return { ok: false, message: authErrorMessage(error) };
    // Sem sessão = o projeto exige confirmação por e-mail.
    if (!data.session || !data.user) return { ok: true, needsEmailConfirmation: true };
    try {
      await recordTermsAcceptance();
    } catch {
      // O aceite é registrado novamente no próximo acesso se falhar agora.
    }
    return { ok: true, needsEmailConfirmation: false };
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<Result> => {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: Linking.createURL('/redefinir-senha'),
    });
    // Mesmo que o e-mail não exista, respondemos igual (não revela quem tem conta).
    if (error && error.code !== 'user_not_found') return { ok: false, message: authErrorMessage(error) };
    return { ok: true };
  }, []);

  const updatePassword = useCallback(async (password: string): Promise<Result> => {
    const { error } = await getSupabase().auth.updateUser({ password });
    return error ? { ok: false, message: authErrorMessage(error) } : { ok: true };
  }, []);

  const signOut = useCallback(async () => {
    // Este aparelho deixa de receber avisos da conta que está saindo.
    await disablePushForThisDevice();
    await getSupabase().auth.signOut();
    setAccount(null);
    setStoredUserId(null);
    setResolvedUserId(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isConfigured: isSupabaseConfigured,
      isLoading,
      accountPending,
      mustAcceptTerms,
      session,
      account: session ? account : null,
      accountError,
      refreshAccount,
      signIn,
      socialProviders,
      signInWithSocial,
      signUp,
      requestPasswordReset,
      updatePassword,
      signOut,
    }),
    [
      isLoading,
      accountPending,
      mustAcceptTerms,
      session,
      account,
      accountError,
      refreshAccount,
      signIn,
      socialProviders,
      signInWithSocial,
      signUp,
      requestPasswordReset,
      updatePassword,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de AuthProvider');
  return ctx;
}
