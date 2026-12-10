# LGPD, termos e exigências das lojas

Atualizado em 10/12/2026 (Fase 7.1). Fonte dos textos: `docs/legal/*.md`.

## Textos legais

| Arquivo | O que é | Onde aparece |
|---|---|---|
| `docs/legal/politica-de-privacidade.md` | Política de Privacidade | app (`/legal/privacidade`), site (`site-legal/`) |
| `docs/legal/termos-de-uso.md` | Termos de Uso (inclui assinatura e tolerância zero da comunidade) | app (`/legal/termos`), site |
| `docs/legal/regras-da-comunidade.md` | Regras da Comunidade | app (`/legal/regras`, aviso em Nova publicação), site |
| `site-legal/excluir-conta.html` | Pedido de exclusão fora do app (exigência do Google Play) | site |

- Os `.md` são **rascunhos para revisão jurídica**: as notas `[REVISÃO JURÍDICA ...]` ficam só neles. Os campos `[PREENCHER ...]` aparecem no app e no site até serem preenchidos.
- Depois de editar um `.md`, rode `node scripts/gerar-textos-legais.mjs`. Ele gera `src/content/legal-texts.ts` (app) e `site-legal/*.html` (site). O `npm test` falha se os gerados estiverem desatualizados.
- **Mudança relevante no texto = nova versão**: altere `VERSAO_TERMOS` no script (formato `AAAA-MM-DD`) e gere de novo. Todas as pessoas veem a tela "Atualizamos nossos termos" no próximo acesso.
- **Publicado em 10/12/2026** no Cloudflare Pages (projeto `diario-da-lancheira-site`, domínio `app2.diariodalancheira.com.br` com CNAME na HostGator): `/politica-de-privacidade`, `/termos-de-uso`, `/regras-da-comunidade`, `/excluir-conta`. Para atualizar: gerar os arquivos e rodar `npx wrangler pages deploy site-legal --project-name diario-da-lancheira-site --branch main`. Colar os links em: painel › Configurações › Documentos, App Store Connect, Google Play Console e Google Cloud (tela de permissão OAuth).

## Aceite (prova do consentimento)

- Cadastro por e-mail: caixas "Tenho 18 anos ou mais" e "Li e aceito os Termos, as Regras e a Política" (com links). A versão aceita vai nos metadados do cadastro e é gravada no servidor por `aceitar_termos()` (data/hora do servidor, versão e registro na `auditoria`).
- Google/Apple e contas antigas: tela `aceitar-termos` (idade + aceite) antes de usar o app.
- Sem a migração 10 aplicada, o app não pede o aceite (não trava o dev).

## Direitos do titular (art. 18) no app

| Direito | Como |
|---|---|
| Acesso e portabilidade | Perfil › **Baixar meus dados** (`exportar_meus_dados()`, só dados da própria pessoa, JSON) |
| Correção | Perfil › Editar perfil |
| Eliminação | Perfil › Excluir minha conta (imediata, em cascata, fotos, RevenueCat e revogação da Apple) |
| Revogar consentimento | Notificações (push) desligáveis no app e no celular |
| Fora do app | e-mail de privacidade (prazo de 15 dias) e `site-legal/excluir-conta.html` |

## Inventário de dados (base para os formulários das lojas)

| Dado | Onde fica | Vinculado à pessoa | Finalidade |
|---|---|---|---|
| Nome completo, nome público, e-mail | Supabase (`auth.users`, `perfis_*`) | sim | conta, comunidade |
| Foto de perfil e fotos da comunidade (sem EXIF/GPS) | Supabase Storage privado | sim | comunidade |
| Publicações, comentários, curtidas, denúncias, bloqueios | Supabase | sim | comunidade, moderação |
| Favoritos, Planejador, preferências | Supabase | sim | funcionalidades do app |
| Situação da assinatura (sem cartão) | Supabase, RevenueCat, Apple/Google | sim | liberar o Clube |
| Token de push e plataforma | Supabase, Expo, Apple/Google (FCM) | sim | notificações |
| Pedidos de vídeo (30 dias) e IP ao assistir | Supabase, Cloudflare | sim | proteção do conteúdo |
| Auditoria (sem e-mail/nome) | Supabase | pseudônimo (id) | segurança |

Não há analytics, publicidade, rastreamento entre apps nem venda de dados → **sem App Tracking Transparency**.

### App Store › App Privacy (sugestão para preencher)

- *Contact Info*: Name, Email Address → App Functionality · Linked · Not used for tracking.
- *User Content*: Photos, Other User Content (posts/comentários) → App Functionality · Linked.
- *Identifiers*: User ID → App Functionality · Linked. Device ID (token de push) → App Functionality · Linked.
- *Purchases*: Purchase History → App Functionality · Linked.
- *Usage Data* / *Diagnostics*: não coletados (sem analytics/crash reporting de terceiros).

### Google Play › Data safety (sugestão)

- Coleta: Nome, E-mail, ID do usuário, Fotos, Outro conteúdo gerado pelo usuário, Histórico de compras, IDs do dispositivo (push).
- Finalidade: funcionalidade do app, gerenciamento da conta; prevenção de fraude e segurança (IP/registros).
- Compartilhamento: nenhum "compartilhamento" no sentido do Google (fornecedores que processam em nosso nome não contam).
- Criptografia em trânsito: sim. Exclusão: sim, no app e pelo link `excluir-conta`.

## Prazos de guarda (migração 10, `private.limpar_registros_antigos`)

| Registro | Prazo |
|---|---|
| `registro_tokens_video` | 30 dias |
| `notificacoes` | 1 ano |
| `eventos_pagamento` | 5 anos |
| `auditoria` | 5 anos |

Roda todo dia às 03:30 UTC pelo `pg_cron` (agendado pela própria migração quando a extensão existe). Prazos a confirmar com o jurídico.

## Pendências

- **Jurídico**: revisar os três textos, bases legais, transferência internacional (art. 33 / Res. ANPD 19/2024), cláusula de foro, direito de arrependimento nas compras pelas lojas, prazos de guarda.
- **Marco Civil, art. 15 (registros de acesso por 6 meses)**: os logs do Supabase Auth guardam IP por pouco tempo (depende do plano). Decidir com o jurídico se é preciso uma tabela própria de registros de acesso (IP + data/hora) com retenção de 6 meses.
- **Dados do controlador**: preenchidos em 10/12/2026 (Diário da Lancheira Ltda., CNPJ 47.788.779/0001-15; encarregada Gabriela de Lins Hosch Marconcini; atendimento@diariodalancheira.com.br; foro Blumenau/SC; Supabase em São Paulo). Endereço confirmado pelo Victor: Rua José Deeke, 1596, apto 306, Blumenau/SC.
- Colar os links publicados no painel, nas lojas e na tela de permissão do Google.
- **Revogação da Apple**: segredos `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (conteúdo do .p8 da chave "Sign in with Apple") e `APPLE_CLIENT_ID` (bundle ID) na função `excluir-conta`, quando houver conta Apple Developer. Só revoga quando a pessoa confirma com a Apple no iPhone (o app faz isso automaticamente para contas com Apple).
- **Produção**: ligar "Confirm email" no Auth; ligar "Exigir verificação em duas etapas da equipe" no painel depois de cada pessoa da equipe cadastrar o autenticador.
- **Moderação em até 24 horas**: compromisso escrito nos Termos (exigência da Apple para conteúdo gerado por usuários).
- Restringir a chave do Firebase (`google-services.json`) ao app Android no Google Cloud (a chave é pública por natureza).
