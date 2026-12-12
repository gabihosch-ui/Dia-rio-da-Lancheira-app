/**
 * O modo demonstração (sem Supabase, com dados fictícios) só existe em
 * desenvolvimento. Numa versão compilada para as lojas, a falta da
 * configuração bloqueia o app em vez de mostrar dados de mentira.
 */
export function isDemoBlocked(isConfigured: boolean, isDev: boolean): boolean {
  return !isConfigured && !isDev;
}
