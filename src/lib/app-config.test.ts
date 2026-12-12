import { DEFAULT_APP_CONFIG, parseAppConfig } from './app-config';

describe('configurações do app', () => {
  it('usa o padrão sem dados', () => {
    expect(parseAppConfig(null)).toEqual(DEFAULT_APP_CONFIG);
  });

  it('lê os valores do painel', () => {
    const c = parseAppConfig([
      { chave: 'aviso.ativo', valor: true },
      { chave: 'aviso.mensagem', valor: ' Receitas novas! ' },
      { chave: 'inicio.subtitulo', valor: '' },
      { chave: 'recursos.comunidade', valor: false },
      { chave: 'contato.email_suporte', valor: 'oi@lancheira.com.br' },
      { chave: 'contato.instagram_url', valor: 'https://instagram.com/x' },
    ]);
    expect(c.notice).toEqual({ active: true, message: 'Receitas novas!' });
    expect(c.homeSubtitle).toBe('');
    expect(c.features).toEqual({ community: false, planner: true, videos: true });
    expect(c.contact).toEqual({ supportEmail: 'oi@lancheira.com.br', instagramUrl: 'https://instagram.com/x' });
  });

  it('ignora tipos errados e links inseguros', () => {
    const c = parseAppConfig([
      { chave: 'recursos.planejador', valor: 'false' },
      { chave: 'legal.termos_url', valor: 'javascript:alert(1)' },
      { chave: 'contato.email_suporte', valor: 'nao-e-email' },
    ]);
    expect(c.features.planner).toBe(true);
    expect(c.legal.termsUrl).toBe('');
    expect(c.contact.supportEmail).toBe('');
  });

  it('não mostra aviso ligado sem mensagem', () => {
    expect(parseAppConfig([{ chave: 'aviso.ativo', valor: true }]).notice.active).toBe(false);
  });

  it('lê a capa única dos vídeos só se for https', () => {
    expect(parseAppConfig([{ chave: 'videos.capa_url', valor: 'https://x.supabase.co/a.jpg' }]).videoCoverUrl).toBe(
      'https://x.supabase.co/a.jpg',
    );
    expect(parseAppConfig([{ chave: 'videos.capa_url', valor: 'javascript:alert(1)' }]).videoCoverUrl).toBe('');
    expect(parseAppConfig([{ chave: 'videos.capa_url', valor: '' }]).videoCoverUrl).toBe('');
  });
});
