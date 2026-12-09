/** Textos e contas simples da aba Assinaturas (testados em subscriptions.test.ts). */

export type StatusAssinatura = 'ativa' | 'em_recuperacao' | 'cancelada_ate_fim' | 'expirada';
export type LojaAssinatura = 'apple' | 'google' | 'teste' | 'outra';

/** Preço do plano usado só para ESTIMAR a receita (antes de impostos e da comissão das lojas). */
export const PRECO_MENSAL = 24.9;

export const STATUS_LABEL: Record<StatusAssinatura, string> = {
  ativa: 'Ativa',
  em_recuperacao: 'Problema no pagamento',
  cancelada_ate_fim: 'Cancelada (acesso até o fim)',
  expirada: 'Expirada',
};

/** Classe visual (reaproveita as cores dos selos de receita). */
export const STATUS_PILL: Record<StatusAssinatura, string> = {
  ativa: 'publicada',
  em_recuperacao: 'rascunho',
  cancelada_ate_fim: 'rascunho',
  expirada: 'despublicada',
};

export const LOJA_LABEL: Record<LojaAssinatura, string> = {
  apple: 'App Store',
  google: 'Google Play',
  teste: 'Loja de testes',
  outra: 'Outra',
};

export const RESULTADO_LABEL: Record<string, string> = {
  sincronizado: 'Processado',
  ignorado: 'Ignorado',
  erro: 'Erro (a RevenueCat tenta de novo)',
};

/** Receita mensal estimada das assinaturas que vão renovar. */
export function receitaEstimada(renovam: number): string {
  return (Math.max(0, renovam) * PRECO_MENSAL).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
}
