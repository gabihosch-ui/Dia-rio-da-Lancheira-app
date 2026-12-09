import {
  deriveSubscription,
  fetchSubscriber,
  isAuthorized,
  parseWebhook,
  RevenueCatError,
  type RcSubscriberResponse,
} from './revenuecat';

const U1 = '6f1c1a8e-2b7a-4a51-9a1e-0a4b7c2d9e11';
const U2 = '0d2e7b55-4f0a-4c6e-8f3a-1b2c3d4e5f60';
const NOW = new Date('2026-12-09T12:00:00Z');

function subscriber(over: Partial<Record<string, unknown>> = {}, ent: Record<string, unknown> = {}): RcSubscriberResponse {
  return {
    subscriber: {
      management_url: 'https://apps.apple.com/account/subscriptions',
      entitlements: {
        clube: {
          product_identifier: 'clube_mensal',
          expires_date: '2027-01-08T12:00:00Z',
          grace_period_expires_date: null,
          purchase_date: '2026-12-08T12:00:00Z',
          ...ent,
        },
      },
      subscriptions: {
        clube_mensal: {
          store: 'app_store',
          is_sandbox: false,
          purchase_date: '2026-12-08T12:00:00Z',
          original_purchase_date: '2026-11-08T12:00:00Z',
          expires_date: '2027-01-08T12:00:00Z',
          unsubscribe_detected_at: null,
          billing_issues_detected_at: null,
          refunded_at: null,
          ...over,
        },
      },
    },
  };
}

describe('RevenueCat: autorização do aviso', () => {
  const secret = 'segredo-bem-longo-para-o-webhook-123';
  it('aceita o valor puro ou com Bearer', () => {
    expect(isAuthorized(secret, secret)).toBe(true);
    expect(isAuthorized(`Bearer ${secret}`, secret)).toBe(true);
  });
  it('recusa valor errado, ausente ou segredo fraco/não configurado', () => {
    expect(isAuthorized('Bearer outro', secret)).toBe(false);
    expect(isAuthorized(null, secret)).toBe(false);
    expect(isAuthorized('curto', 'curto')).toBe(false);
    expect(isAuthorized(secret, undefined)).toBe(false);
  });
});

describe('RevenueCat: leitura do aviso', () => {
  it('lê uma compra e identifica a conta do app', () => {
    const w = parseWebhook({
      api_version: '1.0',
      event: {
        id: 'ev-1',
        type: 'INITIAL_PURCHASE',
        app_user_id: U1.toUpperCase(),
        product_id: 'clube_mensal',
        environment: 'SANDBOX',
        event_timestamp_ms: NOW.getTime(),
      },
    });
    expect(w).toEqual({
      eventId: 'ev-1',
      type: 'INITIAL_PURCHASE',
      userIds: [U1],
      productId: 'clube_mensal',
      sandbox: true,
      occurredAt: NOW.toISOString(),
    });
  });
  it('ignora ids anônimos da RevenueCat', () => {
    expect(parseWebhook({ event: { id: 'e', type: 'RENEWAL', app_user_id: '$RCAnonymousID:abc' } })?.userIds).toEqual([]);
  });
  it('usa o id original quando o atual não é do app', () => {
    expect(
      parseWebhook({ event: { id: 'e', type: 'RENEWAL', app_user_id: '$RCAnonymousID:abc', original_app_user_id: U2 } })
        ?.userIds,
    ).toEqual([U2]);
  });
  it('transferência sincroniza as duas contas', () => {
    const w = parseWebhook({
      event: { id: 'e', type: 'TRANSFER', transferred_from: [U1, '$RCAnonymousID:x'], transferred_to: [U2] },
    });
    expect(w?.userIds).toEqual([U1, U2]);
  });
  it('recusa formatos inválidos', () => {
    expect(parseWebhook(null)).toBeNull();
    expect(parseWebhook({})).toBeNull();
    expect(parseWebhook({ event: { type: 'RENEWAL' } })).toBeNull();
    expect(parseWebhook({ event: { id: 'x'.repeat(201), type: 'RENEWAL' } })).toBeNull();
  });
});

describe('RevenueCat: estado da assinatura', () => {
  it('sem o direito "clube" = null', () => {
    expect(deriveSubscription({ subscriber: { entitlements: {} } }, 'clube', NOW)).toBeNull();
    expect(deriveSubscription({}, 'clube', NOW)).toBeNull();
  });
  it('ativa', () => {
    const s = deriveSubscription(subscriber(), 'clube', NOW)!;
    expect(s).toMatchObject({
      status: 'ativa',
      loja: 'apple',
      produto_id: 'clube_mensal',
      sandbox: false,
      acesso_ate: '2027-01-08T12:00:00.000Z',
      renovacao_automatica: true,
      primeira_compra_em: '2026-11-08T12:00:00.000Z',
      gerenciar_url: 'https://apps.apple.com/account/subscriptions',
    });
  });
  it('cancelada continua com acesso até o fim', () => {
    const s = deriveSubscription(subscriber({ unsubscribe_detected_at: '2026-12-09T10:00:00Z' }), 'clube', NOW)!;
    expect(s.status).toBe('cancelada_ate_fim');
    expect(s.renovacao_automatica).toBe(false);
  });
  it('problema no pagamento com carência', () => {
    const s = deriveSubscription(
      subscriber(
        { billing_issues_detected_at: '2026-12-08T13:00:00Z', expires_date: '2026-12-08T12:00:00Z' },
        { expires_date: '2026-12-08T12:00:00Z', grace_period_expires_date: '2026-12-14T12:00:00Z' },
      ),
      'clube',
      NOW,
    )!;
    expect(s.status).toBe('em_recuperacao');
    expect(s.acesso_ate).toBe('2026-12-14T12:00:00.000Z');
  });
  it('expirada pela data', () => {
    const s = deriveSubscription(subscriber({}, { expires_date: '2026-12-01T00:00:00Z' }), 'clube', NOW)!;
    expect(s.status).toBe('expirada');
    expect(s.renovacao_automatica).toBe(false);
  });
  it('reembolsada não renova', () => {
    const s = deriveSubscription(
      subscriber({ refunded_at: '2026-12-09T11:00:00Z' }, { expires_date: '2026-12-09T11:00:00Z' }),
      'clube',
      NOW,
    )!;
    expect(s.status).toBe('expirada');
    expect(s.reembolsada_em).toBe('2026-12-09T11:00:00.000Z');
  });
  it('Google Play com plano base e loja de teste', () => {
    const res: RcSubscriberResponse = {
      subscriber: {
        entitlements: { clube: { product_identifier: 'clube_mensal:mensal', expires_date: '2027-01-01T00:00:00Z' } },
        subscriptions: { clube_mensal: { store: 'play_store', is_sandbox: true } },
      },
    };
    expect(deriveSubscription(res, 'clube', NOW)).toMatchObject({ loja: 'google', sandbox: true, status: 'ativa' });
    res.subscriber!.subscriptions!.clube_mensal.store = 'test_store';
    expect(deriveSubscription(res, 'clube', NOW)?.loja).toBe('teste');
  });
  it('descarta link de gerenciar que não é https', () => {
    const res = subscriber();
    res.subscriber!.management_url = 'javascript:alert(1)';
    expect(deriveSubscription(res, 'clube', NOW)?.gerenciar_url).toBeNull();
  });
});

describe('RevenueCat: consulta com a chave secreta', () => {
  it('chama a API certa com a chave no cabeçalho', async () => {
    const fetchFn = jest.fn(async () => new Response(JSON.stringify(subscriber()), { status: 200 }));
    await fetchSubscriber(U1, 'sk_teste', fetchFn as unknown as typeof fetch);
    expect(fetchFn).toHaveBeenCalledWith(
      `https://api.revenuecat.com/v1/subscribers/${U1}`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer sk_teste' }) }),
    );
  });
  it('erro da RevenueCat vira RevenueCatError (o aviso será reenviado)', async () => {
    const fetchFn = jest.fn(async () => new Response('x', { status: 500 }));
    await expect(fetchSubscriber(U1, 'sk', fetchFn as unknown as typeof fetch)).rejects.toBeInstanceOf(RevenueCatError);
  });
});
