# Publicação nas lojas (Fase 7)

Situação em 11/12/2026: o app está limpo de restos de protótipo; falta o ambiente de produção, as contas das lojas e o build.

## Ambiente de produção (antes do primeiro build das lojas)
- [x] Sem textos, botões e dados de protótipo na versão publicada; sem as variáveis do Supabase o app mostra "indisponível" em vez de dados fictícios (`src/lib/demo-mode.ts`).
- [x] `eas.json`: cada perfil usa o seu ambiente da Expo.
- [x] Supabase de produção `diario-lancheira-prod` criado e com as 11 migrações aplicadas — ver `docs/SUPABASE_PRODUCAO.md`.
- [x] As 7 Edge Functions publicadas na produção.
- [ ] Nele: cadastrar os segredos, webhooks (push e RevenueCat), login com Google/Apple, endereços de retorno e envio de e-mail próprio (SMTP).
- [ ] Cadastrar em `production` na Expo: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY` e `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`. **Nunca** a `EXPO_PUBLIC_REVENUECAT_TEST_KEY` (em 12/12/2026 só o ambiente `preview` tem variáveis).
- [ ] Publicar o painel apontando para a produção; cadastrar a equipe e ligar a verificação em duas etapas.
- [ ] Painel › Configurações: e-mail de suporte, links dos Termos e da Política (em branco no dev em 11/12/2026).
- [ ] Revisar e publicar as receitas.

## Contas e identificação
- [ ] Conta Apple Developer (organização) e Google Play Console.
- [ ] Confirmar bundle ID / package (`br.com.diariodalancheira.app` é provisório).
- [x] Projeto EAS e perfis de build (development, preview, production).

## Materiais
- [x] Ícone oficial.
- [ ] Splash: no Android 12+ o logo largo passa do círculo do sistema (precisa de 121 dp de raio, cabem 96) e deve aparecer cortado; nova versão aguardando escolha (12/12/2026).
- [ ] Capturas de tela iPhone/Android, descrição, palavras-chave.
- [ ] Política de privacidade e Termos de uso publicados (URL). Rascunhos prontos em `docs/legal/` e páginas em `site-legal/` (10/12/2026); publicados em https://app2.diariodalancheira.com.br (10/12/2026); falta a revisão jurídica. Ver `docs/LGPD.md`.
- [ ] Formulários de privacidade (App Privacy / Data safety). Respostas sugeridas em `docs/LGPD.md`.

## Requisitos de revisão relevantes
- [ ] Assinatura via compra interna, com preço, período e renovação claros na tela de compra; botão "Restaurar compras".
- [x] Exclusão de conta dentro do app (apaga também na RevenueCat e revoga o login da Apple quando configurado). Pedido fora do app: `site-legal/excluir-conta.html` (Google Play).
- [x] Conteúdo gerado por usuários: termos aceitos (com versão), regras com tolerância zero, moderação, denúncia, bloqueio. Falta o contato do responsável (`[PREENCHER]`).
- [ ] Login com Apple obrigatório se houver login social de terceiros no iOS.
- [ ] Google Cloud: preencher página inicial e Política de privacidade no Branding e **publicar** a tela de permissão OAuth (hoje está em "Testando", só usuários de teste entram com o Google).
- [ ] Tela do Google mostrar "Diário da Lancheira" em vez de `cffgnnbbyhfufnrkcybs.supabase.co`: (a) login nativo do Google (sem custo; precisa de cliente Android com SHA-1, cliente iOS e build novo) **ou** (b) domínio personalizado no Supabase, ex. `login.diariodalancheira.com.br` (plano pago + complemento de domínio). Em ambos, verificar a marca (nome e logo) na tela de permissão do Google. Ver `docs/LOGIN_SOCIAL.md`.
- [ ] Classificação etária; público adulto.

## Testes
- [ ] TestFlight (interno/externo) e teste interno no Google Play.
- [ ] Compras em sandbox: compra, renovação, cancelamento, reembolso, restauração.
- [ ] iPhone e Android reais, telas pequenas e grandes, desempenho.
