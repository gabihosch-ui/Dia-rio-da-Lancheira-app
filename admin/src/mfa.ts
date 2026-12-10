/**
 * Verificação em duas etapas (MFA, código de aplicativo autenticador) do painel.
 * A proteção de verdade está no banco: com "seguranca.mfa_equipe" ligada, os papéis só
 * valem em sessão aal2 (migração 10). Aqui só decidimos qual tela mostrar.
 */
export type Aal = 'aal1' | 'aal2';

export type MfaGate = 'ok' | 'challenge' | 'enroll';

export function mfaGate(input: { current: Aal | null; next: Aal | null; required: boolean }): MfaGate {
  // Já tem autenticador cadastrado e ainda não digitou o código nesta sessão: sempre pede.
  if (input.next === 'aal2' && input.current !== 'aal2') return 'challenge';
  // Exigido pela administração e a pessoa ainda não cadastrou: precisa cadastrar.
  if (input.required && input.current !== 'aal2') return 'enroll';
  return 'ok';
}

/** Aceita só 6 dígitos (o que os aplicativos autenticadores mostram). */
export function cleanTotpCode(raw: string): string | null {
  const code = raw.replace(/\s/g, '');
  return /^\d{6}$/.test(code) ? code : null;
}
