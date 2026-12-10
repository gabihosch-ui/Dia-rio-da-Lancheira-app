# Publicação nas lojas (Fase 7)

Checklist preliminar — nada disso foi feito ainda.

## Contas e identificação
- [ ] Conta Apple Developer (organização) e Google Play Console.
- [ ] Confirmar bundle ID / package (`br.com.diariodalancheira.app` é provisório).
- [ ] Projeto EAS (`npx eas-cli@latest init`) e perfis de build (development, preview, production).

## Materiais
- [x] Ícone e splash oficiais (a partir da logo oficial).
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
