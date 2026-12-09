import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { NOTIFICATION_LIMITS, validateNotification } from '../admin-helpers';
import { useAuth } from '../auth';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Sent {
  id: string;
  titulo: string;
  corpo: string;
  destino: 'todos' | 'pessoa';
  destinatarios: number;
  enviado_por: string | null;
  criado_em: string;
}

/**
 * Avisos da equipe (somente admin). Aparecem na tela de notificações do app.
 * Notificação push no celular ainda não existe (fase da Comunidade).
 */
export function NotificationsPage() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState<Sent[]>([]);
  const [titulo, setTitulo] = useState('');
  const [corpo, setCorpo] = useState('');
  const [destino, setDestino] = useState<'todos' | 'pessoa'>('todos');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<ReturnType<typeof validateNotification>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(() => {
    supabase.rpc('admin_listar_envios').then(({ data, error }) => {
      if (error) setMessage({ kind: 'error', text: dbMessage(error) });
      else setRows(data as Sent[]);
    });
  }, []);
  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  if (!isAdmin) return <p className="error">Somente administradores.</p>;

  async function send(e: FormEvent) {
    e.preventDefault();
    const errs = validateNotification(titulo, corpo, destino, email);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const who = destino === 'todos' ? 'TODAS as pessoas do app' : email.trim();
    if (!window.confirm(`Enviar “${titulo.trim()}” para ${who}? Não dá para desfazer.`)) return;
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.rpc('admin_enviar_notificacao', {
      p_titulo: titulo.trim(),
      p_corpo: corpo.trim(),
      p_email: destino === 'pessoa' ? email.trim() : null,
    });
    setBusy(false);
    if (error) setMessage({ kind: 'error', text: dbMessage(error) });
    else {
      setMessage({ kind: 'ok', text: `Notificação enviada para ${data as number} pessoa(s).` });
      setTitulo('');
      setCorpo('');
      setEmail('');
      load();
    }
  }

  return (
    <section>
      <h1>Notificações</h1>
      <p className="notice">
        Os avisos aparecem na tela de notificações do app. Ainda não há notificação push no celular.
      </p>
      {message ? <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p> : null}
      <form className="card" onSubmit={send}>
        <div className="row gap wrap">
          <label className="chip-radio">
            <input type="radio" checked={destino === 'todos'} onChange={() => setDestino('todos')} /> Todas as pessoas
          </label>
          <label className="chip-radio">
            <input type="radio" checked={destino === 'pessoa'} onChange={() => setDestino('pessoa')} /> Uma pessoa
          </label>
        </div>
        {destino === 'pessoa' ? (
          <label>
            E-mail da conta
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            {errors.email ? <span className="field-error">{errors.email}</span> : null}
          </label>
        ) : null}
        <label>
          Título
          <input maxLength={NOTIFICATION_LIMITS.titulo[1]} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          {errors.titulo ? <span className="field-error">{errors.titulo}</span> : null}
        </label>
        <label>
          Mensagem
          <textarea
            rows={4}
            maxLength={NOTIFICATION_LIMITS.corpo}
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
          />
          <span className="muted small">
            {corpo.length}/{NOTIFICATION_LIMITS.corpo}
          </span>
          {errors.corpo ? <span className="field-error">{errors.corpo}</span> : null}
        </label>
        <div>
          <button className="btn primary" disabled={busy}>
            {busy ? 'Enviando…' : 'Enviar'}
          </button>
        </div>
      </form>
      <h2>Enviadas</h2>
      {rows.length === 0 ? <p className="muted">Nenhuma notificação enviada ainda.</p> : null}
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <strong>{r.titulo}</strong>
                {r.corpo ? <div className="muted small">{r.corpo}</div> : null}
              </td>
              <td className="muted small">
                {r.destino === 'todos' ? 'Todas' : 'Uma pessoa'} · {r.destinatarios} destinatário(s)
              </td>
              <td className="muted small">
                {new Date(r.criado_em).toLocaleString('pt-BR')}
                <div>{r.enviado_por}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
