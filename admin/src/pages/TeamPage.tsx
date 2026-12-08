import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { ROLE_INFO, type Role } from '../admin-helpers';
import { useAuth } from '../auth';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Member {
  usuario_id: string;
  email: string;
  nome_publico: string | null;
  papeis: Role[];
  desde: string;
}

const ROLES: Role[] = ['admin', 'editor', 'moderador'];

/** Equipe e papéis (somente admin). Toda concessão e remoção vai para a auditoria. */
export function TeamPage() {
  const { isAdmin, session } = useAuth();
  const [rows, setRows] = useState<Member[] | null>(null);
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<Role>('editor');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(() => {
    supabase.rpc('admin_listar_equipe').then(({ data, error }) => {
      if (error) setMessage({ kind: 'error', text: dbMessage(error) });
      else setRows(data as Member[]);
    });
  }, []);
  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  if (!isAdmin) return <p className="error">Somente administradores.</p>;

  async function setRole(targetEmail: string, role: Role, active: boolean) {
    if (!active && !window.confirm(`Remover o papel ${ROLE_INFO[role].label} de ${targetEmail}?`)) return false;
    setMessage(null);
    const { error } = await supabase.rpc('admin_definir_papel', {
      p_email: targetEmail,
      p_papel: role,
      p_ativo: active,
    });
    if (error) {
      setMessage({ kind: 'error', text: dbMessage(error) });
      return false;
    }
    setMessage({ kind: 'ok', text: active ? 'Papel concedido.' : 'Papel removido.' });
    load();
    return true;
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (await setRole(email.trim(), papel, true)) setEmail('');
  }

  return (
    <section>
      <h1>Equipe e papéis</h1>
      <div className="card tight">
        {ROLES.map((r) => (
          <p key={r} className="small">
            <strong>{ROLE_INFO[r].label}:</strong> <span className="muted">{ROLE_INFO[r].description}</span>
          </p>
        ))}
        <p className="small muted">
          A pessoa precisa ter criado conta no app antes. Você não pode remover o seu próprio papel de admin.
        </p>
      </div>
      {message ? <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p> : null}
      <form className="card row gap wrap" onSubmit={add}>
        <input
          className="grow"
          type="email"
          required
          placeholder="E-mail da conta"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <select value={papel} onChange={(e) => setPapel(e.target.value as Role)} aria-label="Papel">
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_INFO[r].label}
            </option>
          ))}
        </select>
        <button className="btn primary">Adicionar</button>
      </form>
      {!rows ? <p className="muted">Carregando…</p> : null}
      <table>
        <tbody>
          {(rows ?? []).map((m) => (
            <tr key={m.usuario_id}>
              <td>
                <strong>{m.nome_publico ?? '—'}</strong>
                <div className="muted small">{m.email}</div>
              </td>
              <td>
                <div className="row gap wrap">
                  {ROLES.map((r) => {
                    const on = m.papeis.includes(r);
                    const self = m.usuario_id === session?.user.id && r === 'admin';
                    return (
                      <label
                        key={r}
                        className={`chip ${on ? 'on' : ''}`}
                        title={self ? 'Seu próprio papel de admin' : ''}>
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={self}
                          onChange={() => void setRole(m.email, r, !on)}
                        />
                        {ROLE_INFO[r].label}
                      </label>
                    );
                  })}
                </div>
              </td>
              <td className="muted small">desde {new Date(m.desde).toLocaleDateString('pt-BR')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
