import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { useAuth } from '../auth';
import {
  formatarData,
  LOJA_LABEL,
  receitaEstimada,
  RESULTADO_LABEL,
  STATUS_LABEL,
  STATUS_PILL,
  type LojaAssinatura,
  type StatusAssinatura,
} from '../subscriptions';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Resumo {
  ativas: number;
  em_recuperacao: number;
  cancelada_ate_fim: number;
  expiradas: number;
  com_acesso: number;
  renovam: number;
  teste_sandbox: number;
  apple: number;
  google: number;
  novas_30_dias: number;
  eventos_com_erro_7_dias: number;
  ultimo_evento_em: string | null;
}

interface Linha {
  usuario_id: string;
  email: string;
  nome_publico: string | null;
  status: StatusAssinatura;
  loja: LojaAssinatura;
  sandbox: boolean;
  produto_id: string;
  expira_em: string | null;
  acesso_ate: string;
  renovacao_automatica: boolean;
  problema_pagamento_em: string | null;
  primeira_compra_em: string | null;
  sincronizado_em: string;
}

interface Evento {
  id: string;
  evento_id: string;
  tipo: string;
  email: string | null;
  produto_id: string | null;
  sandbox: boolean | null;
  recebido_em: string;
  resultado: string | null;
  detalhe: string | null;
}

/**
 * Assinaturas do Clube (somente administradores). Só LEITURA: quem cobra,
 * cancela e reembolsa são a App Store e o Google Play. Os dados chegam pela
 * RevenueCat e são confirmados pelo servidor.
 */
export function SubscriptionsPage() {
  const { isAdmin } = useAuth();
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [rows, setRows] = useState<Linha[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [status, setStatus] = useState<StatusAssinatura | ''>('');
  const [busca, setBusca] = useState('');
  const [incluirTeste, setIncluirTeste] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);

  const load = useCallback(
    (filtroBusca: string) => {
      supabase.rpc('admin_resumo_assinaturas').then(({ data, error }) => {
        if (error) setMessage({ kind: 'error', text: dbMessage(error) });
        else setResumo(data as Resumo);
      });
      supabase
        .rpc('admin_listar_assinaturas', {
          p_status: status || null,
          p_busca: filtroBusca.trim() || null,
          p_incluir_teste: incluirTeste,
        })
        .then(({ data, error }) => {
          if (error) setMessage({ kind: 'error', text: dbMessage(error) });
          else setRows(data as Linha[]);
        });
      supabase.rpc('admin_listar_eventos_pagamento', { p_limite: 50 }).then(({ data, error }) => {
        if (!error) setEventos(data as Evento[]);
      });
    },
    [status, incluirTeste],
  );

  useEffect(() => {
    if (isAdmin) load(busca);
    // A busca por texto só roda ao enviar o formulário.
  }, [isAdmin, load]);

  if (!isAdmin) return <p className="error">Somente administradores.</p>;

  function search(e: FormEvent) {
    e.preventDefault();
    load(busca);
  }

  async function sync(usuarioId: string) {
    setSyncing(usuarioId);
    const { error } = await supabase.functions.invoke('assinatura-sincronizar', { body: { usuario_id: usuarioId } });
    setSyncing(null);
    if (error) {
      const code = (error as { context?: Response }).context?.status;
      setMessage({
        kind: 'error',
        text:
          code === 503
            ? 'A RevenueCat ainda não foi configurada no servidor.'
            : code === 429
              ? 'Aguarde alguns segundos e tente de novo.'
              : 'Não foi possível consultar a loja agora.',
      });
    } else {
      setMessage({ kind: 'ok', text: 'Assinatura conferida com a loja.' });
      load(busca);
    }
  }

  return (
    <section>
      <h1>Assinaturas</h1>
      <p className="notice">
        Plano único: <strong>Clube Diário da Lancheira, R$ 24,90/mês</strong>. Cobrança, cancelamento e reembolso são feitos
        pela App Store e pelo Google Play; aqui você acompanha. Compras de teste (sandbox) não contam nos números.
      </p>
      {message ? <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p> : null}

      {resumo ? (
        <div className="stats">
          <Stat label="Com acesso agora" value={resumo.com_acesso} />
          <Stat label="Ativas" value={resumo.ativas} />
          <Stat label="Problema no pagamento" value={resumo.em_recuperacao} />
          <Stat label="Canceladas (acesso até o fim)" value={resumo.cancelada_ate_fim} />
          <Stat label="Expiradas" value={resumo.expiradas} />
          <Stat label="Novas em 30 dias" value={resumo.novas_30_dias} />
          <Stat label="App Store / Google Play" value={`${resumo.apple} / ${resumo.google}`} />
          <Stat label="Receita mensal estimada*" value={receitaEstimada(resumo.renovam)} />
        </div>
      ) : null}
      {resumo ? (
        <p className="muted small">
          * Estimativa: assinaturas que vão renovar × R$ 24,90, antes de impostos e da comissão das lojas. Compras de teste:{' '}
          {resumo.teste_sandbox}. Último aviso recebido: {formatarData(resumo.ultimo_evento_em)}.
          {resumo.eventos_com_erro_7_dias > 0 ? (
            <strong> Atenção: {resumo.eventos_com_erro_7_dias} aviso(s) com erro nos últimos 7 dias.</strong>
          ) : null}
        </p>
      ) : null}

      <form className="card row gap wrap" onSubmit={search}>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusAssinatura | '')} aria-label="Situação">
          <option value="">Todas as situações</option>
          {(Object.keys(STATUS_LABEL) as StatusAssinatura[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <input className="grow" placeholder="Buscar por e-mail ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label className="row gap small">
          <input type="checkbox" checked={incluirTeste} onChange={(e) => setIncluirTeste(e.target.checked)} />
          Mostrar compras de teste
        </label>
        <button className="btn primary">Buscar</button>
      </form>

      {rows.length === 0 ? <p className="muted">Nenhuma assinatura encontrada.</p> : null}
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.usuario_id}>
              <td>
                {r.email}
                {r.nome_publico ? <div className="muted small">{r.nome_publico}</div> : null}
              </td>
              <td>
                <span className={`pill ${STATUS_PILL[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                {r.sandbox ? <div className="muted small">teste</div> : null}
              </td>
              <td className="muted small">{LOJA_LABEL[r.loja]}</td>
              <td className="muted small">
                {r.status === 'expirada' ? 'terminou em' : r.renovacao_automatica ? 'renova em' : 'acesso até'}{' '}
                {formatarData(r.status === 'em_recuperacao' ? r.acesso_ate : (r.expira_em ?? r.acesso_ate))}
              </td>
              <td className="muted small">desde {formatarData(r.primeira_compra_em)}</td>
              <td>
                <button className="btn ghost" disabled={syncing === r.usuario_id} onClick={() => sync(r.usuario_id)}>
                  {syncing === r.usuario_id ? 'Conferindo…' : 'Conferir na loja'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Últimos avisos da RevenueCat</h2>
      {eventos.length === 0 ? <p className="muted">Nenhum aviso recebido ainda.</p> : null}
      <table>
        <tbody>
          {eventos.map((ev) => (
            <tr key={ev.id}>
              <td className="muted small">{new Date(ev.recebido_em).toLocaleString('pt-BR')}</td>
              <td>{ev.tipo}</td>
              <td className="muted small">{ev.email ?? '—'}</td>
              <td className="muted small">{ev.sandbox ? 'teste' : ''}</td>
              <td className="muted small">{ev.resultado ? (RESULTADO_LABEL[ev.resultado] ?? ev.resultado) : 'Recebido'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="muted small">{label}</span>
    </div>
  );
}
