# Fases do projeto

Regra: uma fase só começa após aprovação da anterior. Antes de iniciar, revisar contratos já existentes (`src/domain/models.ts`, `src/services/types.ts`) para evitar retrabalho.

## Fase 1 — Fundação e protótipo navegável ✅ Aprovada em 16/11/2026 (testada no celular via Expo Go)

| Entrega | Status | Onde |
|---|---|---|
| Projeto Expo funcionando | ✅ | SDK 58, `npm start` |
| Navegação com 5 abas | ✅ | `src/app/(tabs)/_layout.tsx` |
| Sistema de identidade visual (tokens, logo e cores oficiais) | ✅ | `src/theme/tokens.ts`, `assets/brand/` |
| Tela Início | ✅ | `src/app/(tabs)/index.tsx` |
| Catálogo de Receitas (busca, categorias, filtros, favoritas) | ✅ | `src/app/(tabs)/receitas.tsx` |
| Detalhe da receita (vídeo, ingredientes, preparo, congelamento, dicas, perguntas) | ✅ | `src/app/receita/[id].tsx` |
| Adicionar receita ao Planejador (escolher semana) | ✅ | `src/components/recipes/add-to-planner-sheet.tsx` |
| Tela do Planejador (ativas, rascunhos, anteriores, arquivar) | ✅ | `src/app/(tabs)/planejador.tsx` |
| Seis etapas do Planejador com validação | ✅ | `src/app/planejador/[id].tsx` |
| Feed da Comunidade com 5 categorias, curtir, denunciar | ✅ | `src/app/(tabs)/comunidade.tsx` |
| Criação de publicação | ✅ (local, sem envio) | `src/app/comunidade/nova.tsx` |
| Perfil | ✅ | `src/app/(tabs)/perfil.tsx` |
| Tela de assinatura R$ 24,90 (5 estados simuláveis) | ✅ | `src/app/assinatura.tsx` |
| Componentes reutilizáveis | ✅ | `src/components/` |
| Dados demonstrativos separados | ✅ | `src/data/demo/`, `src/services/demo.ts` |
| Layout responsivo (largura máxima em tablet/web) | ✅ | `Screen` em `primitives.tsx` |
| Estados de carregamento, erro e vazio | ✅ | `src/components/ui/states.tsx` (erro simulável no Perfil) |
| Prévia no Expo Go | ✅ | só usa módulos incluídos no Expo Go |
| Documentação inicial | ✅ | `README.md`, `docs/` |
| Testes das regras críticas do Planejador | ✅ | `src/lib/planner.test.ts` (7 testes) |

Pendências da Fase 1 que dependem de material da marca: logo, cores/fonte oficiais, ícone, splash, fotos.

## Fase 2 — Backend, autenticação e segurança ✅ Concluída em 16/11/2026 (exceto login Apple/Google, adiado para junto da Fase 3)

- [x] Decisão: projeto Supabase novo na nuvem, em organização separada da área de membros.
- [x] Projeto Supabase **novo** `diario-lancheira-dev` (ref `cffgnnbbyhfufnrkcybs`), em organização própria.
- [x] Cliente Supabase com sessão em armazenamento seguro (`src/lib/supabase.ts`, `src/lib/secure-session-storage.ts`).
- [x] Migração 1 escrita: perfis, papéis, auditoria, notificações, exclusão de conta, RLS (`supabase/migrations/`).
- [x] Migração 1 aplicada no projeto de desenvolvimento (16/11/2026). Conferido: sem login, todas as tabelas negam acesso.
  - Para aplicar novas migrações: `npx.cmd supabase db push --remote`.
- [x] Cadastro/login por e-mail, recuperação de senha, sair; rotas protegidas (`Stack.Protected`); sessão em `expo-secure-store`.
  - Testado no celular (Expo Go) em 16/11/2026: cadastro, login, perfil, edição de nome e sair.
- [x] Recuperação de senha: URLs de retorno `exp://**` (Expo Go) e `diariodalancheira://**` cadastradas no projeto dev.
  - [x] Link testado no celular (Expo Go) em 16/11/2026.
- [x] Exclusão de conta imediata: Edge Function `excluir-conta` (login recente, auditoria, cascata) + migração 2. Publicada no dev e testada no celular.
- [~] Login com Apple e Google (09/12/2026): código pronto (ver `docs/LOGIN_SOCIAL.md`). Google configurado e testado no Android em 10/12/2026 (tela de permissão em "Testando"); Apple aguarda a conta Apple Developer e um build de iOS.
- [x] Novo visual da tela de entrada (10/12/2026), aprovado a partir da prévia: topo amarelo claro com a logo, cartão branco com Apple/Google primeiro, depois e-mail e senha, botão "Entrar" azul-marinho, "Criar conta" como link no rodapé e aviso legal uma vez só.
- [x] Perfil real: leitura, edição de nomes, exclusão de conta.
- [x] `npm run test:rls`: 27/27 aprovados em 16/11/2026 (isolamento + exclusão de conta) — duas contas de teste comuns e uma descartável por execução, no projeto dev ("Confirm email" desligado só no dev).
- [x] Perfis privados/públicos, papéis administrativos, auditoria, estrutura de notificações.
- [x] RLS em todas as tabelas com dados de usuário; funções privilegiadas no schema `private`, com auditoria.
- [x] Testes automatizados: cenários 1, 4, 5, 6 e 10 de `SEGURANCA.md`.
- [→] Receitas, Planejador e Comunidade continuam com dados demonstrativos: ligam ao Supabase nas Fases 4, 5 e 6.

## Reorganização do cronograma (17/11/2026)

A integração de assinaturas com Apple/Google foi **adiada**. Nova ordem: Fase 3 = Biblioteca de receitas; a assinatura comercial passa a ser uma fase posterior (ver `docs/ASSINATURAS.md`). Até lá, conteúdo exclusivo é liberado apenas por **acesso de teste concedido por admin no servidor** — não é assinatura nem comprovante de pagamento.

## Fase 3 — Biblioteca de receitas (em andamento)

| Entrega | Status |
|---|---|
| 3.1 Análise e modelagem (nomes em português, padrão do projeto) | ✅ |
| 3.2 Migração 3: receitas, categorias, unidades, ingredientes, passos, congelamento, vídeos, favoritos, direitos de acesso, RLS, funções administrativas, bucket de capas | ✅ escrita e validada localmente (PGlite) · ⏳ aplicar no dev |
| 3.2 Função `video-token` (direito no servidor, limite de pedidos, token temporário) | ✅ escrita · ⏳ publicar no dev |
| 3.3 Catálogo real: busca sem acento, categorias do banco, filtros, destaques, paginação | ✅ |
| 3.3 Página da receita: capa, categorias, tempo, rendimento, ingredientes marcáveis, preparo numerado, congelamento | ✅ |
| 3.4 Favoritos persistidos por usuário | ✅ |
| 3.4 Player de vídeo (expo-video) com endereço temporário | ✅ no app · ⚠️ **reprodução real pendente das credenciais do Cloudflare Stream** |
| 3.5 Painel web (`admin/`): receitas, foto, ingredientes/etapas com ordem, congelamento, categorias, vídeo, rascunho/publicar/despublicar, acessos de teste | ✅ |
| 3.6 Testes de integração da Fase 3 (`tests/integration/receitas.test.ts`) | ✅ escritos · ⏳ executar após publicar no dev |
| "Adicionar ao Planejador" | ✅ Fase 4 |
| Compartilhar link | Não implementado: não há rota pública segura ainda |

## Vídeos no Cloudflare Stream (dezembro/2026)

Detalhes em `docs/VIDEOS.md`. Mesma conta Cloudflare da área de membros, token exclusivo deste app.

| Entrega | Status |
|---|---|
| Função `video-admin` (envio TUS direto à Cloudflare, vincular, situação, remover, descartar) + módulo `_shared/cloudflare-stream.ts` com testes | ✅ escrita · ⏳ publicar no dev |
| Painel: enviar/trocar/remover vídeo com progresso, situação automática, vincular vídeo existente por ID | ✅ |
| Segredos `CLOUDFLARE_*` no Supabase dev | ⏳ dependem do token criado pela dona da conta |
| Teste ponta a ponta (enviar no painel → assistir no app) | ⏳ após segredos e publicação das funções |

## Ajustes da receita (dezembro/2026)

| Entrega | Status |
|---|---|
| Migração 6 `20261210090000_receitas_dificuldade.sql` (não destrutiva): coluna `dificuldade` (facil/media/dificil, padrão facil) + `admin_definir_dificuldade` | ✅ escrita e validada localmente (PGlite, `supabase/tests/validar-dificuldade-pglite.mjs`, também junto com a migração 5) · ⏳ aplicar no dev |
| Painel: três informações — Preparo (tempo total), Dificuldade e Rendimento. O tempo total vai em `tempo_preparo_min` (forno/fogo = 0); receitas antigas mostram a soma | ✅ |
| App: abaixo do título, Preparo · Dificuldade · Rendimento (Congelamento segue na seção própria) | ✅ |
| Vídeos curtos verticais (9:16) no player do app | ✅ |
| Migração 9 `20261214090000_receitas_dicas.sql` (não destrutiva): tabela `receita_dicas` (conteúdo protegido, como o congelamento) + `admin_definir_dicas` | ✅ escrita e validada localmente (PGlite, `supabase/tests/validar-dicas-pglite.mjs`, 17 verificações) · ✅ aplicada no dev em 10/12/2026 |
| Painel: campo "Dicas" (uma por linha) no cadastro da receita | ✅ |
| App: balão amarelo "Dicas" no fim da receita, só quando a equipe escreveu alguma | ✅ |
| Tela de Receitas em ordem embaralhada (sorteada ao abrir o app e ao puxar para atualizar; estável ao rolar e filtrar). "Novas" da tela inicial, "Em destaque" e o Planejador seguem por data | ✅ (10/12/2026) |
| Tela de Receitas: atalhos só Todas, Pães, Bolinhos, Salgados, Doces e Sem glúten; filtros só Favoritos e Congeláveis (nada apagado do banco) | ✅ |
| Botões principais e secundários do app em azul-marinho da logo | ✅ |
| Migração 11 `20261216090000_capa_videos.sql` (não destrutiva): configuração `videos.capa_url` em `configuracoes_app` | ✅ validada localmente (PGlite, `supabase/tests/validar-capa-videos-pglite.mjs`, 10 verificações, também junto com a migração 10 LGPD) · ✅ aplicada no dev em 11/12/2026 |
| Painel: Configurações → Vídeos → "Capa dos vídeos" (enviar, trocar, remover) | ✅ |
| App: todos os vídeos usam a capa única; sem capa definida, cada vídeo usa a foto da receita | ✅ |
| App: coração na foto da receita favorita ou desfavorita sem abrir (Início e Receitas) | ✅ (11/12/2026; falta conferir no celular) |

## Conteúdo: receitas do Curso de Pães Caseiros (10/12/2026)

| Entrega | Status |
|---|---|
| 10 receitas do curso (texto do e-book; ingredientes e códigos dos vídeos lidos da área de membros, só leitura, com autorização do Victor) cadastradas como **rascunho** na categoria Pães, com título em maiúsculas, foto do e-book, vídeo, congelamento, dicas e dificuldade média — scripts `supabase/dados/20261210_receitas_curso_paes*.sql` | ✅ validado localmente (PGlite) · ✅ gravado no dev em 10/12/2026 · ⏳ revisar e publicar pelo painel |

## Painel administrativo — ampliação (dezembro/2026)

Formato escolhido: ampliar o painel web `admin/` (não há telas de administração dentro do app).

| Entrega | Status |
|---|---|
| Migração 4 `20261208090000_painel_admin.sql`: `configuracoes_app`, `envios_notificacao`, funções `admin_resumo`, `admin_listar/salvar_configuracao(oes)`, `admin_listar_equipe`, `admin_definir_papel`, `admin_enviar_notificacao`, `admin_listar_envios`, `admin_listar_auditoria` | ✅ escrita e validada localmente (PGlite, 30 cenários em `supabase/tests/validar-painel-pglite.mjs`) · ⏳ aplicar no dev **depois** da migração 3 |
| Painel: Início (números), Equipe e papéis, Notificações, Configurações do app, Auditoria | ✅ |
| App lê `configuracoes_app`: aviso na tela inicial, frase da tela inicial, abas Planejador/Comunidade e vídeos liga/desliga, links de ajuda no Perfil | ✅ (modo demonstração usa os valores padrão) |
| Moderação de denúncias no painel | ✅ Fase 6 (aba Moderação) |
| Gestão de assinaturas no painel | ✅ Fase 5 (aba Assinaturas) |

## Fase 4 — Planejador completo
| Item | Situação |
|---|---|
| Tabelas, RLS por pessoa e funções de gravação (migração 5, `20261209090000_planejador.sql`) | ✅ validado localmente (PGlite, 48 verificações); ⬜ aplicar no Supabase dev |
| App: semanas salvas na conta, receitas reais na etapa 1 (busca + "ver mais"), lista de compras somando ingredientes iguais | ✅ |
| Rascunho / ativo / arquivado, reativar, apagar, reaproveitar semana | ✅ |
| Itens próprios por dia (etapa 4) | ✅ |
| Compartilhar cardápio + lista (texto) | ✅ |
| Gerar PDF | ⬜ (precisa de `expo-print`, nova dependência nativa) |
| Painel: aba Planejador (números agregados, regras, frutas/proteínas/acompanhamentos) | ✅ |
| Testes de isolamento contra o Supabase dev (`tests/integration/planejador.test.ts`) | ⬜ rodar após aplicar a migração 5 |

## Fase 5 — Assinatura mensal R$ 24,90 (testada com a loja de testes em 09/12/2026; falta só o que depende das contas Apple/Google)

Detalhes em `docs/ASSINATURAS.md`. Decisão: RevenueCat (Victor, 09/12/2026).

| Entrega | Status |
|---|---|
| Migração 8 `20261213090000_assinaturas.sql` (não destrutiva): `assinaturas`, `eventos_pagamento`, direito único por pessoa, sincronização só pelo servidor, avisos e auditoria, funções do painel | ✅ validada localmente (PGlite, 29 verificações) · ✅ aplicada no dev |
| Funções `revenuecat-webhook` (segredo no cabeçalho, idempotente, consulta a RevenueCat) e `assinatura-sincronizar` (após compra/restauração; admin pode conferir outra conta) + `_shared/revenuecat.ts` com 17 testes | ✅ publicadas no dev · ✅ segredos `REVENUECAT_SECRET_API_KEY` e `REVENUECAT_WEBHOOK_AUTH` criados · ✅ webhook cadastrado na RevenueCat |
| App: compra pela RevenueCat (`react-native-purchases`), preço vindo da loja, restaurar compras, gerenciar na loja, estados ativa/problema no pagamento/cancelada/expirada vindos do servidor, avisos que abrem a tela de assinatura | ✅ · ⚠️ compra real só no app de desenvolvimento (não no Expo Go) e depois das chaves |
| Painel: aba **Assinaturas** (números, receita estimada, filtros, compras de teste separadas, "Conferir na loja", últimos avisos) | ✅ |
| Testes de integração `tests/integration/assinaturas.test.ts` | ✅ escritos · ⏳ executar após aplicar no dev |
| Produtos nas lojas e chaves `appl_`/`goog_` | ⛔ dependem das contas Apple Developer e Google Play |
| Conta RevenueCat (projeto, Test Store, produto `clube_mensal`, entitlement `clube`, oferta `default` mensal) | ✅ 09/12/2026 |
| App de desenvolvimento Android (EAS, organização `diario-da-lancheira`, projeto `8727a9c0-…`) | ✅ 09/12/2026 |
| Compra de ponta a ponta com a loja de testes: comprar → aviso no servidor → Clube liberado no app | ✅ 09/12/2026 (no celular Android do Victor) |

## Fase 6 — Comunidade e moderação (em andamento, dezembro/2026)

Detalhes em `docs/COMUNIDADE.md`. Decisão: ler o feed é livre para quem está logado; publicar, comentar e curtir só com Clube (Victor, 09/12/2026).

| Entrega | Status |
|---|---|
| Migração 7 `20261212090000_comunidade.sql` (não destrutiva): publicações, fotos, comentários, curtidas, denúncias, bloqueios, aparelhos de push, limites, moderação, bucket privado | ✅ escrita e validada localmente (PGlite, 72 verificações, também junto com a migração do Planejador) · ⏳ aplicar no dev |
| Função `comunidade-foto` (tipo real, tamanho, metadados, nome gerado no servidor) + `_shared/image-sanitize.ts` com testes | ✅ escrita · ⏳ publicar no dev |
| Função `enviar-push` (Database Webhook → Expo) + `_shared/expo-push.ts` com testes | ✅ publicada no dev · ✅ webhook criado (10/12/2026) |
| `excluir-conta` apaga as fotos da comunidade | ✅ escrita · ⏳ publicar no dev |
| App: feed real com filtros e paginação, nova publicação com até 3 fotos, editar/excluir, comentários, curtidas, denúncia com motivo, bloqueio, perfil público, foto de perfil, lista de bloqueados | ✅ (modo demonstração continua funcionando sem .env) |
| App: notificações reais (abrir publicação, marcar como lidas) e registro de push | ✅ · ⚠️ push real só no app de teste instalado (não no Expo Go Android) |
| Push no Android: Firebase `diario-da-lancheira`, `google-services.json` no app, chave FCM V1 enviada à Expo | ✅ 09/12/2026 |
| Push de ponta a ponta no dev: segredo `PUSH_WEBHOOK_SECRET`, `enviar-push` publicada, Database Webhook (INSERT em `notificacoes`), aviso recebido no celular Android do Victor com o ícone da lancheira | ✅ 10/12/2026 |
| Painel: Moderação (fila agrupada, ocultar/restaurar, procedente/improcedente, pausar pessoa), acesso para o papel `moderador` | ✅ |
| Testes de integração `tests/integration/comunidade.test.ts` | ✅ escritos · ⏳ executar após aplicar no dev |

## Fase 7 — Auditoria, testes e publicação
Ver `docs/PUBLICACAO_LOJAS.md`.

### 7.1 — LGPD, termos e segurança dos dados (10/12/2026, aprovada pelo Victor)

Detalhes em `docs/LGPD.md`.

| Entrega | Status |
|---|---|
| Rascunhos da Política de Privacidade, Termos de Uso e Regras da Comunidade (`docs/legal/`) | ✅ escritos · ⏳ revisão jurídica e dados `[PREENCHER]` |
| Textos dentro do app (cadastro, login social, Perfil, Nova publicação) e páginas para o site (`site-legal/`) | ✅ · ⏳ publicar o site |
| Migração 10 `20261215090000_lgpd.sql` (não destrutiva): versão do aceite, `exportar_meus_dados`, prazos de guarda + `pg_cron`, MFA da equipe | ✅ validada localmente (PGlite, 25 verificações; as outras 6 validações continuam passando) · ✅ aplicada no dev em 10/12/2026 (job `lgpd-limpeza-diaria` agendado; MFA desligada) |
| Tela de aceite (idade + termos) para login social, contas antigas e nova versão dos termos | ✅ |
| Perfil › Baixar meus dados | ✅ (depende da migração 10) |
| Exclusão de conta: apaga na RevenueCat e revoga a Apple (`_shared/apple-revoke.ts`, 6 testes) | ✅ `excluir-conta` publicada no dev (10/12/2026) · 🔌 segredos `APPLE_*` |
| Painel: verificação em duas etapas (Minha segurança, código na entrada, exigência pela equipe) | ✅ · ⏳ cadastrar autenticadores e ligar a exigência |
