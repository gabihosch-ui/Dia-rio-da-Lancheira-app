/** Regras de apresentação das receitas (puras e testáveis). */
import type { RecipeDifficulty, RecipeIngredient, Unit } from '@/domain/models';

import { formatQuantity } from './planner';

/** Mesma normalização usada no banco (coluna `busca`): sem acento, minúsculas, espaços simples. */
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Chave do ingrediente na lista de compras do Planejador: nome normalizado,
 * para somar o mesmo ingrediente vindo de receitas diferentes (até 130 letras,
 * limite do servidor).
 */
export function plannerIngredientKey(name: string): string {
  return `n:${normalizeSearch(name)}`.slice(0, 130);
}

/**
 * Monta a linha do ingrediente em português:
 *   2 Ovos · 1 xícara de Farinha de aveia · 2 colheres de sopa de Mel · Sal (a gosto)
 */
export function formatIngredient(ing: RecipeIngredient, units: Unit[]): string {
  const note = ing.note ? ` (${ing.note})` : '';
  if (ing.quantity == null) return `${ing.name}${note}`;
  const qty = formatQuantity(ing.quantity);
  const unit = ing.unitId ? units.find((u) => u.id === ing.unitId) : undefined;
  if (!unit || unit.id === 'unidade' || unit.id === 'un') return `${qty} ${ing.name}${note}`;
  const plural = ing.quantity > 1;
  const unitName = (plural ? unit.plural : unit.singular) ?? unit.abbreviation;
  return `${qty} ${unitName} de ${ing.name}${note}`;
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatDuration(seconds: number | null): string | null {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const DIFFICULTY_LABEL: Record<RecipeDifficulty, string> = { facil: 'Fácil', media: 'Média', dificil: 'Difícil' };

/** Rótulo da dificuldade ("—" quando a receita ainda não tem). */
export function difficultyLabel(d: RecipeDifficulty | null | undefined): string {
  return d ? DIFFICULTY_LABEL[d] : '—';
}

export function isDifficulty(v: unknown): v is RecipeDifficulty {
  return v === 'facil' || v === 'media' || v === 'dificil';
}

/**
 * Dicas da receita: a equipe escreve uma dica por linha no painel.
 * Linhas vazias são ignoradas e um marcador digitado no início ("•", "-", "*") é retirado,
 * porque o app já mostra cada dica com "•".
 */
export function parseTips(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

/** Gera um número inteiro aleatório para usar como semente do embaralhamento. */
export function newShuffleSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/**
 * Embaralha uma lista de forma previsível: a mesma semente sempre gera a mesma
 * ordem (Fisher–Yates com gerador mulberry32). Não altera a lista original.
 * Usado na tela de Receitas para mostrar o catálogo em ordem aleatória sem
 * repetir receitas ao carregar mais páginas.
 */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type RecipeSeal = 'free' | 'club' | null;

/**
 * Selo mostrado na foto da receita: "Grátis" nas liberadas e cadeado nas do Clube.
 * Quem já tem o Clube não vê selo (tudo está aberto). `hasAccess` null = ainda carregando.
 * É só visual: quem libera o conteúdo é o servidor.
 */
export function recipeSeal(isExclusive: boolean, hasAccess: boolean | null): RecipeSeal {
  if (hasAccess !== false) return null;
  return isExclusive ? 'club' : 'free';
}
