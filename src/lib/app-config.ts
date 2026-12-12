/**
 * Configurações do app editadas pela equipe no painel (tabela configuracoes_app).
 * O app só lê. Valores ausentes ou de tipo errado caem no padrão abaixo, para
 * que uma configuração malformada nunca quebre uma tela.
 */
export interface AppConfig {
  notice: { active: boolean; message: string };
  homeSubtitle: string;
  features: { community: boolean; planner: boolean; videos: boolean };
  contact: { supportEmail: string; instagramUrl: string };
  legal: { termsUrl: string; privacyUrl: string };
  /** Capa única de todos os vídeos (vazio: cada vídeo usa a foto da receita). */
  videoCoverUrl: string;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  notice: { active: false, message: '' },
  homeSubtitle: 'O que vai para a lancheira esta semana?',
  features: { community: true, planner: true, videos: true },
  contact: { supportEmail: '', instagramUrl: '' },
  legal: { termsUrl: '', privacyUrl: '' },
  videoCoverUrl: '',
};

type Raw = { chave: string; valor: unknown }[];

function bool(map: Map<string, unknown>, key: string, fallback: boolean): boolean {
  const v = map.get(key);
  return typeof v === 'boolean' ? v : fallback;
}

function text(map: Map<string, unknown>, key: string, fallback: string): string {
  const v = map.get(key);
  return typeof v === 'string' ? v.trim() : fallback;
}

/** Só aceita links https (evita abrir esquemas inesperados a partir de um valor do banco). */
function link(map: Map<string, unknown>, key: string): string {
  const v = text(map, key, '');
  return /^https:\/\/\S+$/.test(v) ? v : '';
}

export function parseAppConfig(rows: Raw | null | undefined): AppConfig {
  const map = new Map((rows ?? []).map((r) => [r.chave, r.valor]));
  const d = DEFAULT_APP_CONFIG;
  const message = text(map, 'aviso.mensagem', '');
  const email = text(map, 'contato.email_suporte', '');
  return {
    notice: { active: bool(map, 'aviso.ativo', false) && message !== '', message },
    homeSubtitle: text(map, 'inicio.subtitulo', d.homeSubtitle),
    features: {
      community: bool(map, 'recursos.comunidade', true),
      planner: bool(map, 'recursos.planejador', true),
      videos: bool(map, 'recursos.videos', true),
    },
    contact: {
      supportEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : '',
      instagramUrl: link(map, 'contato.instagram_url'),
    },
    legal: { termsUrl: link(map, 'legal.termos_url'), privacyUrl: link(map, 'legal.privacidade_url') },
    videoCoverUrl: link(map, 'videos.capa_url'),
  };
}
