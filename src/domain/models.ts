/**
 * Modelos de domínio compartilhados pelo app.
 * Eles descrevem o "contrato" que os serviços (demonstrativos hoje, Supabase na
 * Fase 2) devem devolver. Nenhum campo aqui concede acesso por si só: direitos
 * de acesso serão decididos pelo servidor.
 */

export type ID = string;

export interface RecipeCategory {
  id: ID;
  name: string;
  emoji: string;
  sortOrder: number;
}

export interface Unit {
  id: ID;
  /** Forma curta, ex.: "xíc.", "g", "c. sopa". */
  abbreviation: string;
  singular?: string;
  plural?: string;
}

export interface RecipeIngredient {
  /** Referência única do ingrediente (compartilhada com a lista de compras). */
  ingredientId: ID;
  name: string;
  quantity: number | null;
  unitId: ID | null;
  note?: string;
}

export interface RecipeStep {
  order: number;
  text: string;
}

export type FreezingInfo = { freezable: false } | { freezable: true; maxDays: number; howTo: string };

export type RecipeDifficulty = 'facil' | 'media' | 'dificil';

export interface RecipeSummary {
  id: ID;
  title: string;
  shortDescription: string;
  categoryIds: ID[];
  /** Tempo total de preparo (minutos). */
  prepMinutes: number;
  /** Dificuldade informada pela equipe; ausente enquanto não houver no servidor. */
  difficulty?: RecipeDifficulty;
  yieldLabel: string;
  freezable: boolean;
  isOfficial: boolean;
  /** true = exige assinatura do Clube. Decisão final de acesso é do servidor. */
  isExclusive: boolean;
  coverEmoji: string;
  coverUri?: string;
  publishedAt: string;
}

export interface RecipeVideo {
  /** No futuro: ID do vídeo no Cloudflare Stream. O token é obtido no servidor. */
  providerVideoId: string;
  durationSeconds: number;
}

export interface Recipe extends RecipeSummary {
  description: string;
  video: RecipeVideo | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  freezing: FreezingInfo;
  tips: string[];
}

// ---------- Biblioteca (dados reais) ----------

export interface FreezingDetails {
  /** Prazo informado pela equipe (nunca calculado automaticamente). */
  days: number;
  howToPack: string;
  howToThaw: string;
}

export interface RecipeVideoInfo {
  status: 'pendente' | 'pronto' | 'erro';
  durationSeconds: number | null;
}

/** Conteúdo protegido: só chega ao app quando o servidor libera. */
export interface RecipeContent {
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  freezing: FreezingDetails | null;
  video: RecipeVideoInfo | null;
}

export interface RecipeDetail extends RecipeSummary {
  description: string;
  categories: RecipeCategory[];
  /** null = conteúdo bloqueado pelo servidor (sem direito de acesso). */
  content: RecipeContent | null;
  /** Dicas da equipe (uma por item). Só vêm preenchidas para quem tem direito ao conteúdo. */
  tips?: string[];
}

/** Situação de acesso ao conteúdo do Clube, informada pelo servidor. */
export interface ClubAccess {
  hasAccess: boolean;
  origin: 'equipe' | 'teste' | 'assinatura' | 'demo' | null;
  validUntil: string | null;
}

/**
 * Contrato para o Planejador (próxima fase): dados estruturados de uma receita
 * com identificador estável, para cardápio e lista de compras.
 */
export interface PlannerRecipeSource {
  id: ID;
  title: string;
  yieldLabel: string;
  categoryIds: ID[];
  /**
   * Ingredientes com `ingredientId` = chave de compras (nome normalizado no
   * banco real), para somar o mesmo ingrediente de receitas diferentes.
   */
  ingredients: RecipeIngredient[];
  prepMinutes?: number;
  coverEmoji?: string;
  coverUri?: string;
}

export interface RecipeQuestion {
  id: ID;
  recipeId: ID;
  authorPublicName: string;
  text: string;
  createdAt: string;
  answer?: { authorPublicName: string; text: string; isOfficial: boolean };
}

// ---------- Planejador ----------

export const WEEK_DAYS = ['seg', 'ter', 'qua', 'qui', 'sex'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export const WEEK_DAY_LABELS: Record<WeekDay, string> = {
  seg: 'Segunda',
  ter: 'Terça',
  qua: 'Quarta',
  qui: 'Quinta',
  sex: 'Sexta',
};

export type PrepStatus = 'preparar' | 'pronta';

export type SideItemKind = 'fruta' | 'proteina' | 'acompanhamento';

export interface SideItem {
  id: ID;
  kind: SideItemKind;
  name: string;
  emoji: string;
}

export interface PlannerDay {
  recipeIds: ID[];
  sideItemIds: ID[];
  /** Itens escritos pela própria pessoa (ex.: "Água de coco"). */
  customItems: string[];
}

export type PlannerStatus = 'rascunho' | 'ativo' | 'arquivado';

export interface PlannerWeek {
  id: ID;
  title: string;
  /** Data (AAAA-MM-DD) da segunda-feira da semana. */
  weekStart: string;
  status: PlannerStatus;
  /** Última etapa alcançada (1 a 6). */
  currentStep: number;
  recipeIds: ID[];
  prepStatus: Record<ID, PrepStatus>;
  days: Record<WeekDay, PlannerDay>;
  /** IDs de ingredientes que a família já tem em casa. */
  pantryIngredientIds: ID[];
  updatedAt: string;
}

export interface PlannerRules {
  minRecipes: number;
  maxRecipes: number;
  /** Itens personalizados por dia (etapa 4). */
  maxCustomPerDay: number;
}

// ---------- Comunidade ----------

export type PostKind = 'relato' | 'pergunta' | 'dica' | 'minha-receita';

/** visivel: todos veem · em_revisao: recebeu denúncias, aguarda a moderação · oculta: retirada pela moderação. */
export type ModerationState = 'visivel' | 'em_revisao' | 'oculta';

export interface PublicProfile {
  id: ID;
  publicName: string;
  avatarInitials: string;
  /** URL temporária (assinada) da foto de perfil, quando existe. */
  avatarUrl?: string | null;
}

export interface PostPhoto {
  /** URL temporária (assinada). null quando ainda não carregou ou expirou. */
  url: string | null;
  width: number | null;
  height: number | null;
  /** Só no modo demonstração: ilustração no lugar da foto. */
  emoji?: string;
}

export interface CommunityComment {
  id: ID;
  author: PublicProfile;
  text: string;
  createdAt: string;
  moderation: ModerationState;
  isMine: boolean;
}

export interface CommunityPost {
  id: ID;
  author: PublicProfile;
  kind: PostKind;
  text: string;
  photos: PostPhoto[];
  createdAt: string;
  editedAt: string | null;
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
  moderation: ModerationState;
  /** Só aparece para o autor (e para a equipe). */
  moderationReason: string | null;
  isMine: boolean;
}

export type ReportReason = 'spam' | 'ofensivo' | 'inadequado' | 'perigoso' | 'outro';
export type ReportTarget = { type: 'publicacao' | 'comentario' | 'perfil'; id: ID };

/** O que a pessoa pode fazer na comunidade (informado pelo servidor; só para a interface). */
export interface CommunityStatus {
  canParticipate: boolean;
  suspendedUntil: string | null;
  canModerate: boolean;
}

export interface PublicProfileDetail extends PublicProfile {
  memberSince: string;
  postCount: number;
  blockedByMe: boolean;
  isMe: boolean;
}

// ---------- Perfil e assinatura ----------

export type SubscriptionState =
  | 'nenhuma'
  | 'ativa'
  | 'em_recuperacao' // falha no pagamento, período de carência da loja
  | 'cancelada_ate_fim' // cancelada, mas com acesso até o fim do período
  | 'expirada';

/** 'teste' = loja de testes da RevenueCat (sem cobrança; só em desenvolvimento). */
export type StorePlatform = 'apple' | 'google' | 'teste';

/**
 * Visão de assinatura apresentada na interface. No app real ela será obtida
 * do servidor (fonte confiável de direitos), nunca calculada no aparelho.
 */
export interface SubscriptionView {
  state: SubscriptionState;
  platform: StorePlatform | null;
  currentPeriodEnd: string | null;
  /** Link da loja para gerenciar/cancelar (informado pelo servidor). */
  managementUrl?: string | null;
  /** Compra de teste (sandbox/loja de testes): não é cobrança real. */
  sandbox?: boolean;
  /** A loja vai cobrar a próxima mensalidade automaticamente. */
  autoRenew?: boolean;
}

export interface Plan {
  id: ID;
  name: string;
  priceLabel: string;
  periodLabel: string;
  benefits: string[];
}

export interface PrivateProfile {
  id: ID;
  fullName: string;
  publicName: string;
  /** Privado: nunca exibido para outras pessoas. */
  email: string;
  createdAt: string;
  avatarInitials: string;
}

export interface AppNotification {
  id: ID;
  /** Ex.: aviso_equipe, comunidade_curtida, comunidade_comentario, comunidade_moderacao. */
  type: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  /** Publicação relacionada, quando houver (abre ao tocar). */
  postId?: ID | null;
}
