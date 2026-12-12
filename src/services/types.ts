/**
 * Contratos dos serviços de dados. Há duas implementações:
 *  - `demo.ts`: dados fictícios em memória (modo demonstração, sem .env);
 *  - `supabase-recipes.ts`: biblioteca real no Supabase do app.
 * As telas dependem apenas destes contratos.
 */
import type {
  AppNotification,
  ClubAccess,
  CommunityComment,
  CommunityPost,
  CommunityStatus,
  PostKind,
  Plan,
  PlannerRecipeSource,
  PlannerRules,
  PlannerStatus,
  PlannerWeek,
  PublicProfile,
  PublicProfileDetail,
  RecipeCategory,
  RecipeDetail,
  RecipeQuestion,
  RecipeSummary,
  ReportReason,
  ReportTarget,
  SideItem,
  Unit,
} from '@/domain/models';

/** Filtros do catálogo. Novos filtros (ex.: sem leite) só com dados cadastrados e revisados. */
export interface RecipeQuery {
  text?: string;
  categoryId?: string | null;
  freezableOnly?: boolean;
  quickOnly?: boolean;
  favoritesOnly?: boolean;
  /** Só as liberadas para quem não assina. */
  freeOnly?: boolean;
  /**
   * Quando informado, a lista vem embaralhada em vez de "mais recentes primeiro".
   * A mesma semente dá sempre a mesma ordem, então as páginas seguintes continuam
   * a sequência sem repetir nem pular receitas.
   */
  shuffleSeed?: number;
}

export interface Page<T> {
  items: T[];
  hasMore: boolean;
}

export const RECIPES_PAGE_SIZE = 20;

export type VideoTokenResult =
  | { ok: true; url: string; expiresAt: string }
  | { ok: false; reason: 'unavailable' | 'not_configured' | 'denied' | 'rate_limited' | 'error' };

export interface RecipesService {
  listCategories(): Promise<RecipeCategory[]>;
  listUnits(): Promise<Unit[]>;
  /** Receitas publicadas, mais recentes primeiro (ou embaralhadas com `shuffleSeed`), paginadas (página começa em 0). */
  search(query: RecipeQuery, page: number): Promise<Page<RecipeSummary>>;
  listFeatured(limit: number): Promise<RecipeSummary[]>;
  /** Metadados + conteúdo; `content` vem null quando o servidor bloqueia. */
  getDetail(id: string): Promise<RecipeDetail | null>;
  listQuestions(recipeId: string): Promise<RecipeQuestion[]>;
  listFavoriteIds(): Promise<string[]>;
  setFavorite(recipeId: string, favorite: boolean): Promise<void>;
  getMyAccess(): Promise<ClubAccess>;
  requestVideo(recipeId: string): Promise<VideoTokenResult>;
  /** Contrato para o Planejador (próxima fase). */
  getForPlanner(recipeIds: string[]): Promise<PlannerRecipeSource[]>;
}

export interface PostQuery {
  kind?: PostKind | null;
  authorId?: string | null;
  /** Cursor: data da última publicação já carregada. */
  before?: string | null;
}

export const POSTS_PAGE_SIZE = 20;

/** Foto escolhida no aparelho, já reduzida e regravada (sem EXIF/GPS). */
export interface PreparedPhoto {
  uri: string;
  width: number;
  height: number;
  /** Bytes JPEG em base64 (enviados à função comunidade-foto). */
  base64: string;
}

/**
 * Planejamentos da pessoa logada. No banco real, a RLS garante que cada pessoa
 * só vê os próprios, e toda gravação passa por funções que validam as regras.
 */
export interface PlannerService {
  getRules(): Promise<PlannerRules>;
  listSideItems(): Promise<SideItem[]>;
  listWeeks(): Promise<PlannerWeek[]>;
  /** Cria (week.id vazio) ou atualiza o planejamento inteiro. Devolve a versão salva. */
  saveWeek(week: PlannerWeek): Promise<PlannerWeek>;
  setStatus(id: string, status: Exclude<PlannerStatus, 'rascunho'>): Promise<void>;
  /** Reaproveitar semana: novo rascunho com o mesmo cardápio (sem a despensa). */
  duplicate(id: string, title: string, weekStart: string): Promise<string>;
  remove(id: string): Promise<void>;
}

export interface CommunityService {
  getStatus(): Promise<CommunityStatus>;
  listPosts(query: PostQuery): Promise<Page<CommunityPost>>;
  getPost(id: string): Promise<CommunityPost | null>;
  listComments(postId: string): Promise<CommunityComment[]>;
  /** Envia as fotos (uma a uma) e cria a publicação. Devolve o id. */
  createPost(
    input: { kind: PostKind; text: string; photos: PreparedPhoto[] },
    onProgress?: (sentPhotos: number) => void,
  ): Promise<string>;
  editPost(id: string, text: string): Promise<void>;
  deletePost(id: string): Promise<void>;
  addComment(postId: string, text: string): Promise<void>;
  deleteComment(id: string): Promise<void>;
  /** Devolve o total de curtidas atualizado. */
  setLike(postId: string, liked: boolean): Promise<number>;
  report(target: ReportTarget, reason: ReportReason, details: string): Promise<void>;
  setBlocked(userId: string, blocked: boolean): Promise<void>;
  listBlocked(): Promise<PublicProfile[]>;
  getProfile(userId: string): Promise<PublicProfileDetail | null>;
  getMyAvatarUrl(): Promise<string | null>;
  /** null remove a foto de perfil. */
  setAvatar(photo: PreparedPhoto | null): Promise<void>;
}

export interface NotificationsService {
  list(): Promise<AppNotification[]>;
  markAllRead(): Promise<void>;
  registerPushDevice(token: string, platform: 'ios' | 'android'): Promise<void>;
  unregisterPushDevice(token: string): Promise<void>;
}

export interface CatalogService {
  getPlan(): Promise<Plan>;
  listSideItems(): Promise<SideItem[]>;
}

export interface Services {
  recipes: RecipesService;
  planner: PlannerService;
  community: CommunityService;
  notifications: NotificationsService;
  catalog: CatalogService;
}

/** Erro padronizado exibido nas telas (mensagem amigável, sem detalhes técnicos). */
export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly code: 'network' | 'not_found' | 'forbidden' | 'invalid' | 'unknown' = 'unknown',
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}
