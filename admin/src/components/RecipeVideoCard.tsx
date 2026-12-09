import { useEffect, useRef, useState } from 'react';
import * as tus from 'tus-js-client';

import { checkVideoFile, TUS_CHUNK_BYTES, videoAdmin, videoLabel, type VideoInfo } from '../video';

const VIDEO_ID_RE = /^[A-Za-z0-9]{8,64}$/;
const POLL_MS = 15_000;

function uploadTus(url: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(file, {
      uploadUrl: url,
      chunkSize: TUS_CHUNK_BYTES,
      retryDelays: [0, 3000, 10000, 30000],
      metadata: { filename: file.name, filetype: file.type },
      onProgress: (sent, total) => onProgress(Math.floor((sent / total) * 100)),
      onSuccess: () => resolve(),
      onError: () => reject(new Error('O envio foi interrompido. Verifique a conexão e tente de novo.')),
    });
    upload.start();
  });
}

/**
 * Vídeo da receita no Cloudflare Stream. O arquivo vai do navegador direto para a
 * Cloudflare; o servidor (função video-admin) confere o papel, gera o endereço de
 * envio, vincula o vídeo e mantém a situação. Cada mudança volta ao formulário por
 * onChange, para que "Salvar" não desfaça o que foi feito aqui.
 */
export function RecipeVideoCard({
  recipeId,
  video,
  onChange,
}: {
  recipeId: string | undefined;
  video: VideoInfo | null;
  onChange: (v: VideoInfo | null) => void;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [existingId, setExistingId] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  // Enquanto a Cloudflare processa, consulta a situação de tempos em tempos.
  const processing = Boolean(recipeId && video && video.status === 'pendente' && progress === null);
  useEffect(() => {
    if (!processing || !recipeId) return;
    const t = setInterval(() => {
      videoAdmin<{ video: VideoInfo }>('atualizar_status', { receita_id: recipeId })
        .then((r) => {
          if (r.video.status !== 'pendente') onChangeRef.current(r.video);
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [processing, recipeId]);

  if (!recipeId) {
    return (
      <div className="card">
        <h2>Vídeo</h2>
        <p className="muted small">Salve a receita como rascunho primeiro; depois você poderá enviar o vídeo aqui.</p>
      </div>
    );
  }
  const id = recipeId;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível concluir. Tente novamente.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  function send(file: File) {
    const problem = checkVideoFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    void run(async () => {
      setProgress(0);
      const up = await videoAdmin<{ upload_url: string; video_id: string }>('iniciar_envio', {
        receita_id: id,
        tamanho_bytes: file.size,
      });
      try {
        await uploadTus(up.upload_url, file, setProgress);
        const r = await videoAdmin<{ video: VideoInfo }>('vincular', { receita_id: id, video_id: up.video_id });
        onChange(r.video);
        setInfo('Vídeo enviado. A Cloudflare está processando; a situação atualiza sozinha.');
      } catch (e) {
        await videoAdmin('descartar_envio', { receita_id: id, video_id: up.video_id }).catch(() => undefined);
        throw e;
      }
    });
  }

  function refresh() {
    void run(async () => {
      const r = await videoAdmin<{ video: VideoInfo; detalhe: string | null }>('atualizar_status', { receita_id: id });
      onChange(r.video);
      if (r.detalhe) setInfo(r.detalhe);
    });
  }

  function remove() {
    if (!window.confirm('Remover o vídeo desta receita? O arquivo enviado por este painel será apagado da Cloudflare.')) {
      return;
    }
    void run(async () => {
      await videoAdmin('remover', { receita_id: id });
      onChange(null);
      setInfo('Vídeo removido.');
    });
  }

  function link() {
    const vid = existingId.trim();
    if (!VIDEO_ID_RE.test(vid)) {
      setError('ID do vídeo inválido (só letras e números, 8 a 64).');
      return;
    }
    void run(async () => {
      const r = await videoAdmin<{ video: VideoInfo }>('vincular', { receita_id: id, video_id: vid });
      onChange(r.video);
      setExistingId('');
      setInfo('Vídeo vinculado.');
    });
  }

  return (
    <div className="card">
      <h2>Vídeo (Cloudflare Stream)</h2>
      <p className="muted small">
        O vídeo vai direto para a Cloudflare e fica protegido: o app só recebe um endereço temporário depois que o
        servidor confere o acesso da pessoa.
      </p>
      <div className="row between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <strong>{progress !== null ? `Enviando… ${progress}%` : videoLabel(video)}</strong>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn primary" disabled={busy} onClick={() => fileRef.current?.click()}>
            {video ? 'Trocar vídeo' : 'Enviar vídeo'}
          </button>
          {video ? (
            <>
              <button className="btn" disabled={busy} onClick={refresh}>
                Atualizar situação
              </button>
              <button className="btn danger" disabled={busy} onClick={remove}>
                Remover
              </button>
            </>
          ) : null}
        </div>
      </div>
      {progress !== null ? <progress max={100} value={progress} style={{ width: '100%' }} /> : null}
      {error ? <p className="error">{error}</p> : null}
      {info ? <p className="muted small">{info}</p> : null}
      <input
        ref={fileRef}
        type="file"
        accept="video/*,.mp4,.mov,.m4v,.mkv,.webm"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) send(file);
        }}
      />
      <details>
        <summary className="small">Usar um vídeo que já está na Cloudflare</summary>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <input
            placeholder="ID do vídeo"
            value={existingId}
            onChange={(e) => setExistingId(e.target.value)}
            disabled={busy}
          />
          <button className="btn" disabled={busy || !existingId.trim()} onClick={link}>
            Vincular
          </button>
        </div>
        <p className="muted small">O vídeo precisa estar com “Require signed URLs” ativado.</p>
      </details>
    </div>
  );
}
