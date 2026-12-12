# Situação do projeto — Diário da Lancheira

Atualizado em 09/12/2026 (integração dos PRs 1 a 7 numa só branch e revisão geral).
Histórico anterior: `RECOVERY_REPORT.md` (recuperação de 26/11/2026).

## Resumo

- **Fase 1** (protótipo navegável): concluída e aprovada (16/11/2026).
- **Fase 2** (backend, autenticação e segurança): concluída. Login com Google e Apple: código pronto em 09/12/2026, aguardando configuração externa (`docs/LOGIN_SOCIAL.md`).
- **Fase 3** (biblioteca de receitas) + painel administrativo ampliado + vídeos no Cloudflare Stream + dificuldade da receita: código pronto.
- **Marca**: logo vetorizada, cores oficiais, ícone e splash no app e no painel. Botões do app em azul-marinho (10/12/2026).
- **Tela de Receitas** (10/12/2026): atalhos Todas, Pães, Bolinhos, Salgados, Doces e Sem glúten; filtros Favoritos e Congeláveis. As categorias Lancheiras e Congelamento continuam no banco e no painel, só não aparecem como atalho.
- **Fase 4** (Planejador salvo na conta), **Fase 6** (Comunidade e moderação) e **Fase 5** (assinatura R$ 24,90 pela RevenueCat): código pronto e validado localmente.
- Tudo acima está na `master` (PRs até o 20). Em 11/12/2026: ícone menor e capa única dos vídeos no PR 21; limpeza para produção e coração na foto da receita no ramo `claude/preparar-producao`.
- **Para publicar:** checklist em `docs/PUBLICACAO_LOJAS.md` (ambiente de produção, contas das lojas, builds).

## Verificações (09/12/2026, branch de integração)

| Verificação | Resultado |
|---|---|
| TypeScript do app (`npm run typecheck`) | ✅ sem erros |
| Lint do app (`npm run lint`) | ✅ sem erros nem avisos |
| Testes unitários do app (`npm test`) | ✅ 119 de 119 (19 arquivos) — 11/12/2026 |
| Painel: TypeScript, testes e build (`cd admin && npm test && npm run build`) | ✅ 45 de 45, build ok — 11/12/2026 |
| Bundle Android (`npx expo export --platform android`) | ✅ gerado |
| Validação local de TODAS as migrações em ordem (PGlite) | ✅ painel 30 · planejador 48 · dificuldade 10 · comunidade 72 · assinaturas 29 · dicas 17 · capa dos vídeos 10 |
| Testes de integração contra o Supabase dev (`npm run test:rls`) | 🔌 não executados: precisam de `.env` e `.env.test` |
| `expo-doctor` | 18/20 (as 2 restantes precisam de internet para a API da Expo) |

## Classificação das funcionalidades

Legenda: ✅ Concluída e validada · 🟦 Implementada, não validada no servidor · 🟨 Parcial · ⬜ Não implementada · 🔌 Depende de configuração externa

| Área | Funcionalidade | Estado | Observação |
|---|---|---|---|
| Arquitetura | Expo SDK 58, Expo Router, TS strict, camada de serviços (Supabase ou demonstração) | ✅ | |
| Interface | Marca oficial (logo, cores, ícone, splash) | ✅ | |
| Autenticação | E-mail, sessão segura, recuperação de senha, exclusão de conta | ✅ | testado no celular (Fase 2) |
| Autenticação | Login com Google | ✅ | testado no Android em 10/12/2026; tela de permissão do Google em "Testando" até existir a política de privacidade (`docs/LOGIN_SOCIAL.md`) |
| Interface | Novo visual da tela de entrada | 🔶 | aprovado pela prévia em 10/12/2026; aplicado no código, falta conferir num celular de verdade |
| Autenticação | Login com Apple (iPhone) | 🟦🔌 | código pronto; depende da conta Apple Developer e de build iOS |
| Autenticação | MFA para administradores | 🟦 | painel pronto e migração 10 no dev (Fase 7.1); falta cadastrar os autenticadores e ligar a exigência |
| LGPD | Política, Termos, Regras, aceite com versão, Baixar meus dados, prazos de guarda | 🟦 | rascunhos com dados do responsável, aguardando advogado; migração 10 aplicada no dev em 10/12/2026 (`docs/LGPD.md`) |
| Receitas | Catálogo, busca, filtros, favoritos, página da receita, dificuldade | 🟦 | |
| Receitas | Dicas no fim da receita (balão amarelo), editáveis no painel | 🟦 | migração 9 validada localmente e aplicada no dev (10/12/2026) |
| Vídeos | Capa única de todos os vídeos, trocada no painel (Configurações) | 🟦 | migração 11 validada localmente e aplicada no dev (11/12/2026) |
| Vídeos | Envio pelo painel e player com token temporário (Cloudflare Stream) | 🟦🔌 | segredos `CLOUDFLARE_*` e publicação das funções |
| Planejador | 6 etapas, semanas salvas na conta, lista de compras, compartilhar texto, aba no painel | 🟦 | PDF não implementado |
| Comunidade | Feed, fotos, comentários, curtidas, denúncias, bloqueios, perfil público, foto de perfil | 🟦 | |
| Moderação | Fila no painel, ocultar/restaurar, pausar autor | 🟦 | |
| Notificações | Lista real, marcar como lidas, push | ✅ | push testado no Android em 10/12/2026 (Firebase, EAS, webhook `enviar-push` no dev); iOS depende da conta Apple |
| Assinatura | Compra/restauração pela RevenueCat, estados vindos do servidor, aba no painel | ✅🔌 | testada de ponta a ponta com a loja de testes da RevenueCat (09/12/2026); faltam os produtos reais nas lojas (contas Apple/Google) |
| Administração | Início, receitas, categorias, planejador, acessos, equipe, notificações, configurações, auditoria, moderação, assinaturas | 🟦 | |
| Conteúdo | 10 receitas do Curso de Pães Caseiros (com vídeo) no dev | 🟦 | gravadas como rascunho em 10/12/2026; falta revisar e publicar no painel |
| Publicação | EAS, lojas, políticas | ⬜ | `docs/PUBLICACAO_LOJAS.md` |

## Problemas conhecidos

- **O que já está aplicado no Supabase dev não está claro.** `docs/FASES.md` marca as migrações 3 a 8 como "aplicar no dev", mas uma mensagem de commit diz que a do Planejador (5) já foi aplicada. Confirmar com `npx.cmd supabase migration list` (só leitura) antes de aplicar qualquer coisa.
- Testes de integração (receitas, planejador, comunidade, assinaturas) escritos, mas nunca executados contra o dev.
- Identificadores `br.com.diariodalancheira.app` provisórios: confirmar antes do primeiro build.
- PDF do Planejador e link público de receita não implementados.
- LGPD (10/12/2026): textos legais sem revisão jurídica e sem site publicado; registros de acesso de 6 meses (Marco Civil, art. 15) a decidir com o jurídico.

## Próxima etapa

1. Victor aprova a branch de integração e ela entra na `master` (os PRs 1 a 7 ficam cobertos por ela).
2. Com autorização escrita: conferir e aplicar as migrações pendentes no Supabase dev, publicar as Edge Functions e rodar `npm run test:rls`.
3. Depois: login com Apple/Google e preparação para as lojas (`ROADMAP.md`).
