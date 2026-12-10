/**
 * Conta da pessoa logada: perfil privado, perfil público, papéis e exclusão.
 * Toda a proteção está no banco (RLS): estas funções nunca enviam o ID do
 * usuário para decidir acesso — o Supabase usa o token da sessão.
 */
import type { AuthError, PostgrestError, Session } from '@supabase/supabase-js';

import { TERMS_VERSION } from '@/content/legal-texts';
import { fullNameFromMetadata, isPlaceholderPublicName, publicNameFromFullName } from '@/lib/social-auth';
import { getSupabase } from '@/lib/supabase';

export interface MyAccount {
  id: string;
  email: string;
  fullName: string;
  publicName: string;
  createdAt: string;
  acceptedTermsAt: string | null;
  /**
   * Versão dos termos aceita. `undefined` = o servidor ainda não tem a migração 10
   * (aí o app não pede o aceite de novo).
   */
  acceptedTermsVersion: string | null | undefined;
  roles: string[];
}

export class AccountError extends Error {}

function fail(e: PostgrestError | AuthError | null, fallback: string): never {
  // Não expor detalhes técnicos na tela; manter a mensagem amigável.
  if (__DEV__ && e) console.warn('[conta]', e.message);
  throw new AccountError(fallback);
}

type PrivateRow = { nome_completo: string; criado_em: string; aceitou_termos_em: string | null };

export async function loadMyAccount(session: Session): Promise<MyAccount> {
  const sb = getSupabase();
  const uid = session.user.id;
  const [privWithVersion, pub, roles] = await Promise.all([
    sb
      .from('perfis_privados')
      .select('nome_completo, criado_em, aceitou_termos_em, versao_termos')
      .eq('id', uid)
      .single<PrivateRow & { versao_termos: string | null }>(),
    sb.from('perfis_publicos').select('nome_publico').eq('id', uid).single(),
    sb.from('usuario_papeis').select('papel'),
  ]);
  // Coluna inexistente (42703) = migração 10 ainda não aplicada neste projeto.
  const priv =
    privWithVersion.error?.code === '42703'
      ? await sb.from('perfis_privados').select('nome_completo, criado_em, aceitou_termos_em').eq('id', uid).single<PrivateRow>()
      : privWithVersion;
  if (priv.error) fail(priv.error, 'Não foi possível carregar seu perfil.');
  if (pub.error) fail(pub.error, 'Não foi possível carregar seu perfil.');
  return {
    id: uid,
    email: session.user.email ?? '',
    fullName: priv.data.nome_completo,
    publicName: pub.data.nome_publico,
    createdAt: priv.data.criado_em,
    acceptedTermsAt: priv.data.aceitou_termos_em,
    acceptedTermsVersion: 'versao_termos' in priv.data ? (priv.data.versao_termos as string | null) : undefined,
    roles: (roles.data ?? []).map((r) => r.papel as string),
  };
}

export const NAME_LIMITS = { fullMax: 120, publicMin: 2, publicMax: 40 } as const;

export function validateNames(fullName: string, publicName: string): string | null {
  if (!fullName.trim()) return 'Informe seu nome.';
  if (fullName.trim().length > NAME_LIMITS.fullMax) return 'Nome muito longo.';
  const p = publicName.trim();
  if (p.length < NAME_LIMITS.publicMin || p.length > NAME_LIMITS.publicMax) {
    return `O nome público deve ter entre ${NAME_LIMITS.publicMin} e ${NAME_LIMITS.publicMax} caracteres.`;
  }
  return null;
}

export async function updateMyNames(userId: string, fullName: string, publicName: string) {
  const sb = getSupabase();
  const [a, b] = await Promise.all([
    sb.from('perfis_privados').update({ nome_completo: fullName.trim() }).eq('id', userId),
    sb.from('perfis_publicos').update({ nome_publico: publicName.trim() }).eq('id', userId),
  ]);
  if (a.error || b.error) fail(a.error ?? b.error, 'Não foi possível salvar. Tente novamente.');
}

/**
 * Registra no servidor o aceite da versão atual dos Termos e da Política
 * (data e hora do servidor, versão e auditoria). A pessoa vem do token.
 */
export async function recordTermsAcceptance() {
  const { error } = await getSupabase().rpc('aceitar_termos', { p_versao: TERMS_VERSION });
  if (error) fail(error, 'Não foi possível registrar o aceite dos termos.');
}

/** Cópia dos dados da própria pessoa (LGPD, art. 18), montada no servidor. */
export async function exportMyData(): Promise<Record<string, unknown>> {
  const { data, error } = await getSupabase().rpc('exportar_meus_dados');
  if (error || !data) fail(error, 'Não foi possível gerar a cópia dos seus dados agora. Tente novamente.');
  return data as Record<string, unknown>;
}

/**
 * Exclui a conta definitivamente. Antes, confirma a senha (o servidor exige
 * login recente) e então chama a Edge Function "excluir-conta".
 */
export async function deleteMyAccount(
  email: string,
  password: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const sb = getSupabase();
  const reauth = await sb.auth.signInWithPassword({ email, password });
  if (reauth.error) {
    return {
      ok: false,
      message:
        reauth.error.code === 'invalid_credentials' ? 'Senha incorreta.' : 'Não foi possível confirmar sua senha.',
    };
  }
  return invokeAccountDeletion();
}

/**
 * Chama a Edge Function "excluir-conta". Só funciona logo depois de confirmar a
 * identidade (senha, Google ou Apple): o servidor recusa logins com mais de 10 minutos.
 */
export async function invokeAccountDeletion(
  appleAuthorizationCode?: string | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const sb = getSupabase();
  const { error } = await sb.functions.invoke('excluir-conta', {
    method: 'POST',
    // Código do login com a Apple feito agora: o servidor revoga o acesso na Apple.
    body: appleAuthorizationCode ? { apple_authorization_code: appleAuthorizationCode } : {},
  });
  if (error) {
    if (__DEV__) console.warn('[conta] exclusão', error.message);
    return { ok: false, message: 'Não foi possível excluir a conta agora. Tente novamente.' };
  }
  // A conta não existe mais: limpa a sessão local.
  await sb.auth.signOut({ scope: 'local' });
  return { ok: true };
}

/**
 * Depois do login com Google ou Apple: o cadastro chega sem nome. Preenche o que estiver
 * faltando, sem nunca sobrescrever o que a pessoa já escolheu. O aceite dos termos e a
 * confirmação de idade são pedidos na tela "Termos e privacidade" (app/aceitar-termos).
 */
export async function completeProfileAfterSocialLogin(session: Session, suggestedFullName: string) {
  const sb = getSupabase();
  const uid = session.user.id;
  const [priv, pub] = await Promise.all([
    sb.from('perfis_privados').select('nome_completo').eq('id', uid).single(),
    sb.from('perfis_publicos').select('nome_publico').eq('id', uid).single(),
  ]);
  if (priv.error || pub.error) return;

  const name =
    suggestedFullName.trim().slice(0, NAME_LIMITS.fullMax) || fullNameFromMetadata(session.user.user_metadata);
  const tasks: PromiseLike<unknown>[] = [];
  if (!priv.data.nome_completo.trim() && name) {
    tasks.push(sb.from('perfis_privados').update({ nome_completo: name }).eq('id', uid));
  }
  const publicName = name ? publicNameFromFullName(name) : null;
  if (publicName && isPlaceholderPublicName(pub.data.nome_publico)) {
    tasks.push(sb.from('perfis_publicos').update({ nome_publico: publicName }).eq('id', uid));
  }
  // Se algo falhar agora, a pessoa ainda pode ajustar o nome em Perfil › Editar perfil.
  await Promise.all(tasks);
}
