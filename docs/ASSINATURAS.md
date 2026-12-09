# Assinaturas

**Plano único:** Clube Diário da Lancheira — R$ 24,90/mês, renovação automática (preço final e tributos definidos nas lojas).

## Decisão (09/12/2026)

Compras internas da App Store e do Google Play **pela RevenueCat** (SDK `react-native-purchases`), em vez de integrar StoreKit 2 e Play Billing diretamente. Motivos: um único código para as duas lojas, validação de recibos, carência, reembolsos e renovações tratados pela RevenueCat, e uma **loja de testes** que permite testar a compra antes de existirem as contas Apple/Google. Custo: gratuito até US$ 2.500 de receita mensal; depois, 1% da receita (conferir a tabela atual em revenuecat.com/pricing).

## Como funciona

```
App (react-native-purchases)            RevenueCat                    Supabase
  │ Purchases.logIn(id do Supabase)        │                               │
  │ compra o pacote mensal ───────────────▶│ valida com Apple/Google       │
  │                                        │── aviso (webhook) ───────────▶│ revenuecat-webhook
  │── "confira minha assinatura" ─────────────────────────────────────────▶│ assinatura-sincronizar
  │                                        │◀── GET /v1/subscribers/{id} ──│ (chave secreta)
  │                                        │                               │ grava assinaturas + direitos_acesso
  │◀───────────── lê a própria assinatura (RLS) / RLS libera o Clube ──────│
```

- O app **nunca** decide se a pessoa assina. Ele só compra e pede ao servidor para conferir.
- O servidor sempre consulta a RevenueCat com a chave secreta (como a RevenueCat recomenda após cada aviso); o conteúdo do aviso só diz **quem** sincronizar.
- O direito ao conteúdo é uma linha `direitos_acesso` com `tipo = 'assinatura'` (uma por pessoa), mantida pelo servidor. Toda a RLS existente (receitas, vídeos, comunidade) passa a valer para assinantes sem mudança.
- Situações tratadas: compra, renovação, cancelamento (acesso até o fim do período), falha no pagamento com carência, expiração, reembolso, transferência entre contas, restaurar compras/troca de celular.
- Avisos no app (com push): "Bem-vinda ao Clube!", "Problema no pagamento da assinatura" e "Sua assinatura terminou". Tocar abre a tela de assinatura.
- Compras de teste (sandbox / loja de testes) liberam o acesso (a Apple testa assim na revisão), mas ficam marcadas e **não contam** nos números do painel.

## Onde está no código

| Parte | Arquivo |
|---|---|
| Migração 8 (não destrutiva) | `supabase/migrations/20261213090000_assinaturas.sql` |
| Validação local (29 verificações) | `node supabase/tests/validar-assinaturas-pglite.mjs .` |
| Regras de leitura da RevenueCat (17 testes) | `supabase/functions/_shared/revenuecat.ts` |
| Aviso da RevenueCat | `supabase/functions/revenuecat-webhook/` |
| Sincronizar após compra / pelo painel | `supabase/functions/assinatura-sincronizar/` |
| Compra no app | `src/lib/purchases.ts`, `src/state/subscription.tsx`, `src/app/assinatura.tsx` |
| Painel | `admin/src/pages/SubscriptionsPage.tsx` (aba **Assinaturas**, só admin) |
| Testes contra o Supabase dev | `tests/integration/assinaturas.test.ts` |

Tabelas: `assinaturas` (estado atual, uma por pessoa; a pessoa lê só a sua, admin lê todas, ninguém escreve pelo app) e `eventos_pagamento` (avisos recebidos, para não processar duas vezes e para diagnóstico; só admin lê; sem preço, país ou atributos pessoais). Excluir a conta apaga a assinatura.

## Situação em 09/12/2026

Testado de ponta a ponta com a **loja de testes da RevenueCat** no celular Android do Victor: compra → aviso no servidor → Clube liberado. Já feitos: migração 8 aplicada no dev, funções publicadas, segredos criados, webhook cadastrado, conta RevenueCat configurada, app de desenvolvimento (EAS) instalado. Falta só o que depende das contas Apple e Google.

**Lição do teste:** o produto precisa estar **ligado (Attach)** ao entitlement `clube`. Sem isso a RevenueCat confirma a compra, mas o servidor recebe "nenhuma" (sem direito) e o Clube não é liberado. O mesmo vale para os produtos reais da App Store e do Google Play quando forem criados.

## O que depende de configuração externa

| Passo | Depende de | Quem |
|---|---|---|
| Aplicar a migração 8 no Supabase dev | **Autorização escrita do Victor** | Claude, depois da autorização |
| Criar conta e projeto na RevenueCat; entitlement **`clube`**; oferta padrão com pacote **mensal** | Nada (gratuito) | Victor (Claude orienta) |
| Loja de testes da RevenueCat: produto mensal de teste → chave `test_...` em `EXPO_PUBLIC_REVENUECAT_TEST_KEY` | Conta RevenueCat | Victor |
| Segredos das funções no Supabase: `REVENUECAT_SECRET_API_KEY` (chave secreta `sk_...`) e `REVENUECAT_WEBHOOK_AUTH` (texto aleatório longo, 24+ caracteres) | Conta RevenueCat | Victor (no painel do Supabase) |
| Publicar `revenuecat-webhook` e `assinatura-sincronizar`; cadastrar o webhook na RevenueCat com o mesmo valor de `REVENUECAT_WEBHOOK_AUTH` no cabeçalho Authorization | Itens acima | Claude/Victor |
| App de teste instalado (development build via `eas build --profile development`) — a compra não funciona no Expo Go | Conta Expo (gratuita) | Victor |
| Produto `clube_mensal` R$ 24,90 na App Store Connect, acordo de apps pagos, dados bancários e fiscais, chave de API in-app → RevenueCat; chave `appl_...` | **Conta Apple Developer (US$ 99/ano)** | Victor |
| Assinatura `clube_mensal` R$ 24,90 no Google Play Console, perfil de pagamentos, conta de serviço → RevenueCat; chave `goog_...`; Real-time Developer Notifications | **Conta Google Play (US$ 25 uma vez)** | Victor |
| Termos de uso e política de privacidade publicados (as lojas exigem link na tela de compra) | Textos jurídicos | Victor |

## Como testar sem as contas Apple/Google

1. Criar a conta RevenueCat, o entitlement `clube`, um produto mensal na **Test Store** e a oferta padrão com o pacote mensal.
2. Colocar a chave `test_...` no `.env` (`EXPO_PUBLIC_REVENUECAT_TEST_KEY`).
3. Gerar o app de desenvolvimento (`npx.cmd eas-cli@latest build --profile development --platform android`; projeto na organização Expo `diario-da-lancheira`) e instalar no celular pelo link da página do build. Na conta grátis a fila pode passar de 1 hora.
   Para usar: deixar `npx.cmd expo start --dev-client --lan` rodando no computador (o app busca o código nele; sem o servidor a tela fica branca) e abrir o app no mesmo Wi-Fi. Se não achar o servidor, "Enter URL manually" com o endereço `http://<ip-do-computador>:8081`.
4. Assinar na tela "Meu plano e assinatura". Na loja de testes a mensalidade renova a cada 5 minutos, até 5 vezes, e depois expira (bom para ver os estados mudando).
5. Conferir no painel › Assinaturas (marque "Mostrar compras de teste").

A chave de testes **nunca** pode ir numa versão enviada às lojas (o app fecha sozinho). O código só a usa em modo de desenvolvimento.

## Pendências conhecidas

- Excluir a conta não apaga o cliente na RevenueCat (só no Supabase). Fazer junto da revisão de LGPD da Fase 7 (`DELETE /v1/subscribers/{id}`).
- Assinatura em família (Family Sharing) e oferta de teste grátis: não configuradas; decidir antes de publicar.
- Login com Apple/Google continua adiado (também depende das contas).
