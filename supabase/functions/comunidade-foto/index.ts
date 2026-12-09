// Edge Function: recebe UMA foto da comunidade (publicação ou foto de perfil).
//
// Fluxo:
//  1. Valida o login (identidade vem do servidor de Auth, nunca do corpo).
//  2. Pergunta ao banco, COMO a própria pessoa, se ela pode enviar
//     (pode_enviar_foto: Clube para publicação, não suspensa, limite diário).
//  3. Lê o arquivo com limite de tamanho, descobre o tipo real pelo conteúdo
//     (só JPEG/PNG), recusa arquivos corrompidos e remove metadados (EXIF/GPS).
//  4. Grava no bucket PRIVADO "comunidade" com nome gerado aqui:
//     <id da pessoa>/<uuid>.jpg|png, e registra o envio em envios_foto.
//
// O app só recebe o caminho. A publicação/foto de perfil é criada depois por
// criar_publicacao / definir_avatar, que conferem se o envio é da pessoa.
//
// Corpo: os bytes da imagem. Parâmetro: ?finalidade=publicacao|avatar.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { MAX_IMAGE_BYTES, sanitizeImage } from '../_shared/image-sanitize.ts';

const BUCKET = 'comunidade';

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

/** Lê o corpo sem passar do limite (não confia no Content-Length). */
async function readLimited(req: Request, max: number): Promise<Uint8Array | 'too_large'> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > max) return 'too_large';
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      return 'too_large';
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/**
 * Lê e descarta o que ainda não foi lido do envio (até `limite`). Sem isso, uma
 * recusa logo de cara (sem login, sem Clube, arquivo grande demais pelo tamanho
 * declarado) deixava envios acima de ~1 MB esperando a resposta para sempre.
 */
async function discardBody(req: Request, limite = 8 * 1024 * 1024): Promise<void> {
  if (!req.body || req.bodyUsed || req.body.locked) return;
  const reader = req.body.getReader();
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limite) {
        await reader.cancel();
        break;
      }
    }
  } catch {
    // Conexão encerrada pelo aparelho: nada a fazer.
  }
}

Deno.serve(async (req) => {
  const res = await handle(req);
  await discardBody(req);
  return res;
});

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not_authenticated' });

  const finalidade = new URL(req.url).searchParams.get('finalidade');
  if (finalidade !== 'publicacao' && finalidade !== 'avatar') return json(400, { error: 'invalid_request' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, firstKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return json(401, { error: 'not_authenticated' });

  // Permissão e limite decididos no banco, como a própria pessoa.
  const asUser = createClient(url, firstKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const allowed = await asUser.rpc('pode_enviar_foto', { p_finalidade: finalidade });
  if (allowed.error) {
    const msg = allowed.error.message ?? '';
    if (msg.includes('limite_excedido')) return json(429, { error: 'rate_limited' });
    if (msg.includes('conta_suspensa')) return json(403, { error: 'suspended' });
    if (msg.includes('requer_clube')) return json(403, { error: 'requires_club' });
    return json(403, { error: 'access_denied' });
  }

  const body = await readLimited(req, MAX_IMAGE_BYTES);
  if (body === 'too_large') return json(413, { error: 'too_large' });

  const clean = sanitizeImage(body);
  if (!clean.ok) return json(clean.reason === 'too_large' ? 413 : 415, { error: clean.reason });

  const ext = clean.kind === 'jpeg' ? 'jpg' : 'png';
  const path = `${user.id}/${crypto.randomUUID()}.${ext}`;

  const up = await admin.storage.from(BUCKET).upload(path, clean.bytes, {
    contentType: clean.kind === 'jpeg' ? 'image/jpeg' : 'image/png',
    cacheControl: '31536000',
    upsert: false,
  });
  if (up.error) {
    console.error('upload falhou', up.error.message);
    return json(500, { error: 'internal_error' });
  }

  const reg = await admin.from('envios_foto').insert({
    path,
    usuario_id: user.id,
    finalidade,
    bytes: clean.bytes.length,
    largura: clean.width,
    altura: clean.height,
  });
  if (reg.error) {
    console.error('registro do envio falhou', reg.error.code);
    await admin.storage.from(BUCKET).remove([path]);
    return json(500, { error: 'internal_error' });
  }

  return json(200, { path, width: clean.width, height: clean.height });
}
