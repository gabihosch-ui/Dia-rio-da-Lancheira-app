import { TERMS_VERSION } from '@/content/legal-texts';

/** Verdadeiro quando a pessoa ainda não aceitou a versão atual dos Termos e da Política. */
export function needsTermsAcceptance(acceptedVersion: string | null | undefined): boolean {
  return acceptedVersion !== TERMS_VERSION;
}
