import { useCallback, useEffect, useState, type FormEvent } from 'react';

import {
  SIDE_ITEM_KINDS,
  validatePlannerRules,
  validateSideItemName,
  type SideItemKind,
} from '../admin-helpers';
import { useAuth } from '../auth';
import { supabase } from '../supabase';
import { dbMessage } from '../validation';

interface Rules {
  min_receitas: number;
  max_receitas: number;
  max_personalizados_dia: number;
  atualizado_em: string;
}

interface SideItem {
  id: string;
  tipo: SideItemKind;
  nome: string;
  emoji: string | null;
  ordem: number;
  ativo: boolean;
}

interface Summary {
  planejamentos: { rascunhos: number; ativos: number; arquivados: number; criados_7_dias: number };
  pessoas_usando: number;
  receitas_mais_planejadas: { id: string; titulo: string; vezes: number }[];
  itens_mais_usados: { id: string; nome: string; emoji: string | null; vezes: number }[];
}

type Message = { kind: 'ok' | 'error'; text: string } | null;

/**
 * Planejador no painel: números de uso (somente totais, nunca o planejamento de
 * uma pessoa), regras de quantidade de receitas (admin) e o catálogo de frutas,
 * proteínas e acompanhamentos que aparece na etapa 4 do app (equipe).
 */
export function PlannerPage() {
  const { isAdmin } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);
  const [items, setItems] = useState<SideItem[]>([]);
  const [message, setMessage] = useState<Message>(null);

  const load = useCallback(() => {
    supabase.rpc('admin_resumo_planejador').then(({ data, error }) => {
      if (error) setMessage({ kind: 'error', text: dbMessage(error) });
      else setSummary(data as Summary);
    });
    supabase
      .from('regras_planejador')
      .select('min_receitas, max_receitas, max_personalizados_dia, atualizado_em')
      .single()
      .then(({ data, error }) => {
        if (error) setMessage({ kind: 'error', text: 'Não foi possível carregar as regras.' });
        else setRules(data as Rules);
      });
    supabase
      .from('itens_acompanhamento')
      .select('id, tipo, nome, emoji, ordem, ativo')
      .order('tipo')
      .order('ordem')
      .order('nome')
      .then(({ data, error }) => {
        if (error) setMessage({ kind: 'error', text: 'Não foi possível carregar os itens.' });
        else setItems(data as SideItem[]);
      });
  }, []);
  useEffect(load, [load]);

  return (
    <section>
      <h1>Planejador</h1>
      <p className="muted">
        Os planejamentos são privados de cada pessoa: aqui aparecem só os totais. Nenhum membro da equipe vê o
        cardápio de alguém.
      </p>
      {message ? <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p> : null}

      {summary ? <SummaryBlock s={summary} /> : null}
      {rules ? <RulesForm rules={rules} canEdit={isAdmin} onSaved={load} setMessage={setMessage} /> : null}
      <SideItems items={items} onChanged={load} setMessage={setMessage} />
    </section>
  );
}

function SummaryBlock({ s }: { s: Summary }) {
  const p = s.planejamentos;
  return (
    <>
      <div className="stats">
        <Stat label="Pessoas usando" value={s.pessoas_usando} />
        <Stat label="Semanas ativas" value={p.ativos} />
        <Stat label="Rascunhos" value={p.rascunhos} />
        <Stat label="Arquivadas" value={p.arquivados} />
        <Stat label="Criadas nos últimos 7 dias" value={p.criados_7_dias} />
      </div>
      <div className="grid2">
        <div className="card">
          <h2>Receitas mais planejadas</h2>
          {s.receitas_mais_planejadas.length === 0 ? <p className="muted">Ainda sem dados.</p> : null}
          <ol>
            {s.receitas_mais_planejadas.map((r) => (
              <li key={r.id}>
                {r.titulo} <span className="muted small">· {r.vezes} semana(s)</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <h2>Acompanhamentos mais usados</h2>
          {s.itens_mais_usados.length === 0 ? <p className="muted">Ainda sem dados.</p> : null}
          <ol>
            {s.itens_mais_usados.map((i) => (
              <li key={i.id}>
                {i.emoji} {i.nome} <span className="muted small">· {i.vezes} vez(es)</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="muted small">{label}</span>
    </div>
  );
}

function RulesForm({
  rules,
  canEdit,
  onSaved,
  setMessage,
}: {
  rules: Rules;
  canEdit: boolean;
  onSaved: () => void;
  setMessage: (m: Message) => void;
}) {
  const [min, setMin] = useState(String(rules.min_receitas));
  const [max, setMax] = useState(String(rules.max_receitas));
  const [maxCustom, setMaxCustom] = useState(String(rules.max_personalizados_dia));
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const form = { min: Number(min), max: Number(max), maxCustom: Number(maxCustom) };
    const err = validatePlannerRules(form);
    if (err) return setMessage({ kind: 'error', text: err });
    setBusy(true);
    const { error } = await supabase.rpc('admin_salvar_regras_planejador', {
      p_min: form.min,
      p_max: form.max,
      p_max_personalizados: form.maxCustom,
    });
    setBusy(false);
    if (error) setMessage({ kind: 'error', text: dbMessage(error) });
    else {
      setMessage({ kind: 'ok', text: 'Regras salvas. Valem para novas gravações a partir de agora.' });
      onSaved();
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Regras da semana</h2>
      <p className="muted small">
        Quantas receitas cada semana pode ter (etapa 1) e quantos itens escritos pela pessoa cabem em cada dia (etapa
        4). O app e o servidor usam estes números.{canEdit ? '' : ' Somente administradores alteram.'}
      </p>
      <div className="row gap wrap">
        <label>
          Mínimo de receitas
          <input type="number" min={1} max={10} className="qty" value={min} disabled={!canEdit} onChange={(e) => setMin(e.target.value)} />
        </label>
        <label>
          Máximo de receitas
          <input type="number" min={1} max={10} className="qty" value={max} disabled={!canEdit} onChange={(e) => setMax(e.target.value)} />
        </label>
        <label>
          Itens próprios por dia
          <input
            type="number"
            min={0}
            max={10}
            className="qty"
            value={maxCustom}
            disabled={!canEdit}
            onChange={(e) => setMaxCustom(e.target.value)}
          />
        </label>
      </div>
      {canEdit ? (
        <div>
          <button className="btn primary" disabled={busy}>
            {busy ? 'Salvando…' : 'Salvar regras'}
          </button>
        </div>
      ) : null}
      <span className="muted small">Atualizado em {new Date(rules.atualizado_em).toLocaleString('pt-BR')}</span>
    </form>
  );
}

function SideItems({
  items,
  onChanged,
  setMessage,
}: {
  items: SideItem[];
  onChanged: () => void;
  setMessage: (m: Message) => void;
}) {
  const [tipo, setTipo] = useState<SideItemKind>('fruta');
  const [nome, setNome] = useState('');
  const [emoji, setEmoji] = useState('');

  async function save(item: Partial<SideItem> & Pick<SideItem, 'tipo' | 'nome'>) {
    const err = validateSideItemName(item.nome);
    if (err) {
      setMessage({ kind: 'error', text: err });
      return false;
    }
    const { error } = await supabase.rpc('admin_salvar_item_acompanhamento', { p: item });
    if (error) {
      setMessage({ kind: 'error', text: dbMessage(error) });
      return false;
    }
    onChanged();
    return true;
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    const last = items.filter((i) => i.tipo === tipo).at(-1);
    const ok = await save({ tipo, nome: nome.trim(), emoji: emoji.trim() || null, ordem: (last?.ordem ?? 0) + 10 });
    if (ok) {
      setNome('');
      setEmoji('');
      setMessage({ kind: 'ok', text: 'Item criado. Já aparece na etapa 4 do app.' });
    }
  }

  return (
    <div className="card">
      <h2>Frutas, proteínas e acompanhamentos</h2>
      <p className="muted small">
        Opções da etapa 4 do app. Itens desativados somem para novas escolhas; semanas já salvas não mudam.
      </p>
      {(Object.keys(SIDE_ITEM_KINDS) as SideItemKind[]).map((k) => (
        <div key={k}>
          <h3>{SIDE_ITEM_KINDS[k]}</h3>
          <table>
            <tbody>
              {items
                .filter((i) => i.tipo === k)
                .map((i) => (
                  <tr key={i.id}>
                    <td>
                      <input
                        defaultValue={i.emoji ?? ''}
                        className="emoji"
                        maxLength={8}
                        aria-label={`Emoji de ${i.nome}`}
                        onBlur={(e) => e.target.value !== (i.emoji ?? '') && save({ ...i, emoji: e.target.value.trim() || null })}
                      />
                    </td>
                    <td>
                      <input
                        defaultValue={i.nome}
                        maxLength={40}
                        aria-label="Nome"
                        onBlur={(e) => e.target.value.trim() !== i.nome && save({ ...i, nome: e.target.value.trim() })}
                      />
                    </td>
                    <td>
                      <label className="check">
                        <input type="checkbox" checked={i.ativo} onChange={(e) => save({ ...i, ativo: e.target.checked })} />
                        Ativo
                      </label>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}
      <form className="row gap wrap" onSubmit={add}>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as SideItemKind)} aria-label="Tipo">
          {(Object.keys(SIDE_ITEM_KINDS) as SideItemKind[]).map((k) => (
            <option key={k} value={k}>
              {SIDE_ITEM_KINDS[k]}
            </option>
          ))}
        </select>
        <input className="emoji" placeholder="🍐" value={emoji} maxLength={8} onChange={(e) => setEmoji(e.target.value)} />
        <input className="grow" placeholder="Novo item (ex.: Pera)" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
        <button className="btn primary">Adicionar</button>
      </form>
    </div>
  );
}
