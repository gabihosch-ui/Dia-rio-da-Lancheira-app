import {
  APP_VIDEO_PREFIX,
  appVideoName,
  createTusUpload,
  deleteVideo,
  durationSeconds,
  getVideo,
  isAppVideo,
  mapStatus,
  streamErrorHint,
  tusMetadata,
} from './cloudflare-stream';

const creds = { accountId: 'conta123', apiToken: 'segredo-de-teste' };
const RID = '11111111-2222-3333-4444-555555555555';

function fakeFetch(res: { status?: number; body?: unknown; headers?: Record<string, string> }) {
  return jest.fn(
    async () =>
      new Response(res.body === undefined ? null : JSON.stringify(res.body), {
        status: res.status ?? 200,
        headers: res.headers,
      }),
  ) as unknown as jest.Mock & typeof fetch;
}

describe('cloudflare-stream', () => {
  it('converte a situação da Cloudflare', () => {
    expect(mapStatus({ uid: 'a', readyToStream: true })).toBe('pronto');
    expect(mapStatus({ uid: 'a', status: { state: 'ready' } })).toBe('pronto');
    expect(mapStatus({ uid: 'a', status: { state: 'inprogress' } })).toBe('pendente');
    expect(mapStatus({ uid: 'a', status: { state: 'pendingupload' } })).toBe('pendente');
    expect(mapStatus({ uid: 'a', status: { state: 'error' }, readyToStream: true })).toBe('erro');
  });

  it('arredonda a duração e ignora -1', () => {
    expect(durationSeconds({ uid: 'a', duration: 94.6 })).toBe(95);
    expect(durationSeconds({ uid: 'a', duration: -1 })).toBeNull();
    expect(durationSeconds({ uid: 'a' })).toBeNull();
  });

  it('só reconhece como seus os vídeos com o prefixo do app', () => {
    expect(isAppVideo({ meta: { name: appVideoName(RID) } })).toBe(true);
    expect(isAppVideo({ meta: { name: 'Aula 1 - curso' } })).toBe(false);
    expect(isAppVideo({ meta: {} })).toBe(false);
    expect(isAppVideo(null)).toBe(false);
  });

  it('monta os metadados TUS exigindo link assinado', () => {
    const meta = tusMetadata(RID, 3600);
    expect(meta.split(',')[0]).toBe('requiresignedurls');
    expect(meta).toContain(`maxdurationseconds ${btoa('3600')}`);
    expect(meta).toContain(`name ${btoa(APP_VIDEO_PREFIX + RID)}`);
  });

  it('cria o envio TUS e devolve endereço e ID', async () => {
    const f = fakeFetch({ status: 201, headers: { Location: 'https://upload.example/tus/abc', 'stream-media-id': 'abcdef0123456789' } });
    const r = await createTusUpload(creds, RID, 1000, f);
    expect(r).toEqual({ uploadUrl: 'https://upload.example/tus/abc', videoId: 'abcdef0123456789' });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/conta123/stream?direct_user=true');
    expect(init.headers['Upload-Length']).toBe('1000');
    expect(init.headers.Authorization).toBe('Bearer segredo-de-teste');
  });

  it('falha no envio sem ID válido', async () => {
    const f = fakeFetch({ status: 201, headers: { Location: 'https://x', 'stream-media-id': '../x' } });
    await expect(createTusUpload(creds, RID, 1000, f)).rejects.toThrow('cloudflare_upload_failed');
  });

  it('busca o vídeo e trata 404 como inexistente', async () => {
    const ok = fakeFetch({ body: { success: true, result: { uid: 'abcdef01', readyToStream: true } } });
    expect(await getVideo(creds, 'abcdef01', ok)).toEqual({ uid: 'abcdef01', readyToStream: true });
    const missing = fakeFetch({ status: 404, body: { success: false } });
    expect(await getVideo(creds, 'abcdef01', missing)).toBeNull();
    const broken = fakeFetch({ status: 500, body: { success: false } });
    await expect(getVideo(creds, 'abcdef01', broken)).rejects.toThrow('cloudflare_request_failed');
  });

  it('apaga o vídeo; inexistente conta como sucesso', async () => {
    await expect(deleteVideo(creds, 'abcdef01', fakeFetch({ status: 200, body: {} }))).resolves.toBeUndefined();
    await expect(deleteVideo(creds, 'abcdef01', fakeFetch({ status: 404 }))).resolves.toBeUndefined();
    await expect(deleteVideo(creds, 'abcdef01', fakeFetch({ status: 403 }))).rejects.toThrow('cloudflare_delete_failed');
  });
});

describe('erros da Cloudflare', () => {
  it('guarda status e código e gera a dica', async () => {
    const f = fakeFetch({ status: 403, body: { success: false, errors: [{ code: 10000, message: 'Authentication error' }] } });
    const err = await createTusUpload(creds, RID, 1000, f).catch((e) => e);
    expect(err.httpStatus).toBe(403);
    expect(err.cfCode).toBe(10000);
    expect(streamErrorHint(403, 10000)).toMatch(/Stream: Edit/);
    expect(streamErrorHint(404, null)).toMatch(/ACCOUNT_ID/);
  });
});
