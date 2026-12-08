/**
 * Planejador no Supabase do app (migração 5).
 * Leitura: tabelas com RLS (cada pessoa só recebe os próprios planejamentos).
 * Gravação: funções do servidor que conferem a dona, o acesso ao Clube e as
 * regras (limites, receitas publicadas, itens ativos) numa única transação.
 */
import {
  WEEK_DAYS,
  type PlannerDay,
  type PlannerRules,
  type PlannerStatus,
  type PlannerWeek,
  type PrepStatus,
  type SideItem,
  type WeekDay,
} from '@/domain/models';
import { getSupabase } from '@/lib/supabase';

import { ServiceError, type PlannerService } from './types';

const WEEK_COLUMNS =
  'id, titulo, semana_inicio, status, etapa_atual, atualizado_em, ' +
  'planejamento_receitas!planejamento_receitas_planejamento_id_fkey(receita_id, preparo, ordem), ' +
  'planejamento_dia_itens!planejamento_dia_itens_planejamento_id_fkey(dia, tipo, receita_id, item_id, texto, ordem), ' +
  'planejamento_despensa(ingrediente_chave)';

export interface WeekRow {
  id: string;
  titulo: string;
  semana_inicio: string;
  status: PlannerStatus;
  etapa_atual: number;
  atualizado_em: string;
  planejamento_receitas: { receita_id: string; preparo: PrepStatus | null; ordem: number }[];
  planejamento_dia_itens: {
    dia: WeekDay;
    tipo: 'receita' | 'acompanhamento' | 'personalizado';
    receita_id: string | null;
    item_id: string | null;
    texto: string | null;
    ordem: number;
  }[];
  planejamento_despensa: { ingrediente_chave: string }[];
}

/** Linhas do banco → modelo do app. */
export function rowToWeek(r: WeekRow): PlannerWeek {
  const days = Object.fromEntries(
    WEEK_DAYS.map((d) => [d, { recipeIds: [], sideItemIds: [], customItems: [] } as PlannerDay]),
  ) as Record<WeekDay, PlannerDay>;
  const items = [...r.planejamento_dia_itens].sort((a, b) => a.ordem - b.ordem);
  for (const i of items) {
    const day = days[i.dia];
    if (!day) continue;
    if (i.tipo === 'receita' && i.receita_id) day.recipeIds.push(i.receita_id);
    else if (i.tipo === 'acompanhamento' && i.item_id) day.sideItemIds.push(i.item_id);
    else if (i.tipo === 'personalizado' && i.texto) day.customItems.push(i.texto);
  }
  const recipes = [...r.planejamento_receitas].sort((a, b) => a.ordem - b.ordem);
  const prepStatus: PlannerWeek['prepStatus'] = {};
  for (const pr of recipes) if (pr.preparo) prepStatus[pr.receita_id] = pr.preparo;
  return {
    id: r.id,
    title: r.titulo,
    weekStart: r.semana_inicio,
    status: r.status,
    currentStep: r.etapa_atual,
    recipeIds: recipes.map((pr) => pr.receita_id),
    prepStatus,
    days,
    pantryIngredientIds: r.planejamento_despensa.map((p) => p.ingrediente_chave),
    updatedAt: r.atualizado_em,
  };
}

/** Modelo do app → formato aceito por salvar_planejamento. */
export function weekToPayload(w: PlannerWeek) {
  return {
    id: w.id || null,
    titulo: w.title,
    semana_inicio: w.weekStart,
    etapa_atual: w.currentStep,
    receitas: w.recipeIds.map((id) => ({ receita_id: id, preparo: w.prepStatus[id] ?? null })),
    dias: Object.fromEntries(
      WEEK_DAYS.map((d) => [
        d,
        {
          receitas: w.days[d].recipeIds.filter((id) => w.recipeIds.includes(id)),
          itens: w.days[d].sideItemIds,
          personalizados: w.days[d].customItems,
        },
      ]),
    ),
    despensa: w.pantryIngredientIds,
  };
}

/** Mensagem amigável a partir do código que o servidor devolve. */
export function plannerErrorMessage(error: { message?: string } | null): string {
  const m = error?.message ?? '';
  if (m.includes('sem_acesso_clube')) return 'O Planejador é um benefício do Clube. Assine para criar e editar semanas.';
  if (m.includes('limite_receitas')) return m.split(':').slice(1).join(':').trim() || 'Limite de receitas atingido.';
  if (m.includes('planejamento_incompleto'))
    return `Ainda falta completar a semana: ${m.split(':').slice(1).join(':').trim()}.`;
  if (m.includes('receita_indisponivel')) return 'Alguma receita escolhida não está mais disponível. Revise a etapa 1.';
  if (m.includes('somente leitura')) return 'Esta semana está arquivada. Reative-a para editar.';
  if (m.includes('planejamento_nao_encontrado')) return 'Planejamento não encontrado.';
  if (m.includes('limite_planejamentos')) return 'Você atingiu o limite de planejamentos. Apague semanas antigas.';
  if (m.includes('dados_invalidos')) return `Dados inválidos: ${m.split(':').slice(1).join(':').trim()}.`;
  return 'Não foi possível salvar o planejamento. Verifique sua conexão e tente novamente.';
}

function fail(error: { message?: string } | null, read = false): never {
  if (__DEV__ && error) console.warn('[planejador]', error.message);
  throw new ServiceError(read ? 'Não foi possível carregar seus planejamentos.' : plannerErrorMessage(error), 'network');
}

async function fetchWeek(id: string): Promise<PlannerWeek> {
  const { data, error } = await getSupabase().from('planejamentos').select(WEEK_COLUMNS).eq('id', id).single();
  if (error) fail(error, true);
  return rowToWeek(data as unknown as WeekRow);
}

export const supabasePlanner: PlannerService = {
  async getRules(): Promise<PlannerRules> {
    const { data, error } = await getSupabase()
      .from('regras_planejador')
      .select('min_receitas, max_receitas, max_personalizados_dia')
      .single();
    if (error) fail(error, true);
    return { minRecipes: data.min_receitas, maxRecipes: data.max_receitas, maxCustomPerDay: data.max_personalizados_dia };
  },

  async listSideItems(): Promise<SideItem[]> {
    const { data, error } = await getSupabase()
      .from('itens_acompanhamento')
      .select('id, tipo, nome, emoji')
      .eq('ativo', true)
      .order('ordem')
      .order('nome');
    if (error) fail(error, true);
    return data.map((i) => ({ id: i.id, kind: i.tipo, name: i.nome, emoji: i.emoji ?? '' }));
  },

  async listWeeks() {
    const { data, error } = await getSupabase()
      .from('planejamentos')
      .select(WEEK_COLUMNS)
      .order('atualizado_em', { ascending: false })
      .limit(200);
    if (error) fail(error, true);
    return (data as unknown as WeekRow[]).map(rowToWeek);
  },

  async saveWeek(week) {
    const { data, error } = await getSupabase().rpc('salvar_planejamento', { p: weekToPayload(week) });
    if (error) fail(error);
    return fetchWeek(data as string);
  },

  async setStatus(id, status) {
    const { error } = await getSupabase().rpc('definir_status_planejamento', { p_id: id, p_status: status });
    if (error) fail(error);
  },

  async duplicate(id, title, weekStart) {
    const { data, error } = await getSupabase().rpc('duplicar_planejamento', {
      p_id: id,
      p_titulo: title,
      p_semana_inicio: weekStart,
    });
    if (error) fail(error);
    return data as string;
  },

  async remove(id) {
    const { error } = await getSupabase().from('planejamentos').delete().eq('id', id);
    if (error) fail(error);
  },
};
