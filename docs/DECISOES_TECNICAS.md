# Decisões técnicas

Formato: data — decisão — motivo. Não substituir uma decisão aprovada sem registrar a justificativa.

- **2026-11-16 — Expo SDK 58 + Expo Router + TypeScript strict.** Versão estável atual; roteamento por arquivos; prévia no Expo Go.
- **2026-11-16 — Abas JavaScript (`Tabs` do Expo Router) em vez de abas nativas.** Visual idêntico em iOS, Android e web, com as cores da marca; mais simples para avaliar o protótipo. Reavaliar abas nativas na Fase 7.
- **2026-11-16 — Ícones `@expo/vector-icons` (Ionicons).** Já suportado no Expo Go, multiplataforma, sem custo.
- **2026-11-16 — Fonte do sistema.** Fonte oficial da marca entra quando enviada (via `expo-font`).
- **2026-11-16 — Tema claro fixo.** A identidade é clara (fundo creme); modo escuro pode ser avaliado depois.
- **2026-11-16 — Camada de serviços com interface única.** Telas dependem de `Services`; dados demonstrativos isolados em `services/demo.ts` + `data/demo/`.
- **2026-11-16 — Estado do protótipo em Context em memória.** Sem persistência para não parecer funcional quando não é. Biblioteca de estado/cache (ex.: TanStack Query) será avaliada na Fase 2.
- **2026-11-16 — Regras do Planejador como funções puras testadas (Jest + jest-expo).** Reaproveitáveis no servidor.
- **2026-11-16 — Identificadores do app provisórios:** `br.com.diariodalancheira.app` (iOS e Android). **Confirmar** antes do primeiro build na loja — não podem ser alterados depois da publicação.
- **2026-11-16 — Sem RevenueCat, Supabase ou Cloudflare ainda.** Nenhum serviço provisionado na Fase 1.
- **2026-11-17 — Cronograma reorganizado:** Biblioteca de receitas antes das assinaturas. Conteúdo exclusivo liberado por acesso de teste concedido por admin (servidor).
- **2026-11-17 — Nomes de tabelas em português** (`receitas`, `receita_ingredientes`…), seguindo o padrão da Fase 2.
- **2026-11-17 — Escrita de receitas só por funções `admin_*`** (transação única, validação e auditoria) em vez de escrita direta nas tabelas.
- **2026-11-17 — Unidades em tabela própria** (FK), para o Planejador somar quantidades com segurança.
- **2026-11-17 — Capas em bucket de leitura pública:** são vitrine do catálogo; conteúdo exclusivo nunca vai para armazenamento público.
- **2026-11-17 — Vídeo com expo-video** (módulo oficial, incluído no Expo Go) e Cloudflare Stream com URLs assinadas.
- **2026-11-17 — Painel administrativo em Vite + React (`admin/`)**, separado do app, mesmo padrão do outro projeto da equipe.
- **2026-11-17 — Validação de migrações com PGlite** (Postgres em memória) antes de publicar, já que não há Docker na máquina de desenvolvimento.
- **2026-12-09 — Logo e cores oficiais:** logo vetorizada a partir do PNG enviado (`assets/brand/logo.svg`, fundo transparente; PNG @1x/@2x/@3x para o app). Paleta da logo: amarelo = botão principal, turquesa = botão secundário, marinho = textos, links e aba ativa, rosa = curtidas e selos. Rosa e turquesa não são usados como cor de texto no branco (pouco contraste).
- **2026-12-09 — Assinatura pela RevenueCat** (`react-native-purchases`), não StoreKit/Play Billing direto: um código para as duas lojas, recibos/carência/reembolsos tratados por ela e loja de testes sem contas Apple/Google. Gratuita até US$ 2.500/mês de receita; depois 1%. O servidor sempre consulta a RevenueCat (chave secreta) e grava `assinaturas` + `direitos_acesso`; o app nunca decide o acesso.
- **2026-12-09 — Compras de teste (sandbox) liberam o acesso**, mas ficam marcadas e fora dos números do painel (a revisão da Apple usa sandbox no app de produção).
- **2026-12-09 — Push no Android pelo Firebase (FCM V1):** projeto Firebase `diario-da-lancheira` (app `br.com.diariodalancheira.app`). O `google-services.json` vai para o Git (só identificadores públicos, como orienta a documentação da Expo) e é ligado em `android.googleServicesFile`. A chave da conta de serviço (secreta) fica só nas credenciais da Expo, nunca no Git nem no Supabase. O projeto Firebase antigo `app-diarioda-lancheira-9hdl7w` (pacote `com.mycompany…`) não é usado pelo código.
- **2026-12-10 — Lancheira colorida só como ícone do app e ícone dos avisos** (pedido do Victor). Recortada da arte original mantendo as cores pastel. Tela de abertura e telas do app mantêm a logo escrita.
- **2026-12-10 — Dicas da receita em tabela própria (`receita_dicas`)**, não numa coluna de `receitas`: as dicas são conteúdo do Clube e `receitas` é legível por todo usuário logado; na tabela própria a RLS usa a mesma regra do congelamento (`private.pode_ver_conteudo`). Um único texto com uma dica por linha, simples de editar no painel.
- **2026-12-09 — `expo-dev-client` + `eas.json`:** a compra exige app de desenvolvimento; o Expo Go continua funcionando para o resto (a tela de assinatura explica).
- **2026-12-09 — Login com Google pelo navegador (Supabase OAuth), não pelo SDK nativo do Google:** usa só módulos já instalados, funciona no Expo Go e no Android sem build novo e precisa de um único cliente OAuth "Web". Contrapartida: a tela do Google mostra o domínio do Supabase. Pode virar login nativo antes da publicação.
- **2026-12-09 — Login com Apple só no iPhone, nativo** (`signInWithIdToken`, sem chave secreta). Os botões sociais aparecem conforme os provedores ligados no Supabase (`/auth/v1/settings`), sem flag no app.
- **2026-12-10 — Receitas embaralhadas com semente:** a tela de Receitas sorteia uma semente; o app busca só os IDs filtrados (consulta leve, até 1000), embaralha no aparelho (`seededShuffle`) e carrega os detalhes da página. Mesma semente = mesma ordem, então "carregar mais" não repete receitas. Sem migração nem mudança no banco; se o catálogo passar de ~1000 receitas, trocar por uma função no servidor.
- **2026-12-10 — Botões em azul-marinho:** a pedido da responsável, os botões principais e secundários do app (`Button` primary/secondary) passam a usar o azul-marinho da logo (`colors.button`, texto branco). O amarelo continua como cor de destaque (estrelas, ícones, marcadores).
- **2026-12-10 — Atalhos de categoria escolhidos no app:** a tela de Receitas mostra só Pães, Bolinhos, Salgados, Doces e Sem glúten (`src/lib/recipe-categories.ts`, comparando o nome sem acento/maiúsculas). As outras categorias não foram apagadas nem desativadas no banco, para não afetar receitas já ligadas a elas. O filtro "Até 30 min" saiu da tela.
