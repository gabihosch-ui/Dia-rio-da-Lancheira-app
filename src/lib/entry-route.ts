export interface EntryState {
  signedIn: boolean;
  /** Logada, mas o app ainda não sabe se os Termos foram aceitos. */
  accountPending: boolean;
  mustAcceptTerms: boolean;
}

/**
 * Primeira tela liberada para a pessoa. Precisa combinar com as rotas protegidas de
 * `app/_layout.tsx`: mandar para uma tela bloqueada faz o app ir e voltar sem parar
 * (tela branca). `null` = ainda não dá para decidir.
 */
export function entryRoute(s: EntryState): '/' | '/entrar' | '/aceitar-termos' | null {
  if (!s.signedIn) return '/entrar';
  if (s.accountPending) return null;
  return s.mustAcceptTerms ? '/aceitar-termos' : '/';
}
