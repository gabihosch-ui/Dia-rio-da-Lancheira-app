/**
 * Regras puras das telas de configurações, equipe, notificações e auditoria.
 * Espelham as validações das funções do banco (migração 4); o banco valida de novo.
 */

export type ConfigType = 'texto' | 'texto_longo' | 'booleano' | 'email' | 'url';
export type ConfigValue = string | boolean;

export interface ConfigRow {
  chave: string;
  grupo: string;
  rotulo: string;
  ajuda: string;
  tipo: ConfigType;
  valor: ConfigValue;
  publica: boolean;
  ordem: number;
  atualizado_em: string;
}

export const CONFIG_TEXT_LIMIT: Record<Exclude<ConfigType, 'booleano'>, number> = {
  texto: 200,
  texto_longo: 1000,
  email: 300,
  url: 300,
};

/** Retorna a mensagem de erro, ou null se o valor é aceito. */
export function validateConfigValue(tipo: ConfigType, valor: ConfigValue): string | null {
  if (tipo === 'booleano') return typeof valor === 'boolean' ? null : 'Escolha ligado ou desligado.';
  if (typeof valor !== 'string') return 'Valor deve ser texto.';
  const v = valor.trim();
  const limit = CONFIG_TEXT_LIMIT[tipo];
  if (v.length > limit) return `Máximo de ${limit} caracteres.`;
  if (v === '') return null;
  if (tipo === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return 'E-mail inválido.';
  if (tipo === 'url' && !/^https:\/\/\S+$/.test(v)) return 'O link deve começar com https://';
  return null;
}

/** Agrupa as configurações mantendo a ordem definida no banco. */
export function groupConfigs(rows: ConfigRow[]): { grupo: string; itens: ConfigRow[] }[] {
  const out: { grupo: string; itens: ConfigRow[] }[] = [];
  for (const r of [...rows].sort((a, b) => a.ordem - b.ordem || a.chave.localeCompare(b.chave))) {
    const g = out.find((x) => x.grupo === r.grupo);
    if (g) g.itens.push(r);
    else out.push({ grupo: r.grupo, itens: [r] });
  }
  return out;
}

export type Role = 'admin' | 'editor' | 'moderador';

export const ROLE_INFO: Record<Role, { label: string; description: string }> = {
  admin: { label: 'Admin', description: 'Acesso total: equipe, configurações, notificações, auditoria e conteúdo.' },
  editor: { label: 'Editor', description: 'Cria, edita e publica receitas e categorias.' },
  moderador: { label: 'Moderador', description: 'Moderação da comunidade (telas chegam com a fase da Comunidade).' },
};

export const NOTIFICATION_LIMITS = { titulo: [3, 120] as const, corpo: 500 };

export function validateNotification(
  titulo: string,
  corpo: string,
  destino: 'todos' | 'pessoa',
  email: string,
): Partial<Record<'titulo' | 'corpo' | 'email', string>> {
  const e: Partial<Record<'titulo' | 'corpo' | 'email', string>> = {};
  const t = titulo.trim();
  if (t.length < NOTIFICATION_LIMITS.titulo[0] || t.length > NOTIFICATION_LIMITS.titulo[1]) {
    e.titulo = 'O título deve ter de 3 a 120 caracteres.';
  }
  if (corpo.trim().length > NOTIFICATION_LIMITS.corpo) e.corpo = 'A mensagem deve ter até 500 caracteres.';
  if (destino === 'pessoa' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) e.email = 'Informe um e-mail válido.';
  return e;
}

const ACTION_LABEL: Record<string, string> = {
  papel_concedido: 'Papel concedido',
  papel_removido: 'Papel removido',
  configuracao_alterada: 'Configuração alterada',
  notificacao_enviada: 'Notificação enviada',
  acesso_teste_concedido: 'Acesso de teste concedido',
  acesso_revogado: 'Acesso revogado',
  receita_salva: 'Receita salva',
  video_vinculado: 'Vídeo da receita vinculado',
  video_removido: 'Vídeo da receita removido',
  receita_status: 'Status da receita alterado',
  receita_excluida: 'Receita excluída',
  exclusao_solicitada: 'Exclusão de conta solicitada',
  conta_excluida: 'Conta excluída',
  regras_planejador_alteradas: 'Regras do Planejador alteradas',
  item_acompanhamento_criado: 'Item do Planejador criado',
  item_acompanhamento_alterado: 'Item do Planejador alterado',
};

/** Nome amigável da ação; ações desconhecidas aparecem com o código, sem quebrar a tela. */
export function actionLabel(acao: string): string {
  return ACTION_LABEL[acao] ?? acao.replace(/_/g, ' ');
}

/** Resumo curto dos detalhes da auditoria (nunca contém e-mail ou tokens). */
export function detailsSummary(detalhes: Record<string, unknown> | null): string {
  if (!detalhes) return '';
  return Object.entries(detalhes)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ')
    .slice(0, 160);
}

// ---------- Planejador ----------

export interface PlannerRulesForm {
  min: number;
  max: number;
  maxCustom: number;
}

/** Mesmas regras de admin_salvar_regras_planejador (o servidor confere de novo). */
export function validatePlannerRules(r: PlannerRulesForm): string | null {
  const whole = (n: number) => Number.isInteger(n);
  if (!whole(r.min) || !whole(r.max) || !whole(r.maxCustom)) return 'Use apenas números inteiros.';
  if (r.min < 1 || r.min > 10 || r.max < 1 || r.max > 10) return 'Mínimo e máximo devem ficar entre 1 e 10.';
  if (r.min > r.max) return 'O mínimo não pode ser maior que o máximo.';
  if (r.maxCustom < 0 || r.maxCustom > 10) return 'Itens próprios por dia: de 0 a 10.';
  return null;
}

export const SIDE_ITEM_KINDS = {
  fruta: 'Frutas',
  proteina: 'Proteínas',
  acompanhamento: 'Acompanhamentos',
} as const;
export type SideItemKind = keyof typeof SIDE_ITEM_KINDS;

export function validateSideItemName(nome: string): string | null {
  const n = nome.trim();
  return n.length < 2 || n.length > 40 ? 'O nome deve ter de 2 a 40 caracteres.' : null;
}

// -----------------------------------------------------------------------------
// Capa única dos vídeos (configuração videos.capa_url)
// -----------------------------------------------------------------------------
export const VIDEO_COVER_KEY = 'videos.capa_url';
/** Pasta do bucket "receitas" onde ficam as capas dos vídeos (as policies exigem "capas/"). */
export const VIDEO_COVER_FOLDER = 'capas/videos/';

export function newVideoCoverPath(now = Date.now()): string {
  return `${VIDEO_COVER_FOLDER}${now}.jpg`;
}

/**
 * Dado o endereço público salvo na configuração, devolve o caminho do arquivo
 * no bucket — só se ele estiver na pasta das capas dos vídeos deste projeto.
 * Usado para apagar a foto antiga; qualquer outro endereço é ignorado.
 */
export function videoCoverPathFromUrl(url: string, publicBase: string): string | null {
  const prefix = publicBase.endsWith('/') ? publicBase : `${publicBase}/`;
  if (!url.startsWith(prefix)) return null;
  const path = decodeURIComponent(url.slice(prefix.length).split('?')[0]);
  return path.startsWith(VIDEO_COVER_FOLDER) && !path.includes('..') ? path : null;
}
