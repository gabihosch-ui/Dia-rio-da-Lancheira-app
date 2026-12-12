import { useCallback, useEffect, useRef, useState } from 'react';

import {
  CONFIG_TEXT_LIMIT,
  groupConfigs,
  newVideoCoverPath,
  validateConfigValue,
  VIDEO_COVER_KEY,
  videoCoverPathFromUrl,
  type ConfigRow,
  type ConfigValue,
} from '../admin-helpers';
import { useAuth } from '../auth';
import { ACCEPTED_TYPES, prepareCover } from '../image';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

/**
 * Configurações gerais do app (somente admin): textos, avisos, links e
 * chaves liga/desliga. O app lê os valores ao abrir; não precisa de nova versão.
 */
export function SettingsPage() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState<ConfigRow[] | null>(null);
  const [draft, setDraft] = useState<Record<string, ConfigValue>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(() => {
    supabase.rpc('admin_listar_configuracoes').then(({ data, error }) => {
      if (error) setMessage({ kind: 'error', text: dbMessage(error) });
      else {
        const list = data as ConfigRow[];
        setRows(list);
        setDraft(Object.fromEntries(list.map((r) => [r.chave, r.valor])));
      }
    });
  }, []);
  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  if (!isAdmin) return <p className="error">Somente administradores.</p>;

  async function save(row: ConfigRow, value: ConfigValue) {
    const err = validateConfigValue(row.tipo, value);
    setErrors((e) => ({ ...e, [row.chave]: err ?? '' }));
    if (err) return;
    setSaving(row.chave);
    setMessage(null);
    const { error } = await supabase.rpc('admin_salvar_configuracao', {
      p_chave: row.chave,
      p_valor: typeof value === 'string' ? value.trim() : value,
    });
    setSaving(null);
    if (error) setMessage({ kind: 'error', text: dbMessage(error) });
    else {
      setMessage({ kind: 'ok', text: `“${row.rotulo}” salvo. O app usa o novo valor na próxima vez que abrir.` });
      load();
    }
  }

  return (
    <section>
      <h1>Configurações do app</h1>
      <p className="muted">
        Textos, avisos, links e recursos ligados no app. Cada alteração é registrada na auditoria.
      </p>
      {message ? <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p> : null}
      {!rows ? <p className="muted">Carregando…</p> : null}
      {groupConfigs(rows ?? []).map((g) => (
        <div className="card" key={g.grupo}>
          <h2>{g.grupo}</h2>
          {g.itens.map((row) => {
            if (row.chave === VIDEO_COVER_KEY) {
              return <VideoCoverSetting key={row.chave} row={row} onSaved={load} onMessage={setMessage} />;
            }
            const value = draft[row.chave];
            const changed = value !== row.valor;
            if (row.tipo === 'booleano') {
              return (
                <div className="setting" key={row.chave}>
                  <div className="grow">
                    <strong>{row.rotulo}</strong>
                    <p className="muted small">{row.ajuda}</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={value === true}
                      disabled={saving === row.chave}
                      onChange={(e) => {
                        setDraft((d) => ({ ...d, [row.chave]: e.target.checked }));
                        void save(row, e.target.checked);
                      }}
                    />
                    <span>{value === true ? 'Ligado' : 'Desligado'}</span>
                  </label>
                </div>
              );
            }
            const limit = CONFIG_TEXT_LIMIT[row.tipo];
            const text = typeof value === 'string' ? value : '';
            return (
              <div className="setting column" key={row.chave}>
                <label>
                  {row.rotulo}
                  {row.tipo === 'texto_longo' ? (
                    <textarea
                      rows={4}
                      maxLength={limit}
                      value={text}
                      onChange={(e) => setDraft((d) => ({ ...d, [row.chave]: e.target.value }))}
                    />
                  ) : (
                    <input
                      type={row.tipo === 'email' ? 'email' : row.tipo === 'url' ? 'url' : 'text'}
                      maxLength={limit}
                      value={text}
                      onChange={(e) => setDraft((d) => ({ ...d, [row.chave]: e.target.value }))}
                    />
                  )}
                </label>
                <div className="row gap between">
                  <span className="muted small">
                    {row.ajuda} ({text.length}/{limit})
                  </span>
                  <button
                    className="btn primary"
                    disabled={!changed || saving === row.chave}
                    onClick={() => save(row, text)}>
                    {saving === row.chave ? 'Salvando…' : 'Salvar'}
                  </button>
                </div>
                {errors[row.chave] ? <span className="field-error">{errors[row.chave]}</span> : null}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}

type Message = { kind: 'ok' | 'error'; text: string } | null;

/**
 * Capa única dos vídeos: envia a foto para o bucket "receitas" (capas/videos/),
 * grava o endereço público na configuração e apaga a foto anterior.
 * Vazio: cada vídeo volta a usar a foto da própria receita.
 */
function VideoCoverSetting({
  row,
  onSaved,
  onMessage,
}: {
  row: ConfigRow;
  onSaved: () => void;
  onMessage: (m: Message) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const current = typeof row.valor === 'string' ? row.valor : '';
  const bucket = supabase.storage.from('receitas');
  const publicBase = bucket.getPublicUrl('').data.publicUrl;

  async function saveUrl(url: string) {
    const { error } = await supabase.rpc('admin_salvar_configuracao', { p_chave: row.chave, p_valor: url });
    if (error) throw new Error(dbMessage(error));
  }

  async function removeOld() {
    const old = videoCoverPathFromUrl(current, publicBase);
    if (old) await bucket.remove([old]);
  }

  async function upload(file: File) {
    setBusy(true);
    onMessage(null);
    let sent: string | null = null;
    try {
      const blob = await prepareCover(file);
      const path = newVideoCoverPath();
      const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg' });
      if (error) throw new Error('Não foi possível enviar a foto.');
      sent = path;
      await saveUrl(bucket.getPublicUrl(path).data.publicUrl);
      sent = null;
      await removeOld();
      onMessage({ kind: 'ok', text: 'Capa dos vídeos atualizada. O app usa a nova foto na próxima vez que abrir.' });
      onSaved();
    } catch (e) {
      if (sent) await bucket.remove([sent]);
      onMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Falha ao enviar a foto.' });
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!window.confirm('Remover a capa dos vídeos? Cada vídeo volta a mostrar a foto da própria receita.')) return;
    setBusy(true);
    onMessage(null);
    try {
      await saveUrl('');
      await removeOld();
      onMessage({ kind: 'ok', text: 'Capa removida. Os vídeos voltam a usar a foto de cada receita.' });
      onSaved();
    } catch (e) {
      onMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Falha ao remover a capa.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="setting column">
      <strong>{row.rotulo}</strong>
      <p className="muted small">{row.ajuda}</p>
      {current ? (
        <img className="cover" src={current} alt="Capa atual dos vídeos" />
      ) : (
        <p className="muted">Sem capa própria: cada vídeo usa a foto da receita.</p>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Enviando…' : current ? 'Trocar foto' : 'Enviar foto'}
        </button>
        {current ? (
          <button className="btn" disabled={busy} onClick={() => void clear()}>
            Remover
          </button>
        ) : null}
        <input
          ref={input}
          type="file"
          hidden
          accept={ACCEPTED_TYPES.join(',')}
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}
