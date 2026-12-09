import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../auth';
import {
  ALVO_LABEL,
  MODERACAO_LABEL,
  isSuspended,
  motivosResumo,
  parseSuspensionDays,
  type FilaItem,
  type Moderacao,
  type StatusDenuncia,
} from '../moderation';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Resumo {
  denuncias_abertas: number;
  em_revisao: number;
  publicacoes_7_dias: number;
  suspensos: number;
}

const TABS: { id: StatusDenuncia; label: string }[] = [
  { id: 'aberta', label: 'Abertas' },
  { id: 'procedente', label: 'Procedentes' },
  { id: 'improcedente', label: 'Improcedentes' },
];

/**
 * Fila de moderação da comunidade (admin e moderador).
 * Cada ação é conferida no banco e registrada na auditoria. O painel nunca
 * mostra quem denunciou.
 */
export function ModerationPage() {
  const { canModerate } = useAuth();
  const [tab, setTab] = useState<StatusDenuncia>('aberta');
  const [items, setItems] = useState<FilaItem[] | null>(null);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    const [fila, res] = await Promise.all([
      supabase.rpc('mod_listar_fila', { p_status: tab, p_limite: 100 }),
      supabase.rpc('mod_resumo'),
    ]);
    if (fila.error) {
      setMessage({ kind: 'error', text: dbMessage(fila.error) });
      return;
    }
    const list = (fila.data ?? []) as FilaItem[];
    setItems(list);
    if (!res.error) setResumo(res.data as Resumo);
    const paths = list.flatMap((i) => i.fotos ?? []);
    if (paths.length) {
      const { data } = await supabase.storage.from('comunidade').createSignedUrls(paths, 600);
      const map: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
      setPhotoUrls(map);
    }
  }, [tab]);

  useEffect(() => {
    if (!canModerate) return;
    setItems(null);
    load();
  }, [canModerate, load]);

  if (!canModerate) return <p className="error">Somente administradores e moderadores.</p>;

  async function run(action: () => PromiseLike<{ error: { message?: string; code?: string } | null }>, ok: string) {
    setMessage(null);
    const { error } = await action();
    if (error) setMessage({ kind: 'error', text: dbMessage(error) });
    else {
      setMessage({ kind: 'ok', text: ok });
      load();
    }
  }

  function setVisibility(item: FilaItem, moderacao: Moderacao) {
    let motivo: string | null = null;
    if (moderacao === 'oculta') {
      motivo = window.prompt('Motivo (a pessoa autora verá este texto):', 'Não segue as regras da comunidade');
      if (motivo === null) return;
    }
    return run(
      () =>
        supabase.rpc('mod_definir_moderacao', {
          p_alvo_tipo: item.alvo_tipo,
          p_alvo_id: item.alvo_id,
          p_moderacao: moderacao,
          p_motivo: motivo,
        }),
      moderacao === 'oculta' ? 'Conteúdo ocultado. A pessoa autora foi avisada.' : 'Conteúdo visível novamente.',
    );
  }

  async function hideAndClose(item: FilaItem) {
    const motivo = window.prompt('Motivo (a pessoa autora verá este texto):', 'Não segue as regras da comunidade');
    if (motivo === null) return;
    setMessage(null);
    const a = await supabase.rpc('mod_definir_moderacao', {
      p_alvo_tipo: item.alvo_tipo,
      p_alvo_id: item.alvo_id,
      p_moderacao: 'oculta',
      p_motivo: motivo,
    });
    if (a.error) {
      setMessage({ kind: 'error', text: dbMessage(a.error) });
      return;
    }
    await run(
      () => supabase.rpc('mod_resolver_denuncias', { p_alvo_tipo: item.alvo_tipo, p_alvo_id: item.alvo_id, p_procedente: true }),
      'Conteúdo ocultado e denúncias encerradas como procedentes.',
    );
  }

  function resolve(item: FilaItem, procedente: boolean) {
    if (!procedente && !window.confirm('Encerrar as denúncias como improcedentes? O conteúdo volta a aparecer, se estava escondido para análise.'))
      return;
    return run(
      () => supabase.rpc('mod_resolver_denuncias', { p_alvo_tipo: item.alvo_tipo, p_alvo_id: item.alvo_id, p_procedente: procedente }),
      procedente ? 'Denúncias encerradas como procedentes.' : 'Denúncias encerradas como improcedentes.',
    );
  }

  function suspend(item: FilaItem) {
    if (isSuspended(item.autor_suspenso_ate)) {
      if (!window.confirm(`Liberar ${item.autor_nome ?? 'esta pessoa'} agora?`)) return;
      return run(() => supabase.rpc('mod_suspender', { p_usuario: item.autor_id, p_dias: 0, p_motivo: '' }), 'Suspensão removida.');
    }
    const dias = parseSuspensionDays(window.prompt('Pausar a participação por quantos dias? (1 a 365)', '7'));
    if (dias === null) return;
    if (typeof dias === 'string') {
      setMessage({ kind: 'error', text: dias });
      return;
    }
    const motivo = window.prompt('Motivo (a pessoa verá este texto):', '');
    if (motivo === null) return;
    return run(
      () => supabase.rpc('mod_suspender', { p_usuario: item.autor_id, p_dias: dias, p_motivo: motivo }),
      `Participação pausada por ${dias} dia(s). A pessoa foi avisada.`,
    );
  }

  return (
    <section>
      <h1>Moderação da comunidade</h1>
      <p className="notice">
        Três denúncias diferentes escondem o conteúdo automaticamente até a análise. Quem denunciou nunca aparece aqui.
        Toda decisão fica na auditoria.
      </p>
      {resumo ? (
        <div className="stats">
          <div className="stat">
            <span className="stat-value">{resumo.denuncias_abertas}</span>
            <span className="muted small">denúncias abertas</span>
          </div>
          <div className="stat">
            <span className="stat-value">{resumo.em_revisao}</span>
            <span className="muted small">escondidos para análise</span>
          </div>
          <div className="stat">
            <span className="stat-value">{resumo.publicacoes_7_dias}</span>
            <span className="muted small">publicações em 7 dias</span>
          </div>
          <div className="stat">
            <span className="stat-value">{resumo.suspensos}</span>
            <span className="muted small">pessoas pausadas</span>
          </div>
        </div>
      ) : null}

      <div className="row gap wrap">
        {TABS.map((t) => (
          <button key={t.id} className={`btn ${tab === t.id ? 'dark' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {message ? <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p> : null}
      {items === null ? <p className="muted">Carregando…</p> : null}
      {items && items.length === 0 ? <p className="muted">Nenhuma denúncia {tab === 'aberta' ? 'aberta' : 'nesta lista'}.</p> : null}

      {items?.map((item) => {
        const suspended = isSuspended(item.autor_suspenso_ate);
        return (
          <article key={`${item.alvo_tipo}-${item.alvo_id}`} className="card tight">
            <div className="row between gap wrap">
              <strong>
                {ALVO_LABEL[item.alvo_tipo]} de {item.autor_nome ?? 'conta apagada'}
              </strong>
              <span className="muted small">
                {item.total_denuncias} denúncia(s) · última em {new Date(item.ultima_em).toLocaleString('pt-BR')}
              </span>
            </div>
            <p className="small">
              <strong>Motivos:</strong> {motivosResumo(item.motivos)}
            </p>
            {item.moderacao ? (
              <p className="small">
                <span className={`pill ${item.moderacao === 'visivel' ? 'publicada' : item.moderacao === 'oculta' ? 'despublicada' : 'rascunho'}`}>
                  {MODERACAO_LABEL[item.moderacao]}
                </span>{' '}
                {suspended ? (
                  <span className="pill rascunho">Autor(a) pausado(a) até {new Date(item.autor_suspenso_ate!).toLocaleDateString('pt-BR')}</span>
                ) : null}
              </p>
            ) : suspended ? (
              <p className="small">
                <span className="pill rascunho">Pausado(a) até {new Date(item.autor_suspenso_ate!).toLocaleDateString('pt-BR')}</span>
              </p>
            ) : null}
            {item.texto ? <blockquote className="quote">{item.texto}</blockquote> : null}
            {item.fotos?.length ? (
              <div className="row gap wrap">
                {item.fotos.map((p) =>
                  photoUrls[p] ? <img key={p} className="mod-photo" src={photoUrls[p]} alt="Foto denunciada" /> : null,
                )}
              </div>
            ) : null}
            {item.detalhes?.length ? (
              <details>
                <summary className="small">Detalhes escritos pelas pessoas ({item.detalhes.length})</summary>
                <ul className="small">
                  {item.detalhes.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="row gap wrap">
              {tab === 'aberta' && item.alvo_tipo !== 'perfil' ? (
                <button className="btn danger" onClick={() => hideAndClose(item)}>
                  Ocultar e encerrar
                </button>
              ) : null}
              {tab === 'aberta' && item.alvo_tipo === 'perfil' ? (
                <button className="btn" onClick={() => resolve(item, true)}>
                  Encerrar como procedente
                </button>
              ) : null}
              {tab === 'aberta' ? (
                <button className="btn" onClick={() => resolve(item, false)}>
                  Improcedente
                </button>
              ) : null}
              {item.alvo_tipo !== 'perfil' && item.moderacao === 'oculta' ? (
                <button className="btn ghost" onClick={() => setVisibility(item, 'visivel')}>
                  Restaurar
                </button>
              ) : null}
              {tab !== 'aberta' && item.alvo_tipo !== 'perfil' && item.moderacao === 'visivel' ? (
                <button className="btn ghost" onClick={() => setVisibility(item, 'oculta')}>
                  Ocultar
                </button>
              ) : null}
              <button className="btn ghost" onClick={() => suspend(item)}>
                {suspended ? 'Liberar autor(a)' : 'Pausar autor(a)'}
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
