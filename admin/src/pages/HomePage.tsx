import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { useAuth } from '../auth';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Summary {
  receitas: { publicadas: number; rascunhos: number; despublicadas: number; sem_foto: number };
  categorias_ativas: number;
  favoritos: number;
  pessoas?: { total: number; novas_7_dias: number; equipe: number; acessos_teste_ativos: number };
}

function Stat({ label, value, to }: { label: string; value: number | string; to?: string }) {
  const body = (
    <>
      <span className="stat-value">{value}</span>
      <span className="muted small">{label}</span>
    </>
  );
  return to ? (
    <Link className="stat" to={to}>
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  );
}

/** Visão geral: números do conteúdo (equipe) e das pessoas (somente admin). */
export function HomePage() {
  const { isAdmin } = useAuth();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.rpc('admin_resumo').then(({ data: d, error: err }) => {
      if (err) setError(dbMessage(err));
      else setData(d as Summary);
    });
  }, []);

  return (
    <section>
      <h1>Início</h1>
      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? <p className="muted">Carregando…</p> : null}
      {data ? (
        <>
          <h2>Conteúdo</h2>
          <div className="stats">
            <Stat label="Receitas publicadas" value={data.receitas.publicadas} to="/receitas" />
            <Stat label="Rascunhos" value={data.receitas.rascunhos} to="/receitas" />
            <Stat label="Despublicadas" value={data.receitas.despublicadas} to="/receitas" />
            <Stat label="Categorias ativas" value={data.categorias_ativas} to="/categorias" />
            <Stat label="Favoritos salvos" value={data.favoritos} />
          </div>
          {data.receitas.sem_foto > 0 ? (
            <p className="notice">
              {data.receitas.sem_foto === 1
                ? '1 receita publicada está sem foto de capa.'
                : `${data.receitas.sem_foto} receitas publicadas estão sem foto de capa.`}
            </p>
          ) : null}
          {data.pessoas ? (
            <>
              <h2>Pessoas</h2>
              <div className="stats">
                <Stat label="Contas no app" value={data.pessoas.total} />
                <Stat label="Novas nos últimos 7 dias" value={data.pessoas.novas_7_dias} />
                <Stat label="Pessoas na equipe" value={data.pessoas.equipe} to="/equipe" />
                <Stat label="Acessos de teste ativos" value={data.pessoas.acessos_teste_ativos} to="/acessos" />
              </div>
            </>
          ) : null}
          <h2>Atalhos</h2>
          <div className="row gap wrap">
            <Link className="btn primary" to="/receitas/nova">
              Nova receita
            </Link>
            <Link className="btn" to="/planejador">
              Planejador
            </Link>
            {isAdmin ? (
              <>
                <Link className="btn" to="/notificacoes">
                  Enviar notificação
                </Link>
                <Link className="btn" to="/configuracoes">
                  Configurações do app
                </Link>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
