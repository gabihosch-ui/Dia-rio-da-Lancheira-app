// Edge Function: gestão dos vídeos das receitas pelo painel (equipe apenas).
//
// Ações (POST JSON, sempre com receita_id):
//  - iniciar_envio    { tamanho_bytes }  → endereço TUS para o navegador enviar o arquivo
//                                          direto à Cloudflare (o arquivo não passa por aqui)
//  - vincular         { video_id }       → confere o vídeo na Cloudflare e liga à receita
//  - atualizar_status                    → consulta a Cloudflare e grava situação e duração
//  - remover                             → desliga o vídeo da receita e apaga o arquivo
//  - descartar_envio  { video_id }       → apaga um envio que falhou antes de ser vinculado
//
// Permissão: a função chama admin_obter_receita COMO a própria pessoa; o banco
// só responde para quem tem papel admin ou editor. Só depois disso a função usa a
// chave secreta para gravar em receita_videos e registrar a auditoria.
//
// A conta Cloudflare é compartilhada com outro produto: só vídeos com o prefixo
// deste app (APP_VIDEO_PREFIX) são apagados. Credenciais só como segredos.
import { createClient } from 'npm:@supabase/supabase-js@2';

import {
  MAX_UPLOAD_BYTES,
  VIDEO_ID_RE,
  StreamError,
  appVideoName,
  createTusUpload,
  deleteVideo,
  durationSeconds,
  getVideo,
  isAppVideo,
  mapStatus,
  streamErrorHint,
  type StreamCredentials,
} from '../_shared/cloudflare-stream.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(['iniciar_envio', 'vincular', 'atualizar_status', 'remover', 'descartar_envio']);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function firstKey(jsonVar: string, legacyVar: string): string {
  const raw = Deno.env.get(jsonVar);
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, string>;
      if (keys.default) return keys.default;
    } catch {
      // usa a chave legada
    }
  }
  const legacy = Deno.env.get(legacyVar);
  if (!legacy) throw new Error(`${legacyVar} indisponível`);
  return legacy;
}

function credentials(): StreamCredentials | null {
  const accountId = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
  const apiToken = Deno.env.get('CLOUDFLARE_STREAM_API_TOKEN');
  return accountId && apiToken ? { accountId, apiToken } : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not_authenticated' });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) ?? {};
  } catch {
    return json(400, { error: 'invalid_request' });
  }
  const action = body.acao;
  const receitaId = body.receita_id;
  if (typeof action !== 'string' || !ACTIONS.has(action)) return json(400, { error: 'invalid_request' });
  if (typeof receitaId !== 'string' || !UUID_RE.test(receitaId)) return json(400, { error: 'invalid_request' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, firstKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return json(401, { error: 'not_authenticated' });

  // Permissão decidida pelo banco, com a identidade da pessoa.
  const asUser = createClient(url, firstKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const recipe = await asUser.rpc('admin_obter_receita', { p_id: receitaId });
  if (recipe.error) {
    return recipe.error.code === 'P0002' ? json(404, { error: 'recipe_not_found' }) : json(403, { error: 'access_denied' });
  }
  const current = (recipe.data as { video: { provider_video_id: string } | null }).video;
  const currentId = current?.provider_video_id ?? null;

  const creds = credentials();
  if (!creds) return json(503, { error: 'video_provider_not_configured' });

  async function audit(acao: string, detalhes: Record<string, unknown>) {
    const { error } = await admin
      .from('auditoria')
      .insert({ ator_id: user!.id, acao, entidade: 'receita_videos', entidade_id: receitaId, detalhes });
    if (error) console.error('auditoria falhou', error.code);
  }

  /** Apaga na Cloudflare só vídeos criados por este app. Falha não interrompe a ação. */
  async function deleteIfOwned(videoId: string): Promise<boolean> {
    try {
      const v = await getVideo(creds!, videoId);
      if (!v || !isAppVideo(v)) return false;
      await deleteVideo(creds!, videoId);
      return true;
    } catch (e) {
      console.error('apagar vídeo falhou', e instanceof StreamError ? e.httpStatus : 'erro');
      return false;
    }
  }

  try {
    if (action === 'iniciar_envio') {
      const size = body.tamanho_bytes;
      if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return json(400, { error: 'invalid_request' });
      if (size > MAX_UPLOAD_BYTES) return json(413, { error: 'file_too_large' });
      const up = await createTusUpload(creds, receitaId, size);
      return json(200, { upload_url: up.uploadUrl, video_id: up.videoId });
    }

    if (action === 'descartar_envio') {
      const videoId = body.video_id;
      if (typeof videoId !== 'string' || !VIDEO_ID_RE.test(videoId)) return json(400, { error: 'invalid_request' });
      if (videoId === currentId) return json(409, { error: 'video_in_use' });
      const v = await getVideo(creds, videoId);
      // Só descarta envio desta mesma receita, feito por este app.
      if (v && v.meta?.name === appVideoName(receitaId)) await deleteVideo(creds, videoId);
      return json(200, { ok: true });
    }

    if (action === 'vincular') {
      const videoId = body.video_id;
      if (typeof videoId !== 'string' || !VIDEO_ID_RE.test(videoId)) return json(400, { error: 'invalid_request' });
      const v = await getVideo(creds, videoId);
      if (!v) return json(404, { error: 'video_not_found' });
      if (!v.requireSignedURLs) return json(422, { error: 'video_not_protected' });
      const status = mapStatus(v);
      const duracao = durationSeconds(v);
      const { error } = await admin
        .from('receita_videos')
        .upsert({ receita_id: receitaId, provider_video_id: videoId, status, duracao_segundos: duracao });
      if (error) return json(500, { error: 'internal_error' });
      let antigoApagado = false;
      if (currentId && currentId !== videoId) antigoApagado = await deleteIfOwned(currentId);
      await audit('video_vinculado', { status, substituiu: Boolean(currentId && currentId !== videoId), antigoApagado });
      return json(200, { video: { provider_video_id: videoId, status, duracao_segundos: duracao } });
    }

    if (action === 'atualizar_status') {
      if (!currentId) return json(404, { error: 'video_unavailable' });
      const v = await getVideo(creds, currentId);
      const status = v ? mapStatus(v) : 'erro';
      const duracao = v ? durationSeconds(v) : null;
      const { error } = await admin
        .from('receita_videos')
        .update({ status, duracao_segundos: duracao })
        .eq('receita_id', receitaId)
        .eq('provider_video_id', currentId);
      if (error) return json(500, { error: 'internal_error' });
      return json(200, {
        video: { provider_video_id: currentId, status, duracao_segundos: duracao },
        detalhe: v ? (v.status?.errorReasonText ?? null) : 'Vídeo não encontrado na Cloudflare.',
      });
    }

    // remover
    if (!currentId) return json(200, { ok: true });
    const { error } = await admin.from('receita_videos').delete().eq('receita_id', receitaId);
    if (error) return json(500, { error: 'internal_error' });
    const apagado = await deleteIfOwned(currentId);
    await audit('video_removido', { arquivoApagado: apagado });
    return json(200, { ok: true, arquivo_apagado: apagado });
  } catch (e) {
    if (e instanceof StreamError) {
      // Só status HTTP e código numérico da Cloudflare: nada de credenciais.
      console.error('cloudflare falhou', action, e.message, e.httpStatus, e.cfCode);
      return json(502, {
        error: 'video_provider_error',
        detalhe: { http: e.httpStatus, codigo: e.cfCode, dica: streamErrorHint(e.httpStatus, e.cfCode) },
      });
    }
    console.error('falha inesperada', action, e instanceof Error ? e.message : 'erro');
    return json(502, { error: 'video_provider_error' });
  }
});
