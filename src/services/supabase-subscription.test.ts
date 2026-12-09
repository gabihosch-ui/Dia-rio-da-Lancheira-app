import { toSubscriptionView } from './supabase-subscription';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

const NOW = new Date('2026-12-09T12:00:00Z');
const base = {
  status: 'ativa' as const,
  loja: 'apple' as const,
  sandbox: false,
  acesso_ate: '2027-01-08T12:00:00Z',
  expira_em: '2027-01-08T12:00:00Z',
  renovacao_automatica: true,
  gerenciar_url: 'https://apps.apple.com/account/subscriptions',
};

describe('assinatura vinda do servidor', () => {
  it('sem linha = sem assinatura', () => {
    expect(toSubscriptionView(null, NOW)).toEqual({ state: 'nenhuma', platform: null, currentPeriodEnd: null });
  });
  it('ativa mostra próxima renovação', () => {
    expect(toSubscriptionView(base, NOW)).toMatchObject({
      state: 'ativa',
      platform: 'apple',
      currentPeriodEnd: base.expira_em,
      autoRenew: true,
    });
  });
  it('em recuperação mostra o fim da carência', () => {
    const v = toSubscriptionView(
      { ...base, status: 'em_recuperacao', expira_em: '2026-12-08T12:00:00Z', acesso_ate: '2026-12-14T12:00:00Z' },
      NOW,
    );
    expect(v.currentPeriodEnd).toBe('2026-12-14T12:00:00Z');
  });
  it('prazo vencido aparece como expirada mesmo antes do servidor atualizar', () => {
    const v = toSubscriptionView({ ...base, acesso_ate: '2026-12-01T00:00:00Z' }, NOW);
    expect(v.state).toBe('expirada');
    expect(v.autoRenew).toBe(false);
  });
  it('loja desconhecida não vira plataforma', () => {
    expect(toSubscriptionView({ ...base, loja: 'outra' }, NOW).platform).toBeNull();
  });
});
