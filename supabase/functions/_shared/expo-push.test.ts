import { buildMessages, chunk, safeEqual, sendPush } from './expo-push';

const row = {
  id: 'n1',
  usuario_id: 'u1',
  tipo: 'comunidade_comentario',
  titulo: 'Bia comentou sua publicação',
  corpo: 'Que lindo!',
  dados: { publicacao_id: 'p1', comentario_id: 'c1', por: 'segredo-interno' },
};

describe('push da Expo', () => {
  it('monta uma mensagem por aparelho, só com o necessário', () => {
    const m = buildMessages(row, ['ExponentPushToken[a]', 'ExponentPushToken[b]']);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ to: 'ExponentPushToken[a]', title: row.titulo, body: row.corpo });
    expect(m[0].data).toEqual({ notificacao_id: 'n1', tipo: 'comunidade_comentario', publicacao_id: 'p1' });
  });

  it('divide em lotes de 100', () => {
    expect(chunk(Array.from({ length: 250 }, (_, i) => i), 100).map((c) => c.length)).toEqual([100, 100, 50]);
  });

  it('separa os aparelhos que não existem mais', async () => {
    const fetchFn = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: [{ status: 'ok', id: 'x' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
          }),
        ),
    );
    const r = await sendPush(buildMessages(row, ['ExponentPushToken[a]', 'ExponentPushToken[b]']), {
      fetchFn: fetchFn as unknown as typeof fetch,
      accessToken: 'tk',
    });
    expect(r).toEqual({ sent: 1, failed: 1, invalidTokens: ['ExponentPushToken[b]'] });
    const call = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect((call[1].headers as Record<string, string>).Authorization).toBe('Bearer tk');
  });

  it('falha do serviço não derruba o envio', async () => {
    const fetchFn = jest.fn(async () => new Response('erro', { status: 500 }));
    const r = await sendPush(buildMessages(row, ['ExponentPushToken[a]']), { fetchFn: fetchFn as unknown as typeof fetch });
    expect(r).toEqual({ sent: 0, failed: 1, invalidTokens: [] });
  });

  it('compara segredos', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
