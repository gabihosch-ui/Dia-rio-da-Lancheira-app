import { useCallback, useEffect, useState } from 'react';

import { actionLabel, detailsSummary } from '../admin-helpers';
import { useAuth } from '../auth';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Entry {
  id: number;
  ator_email: string | null;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  detalhes: Record<string, unknown> | null;
  criado_em: string;
}

const PAGE = 50;

/** Histórico de ações da equipe e do sistema (somente admin, somente leitura). */
export function AuditPage() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState<Entry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (before: number | null) => {
    setLoading(true);
    const { data, error: err } = await supabase.rpc('admin_listar_auditoria', { p_limite: PAGE, p_antes_id: before });
    setLoading(false);
    if (err) {
      setError(dbMessage(err));
      return;
    }
    const list = data as Entry[];
    setRows((prev) => (before ? [...prev, ...list] : list));
    setHasMore(list.length === PAGE);
  }, []);
  useEffect(() => {
    if (isAdmin) void load(null);
  }, [isAdmin, load]);

  if (!isAdmin) return <p className="error">Somente administradores.</p>;

  return (
    <section>
      <h1>Auditoria</h1>
      <p className="muted">Registro permanente de quem fez o quê. Não pode ser editado nem apagado pelo painel.</p>
      {error ? <p className="error">{error}</p> : null}
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="muted small nowrap">{new Date(r.criado_em).toLocaleString('pt-BR')}</td>
              <td>
                <strong>{actionLabel(r.acao)}</strong>
                <div className="muted small">{detailsSummary(r.detalhes)}</div>
              </td>
              <td className="muted small">{r.ator_email ?? 'sistema'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!loading && rows.length === 0 && !error ? <p className="muted">Nenhum registro ainda.</p> : null}
      {hasMore ? (
        <p>
          <button className="btn" disabled={loading} onClick={() => void load(rows[rows.length - 1].id)}>
            {loading ? 'Carregando…' : 'Carregar mais'}
          </button>
        </p>
      ) : null}
    </section>
  );
}
