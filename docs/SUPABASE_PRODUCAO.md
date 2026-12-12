# Supabase de produção — plano e custos

Plano de 11/12/2026, aprovado pela responsável. Cada etapa marcada com 🔒 só começa com autorização da responsável.

## Andamento

- ✅ **Etapa 1:** projeto `diario-lancheira-prod` (`vujtcnqymfdxrvconigj`) criado em São Paulo, em organização própria no plano Pro, sem ligação com o GitHub.
- ✅ **Etapa 2:** 11 migrações aplicadas. Comparado com o dev em modo somente leitura: 35 tabelas (todas com RLS), 43 regras de acesso, permissões de tabelas e colunas, gatilhos e 91 funções iguais (6 só diferem no fim de linha). Limpeza da LGPD agendada. Nenhuma conta e nenhuma receita.
- Verificador de segurança: nenhum erro; 51 avisos sobre funções `security definer` chamáveis por quem está logado (é o desenho do projeto: cada uma confere o papel por dentro) e 3 tabelas sem policy (só o servidor acessa).
- ✅ **Etapa 4 (funções):** as 7 funções publicadas e ativas. Sem login, 5 recusam com 401; `enviar-push` e `revenuecat-webhook` respondem 503 até os segredos serem cadastrados.
- ✅ **Etapa 4 (vídeos):** os 3 segredos `CLOUDFLARE_*` cadastrados, com token só da produção. Falta testar com um vídeo real.
- ✅ **Etapa 3 (e-mails e senhas):** envio pelo Resend, textos em português (`supabase/templates/`), confirmação obrigatória, senha de 8 com letras e números, bloqueio de senhas vazadas, 100 e-mails por hora. Cadastro, e-mail e página de confirmação testados na produção pela responsável em 12/12/2026. Falta testar a recuperação de senha no celular.
- ✅ **Endereço próprio:** `https://api.diariodalancheira.com.br` contratado (US$ 10 por mês) e ativo em 11/12/2026, com CNAME `api` e TXT `_acme-challenge.api` na HostGator (não apagar). O endereço `vujtcnqymfdxrvconigj.supabase.co` continua funcionando. App e painel de produção devem usar o endereço próprio; antes, incluí-lo no CSP de `admin/public/_headers`.
- 🟡 **Etapa 5 (painel):** primeira conta é a administradora (12/12/2026). Painel de produção publicado em `admin.diariodalancheira.com.br` (12/12/2026; a versão anterior, ligada ao dev, é a implantação `e8a15580` no Cloudflare Pages). Falta cada pessoa da equipe ligar as duas etapas e preencher Configurações. Gerar com as variáveis `VITE_PUBLIC_*` da produção no terminal e `--outDir` fora do projeto, para não misturar com `admin/.env.local` (dev).
- ✅ **Etapa 6 (conteúdo):** 17 receitas e 17 fotos copiadas do dev em 12/12/2026 e comparadas (idênticas). 14 publicadas; 3 em rascunho por terem o vídeo "pendente" (Bolinho de Fubá Simples, de Laranja e de Paçoca Saudável). Todas exclusivas do Clube. **Os vídeos são os mesmos nos dois bancos: não apagar receitas no dev**, porque isso apaga o vídeo na Cloudflare.
- 🟡 **Login com Google:** funcionando na produção em modo de teste (login concluído em 12/12/2026). Projeto `diario-da-lancheira-producao`, separado do de testes, com marca, escopos básicos e cliente OAuth. Só entra quem está na lista de testadores. Faltam, nesta ordem: trocar o e-mail de suporte (hoje um Gmail pessoal) por `atendimento@diariodalancheira.com.br`, criando uma conta Google com esse endereço e tornando-a proprietária do projeto; publicar o app no Google; pedir a verificação da marca. Falta também testar no celular.
- ✅ **Primeiro APK de teste ligado à produção** gerado em 12/12/2026 (perfil `preview` da Expo, só com o endereço e a chave pública da produção; sem chave de compra). Conferido: aponta para a produção e não contém segredos. Falta testar no celular.
- ✅ Segundo APK de teste, com a abertura do bolinho (commit `21e58ba`), gerado e conferido em 12/12/2026. Ainda sem os selos Grátis/Clube e sem a correção do botão "Adicionar ao Planejador" na receita, que entram no próximo. **Tem um erro que deixa a tela branca após o login** em contas que ainda não aceitaram os Termos (corrigido no código, entra no próximo APK).
- ✅ Painel › Configurações: e-mail de suporte, Instagram, Termos e Política preenchidos. 17 receitas publicadas, com os 17 vídeos prontos.
- ✅ **Push (12/12/2026):** Database Webhook `enviar-push` (INSERT em `notificacoes`) criado no painel e protegido com uma senha nova, guardada também em `PUSH_WEBHOOK_SECRET`. Testado: sem senha ou com senha errada, 401; com a senha do gatilho, 200. Falta receber um aviso no celular. No painel atual, o recurso é ligado ao criar o primeiro webhook (não há mais o botão "Enable webhooks").
- ⏳ Pendentes: Apple (etapa 3); RevenueCat (etapa 4).

O CLI da pasta do projeto continua ligado ao **dev**. A produção é operada por uma cópia separada da pasta `supabase/`, com `--workdir`, para não trocar o alvo por engano.

**A avaliar em migração futura:** usuários logados têm a permissão `TRUNCATE` em 6 tabelas (dev e produção): `perfis_privados`, `perfis_publicos`, `usuario_papeis`, `auditoria`, `notificacoes`, `categorias_receita`. A API do Supabase não oferece esse comando, mas o certo é revogar.

## Decisão recomendada

Um projeto novo, `diario-lancheira-prod`, em uma **organização nova no plano Pro**. O `diario-lancheira-dev` continua onde está, no plano gratuito, só para testes.

- Clientes reais nunca se misturam com contas e compras de teste.
- O plano gratuito pausa após 1 semana sem uso e não tem backup automático. O Pro não pausa e guarda backup diário por 7 dias.
- O plano vale para a organização inteira. Com os dois projetos na mesma organização paga, o dev custaria mais US$ 10 por mês.

## Custos

Preços em dólar consultados em 11/12/2026. Valores em reais são aproximados, com dólar a R$ 5,55 (cotação de 30/11/2026), sem IOF e outros impostos. Conferir na contratação.

| Item | Por mês | Em reais | Quando |
|---|---|---|---|
| Supabase Pro (um projeto, servidor Micro) | US$ 25 | R$ 139 | obrigatório |
| Envio de e-mails, plano gratuito do Resend (3.000 por mês, até 100 por dia) | US$ 0 | R$ 0 | obrigatório ter um serviço |
| **Total para começar** | **US$ 25** | **R$ 139** | |
| Resend Pro (50.000 e-mails por mês) | + US$ 20 | + R$ 111 | se passar de 100 e-mails por dia |
| Domínio próprio no Supabase | + US$ 10 | + R$ 56 | opcional: troca o endereço técnico na tela de login do Google |
| **Total com os dois extras** | **US$ 55** | **R$ 305** | |

- O Pro inclui 100 mil pessoas ativas por mês, 8 GB de banco, 100 GB de arquivos e 250 GB de tráfego. O **limite de gasto** (spend cap) vem ligado: manter ligado no começo.
- Recebendo cerca de R$ 21,17 por assinante (R$ 24,90 menos 15% da loja, antes dos impostos), **7 assinantes** pagam o total inicial e **15** pagam o total com os extras.
- Fora desta conta: Apple (US$ 99 por ano), Google Play (US$ 25 uma vez), vídeos no Cloudflare Stream (US$ 5 por 1.000 minutos guardados e US$ 1 por 1.000 minutos assistidos) e RevenueCat.

Fontes: [Supabase](https://supabase.com/pricing) · [e-mails do Supabase](https://supabase.com/docs/guides/auth/auth-smtp) · [Resend](https://resend.com/pricing) · [Cloudflare](https://www.cloudflare.com/plans/) · [dólar](https://istoedinheiro.com.br/dolar-hoje-30-11-2026-ptax-trabuco).

## Passo a passo

Senhas, chaves secretas e cartão são sempre digitados pela responsável, direto em cada site. Nunca por chat nem em arquivo do projeto.

### 1. Criar o projeto 🔒 (responsável, uns 15 minutos)
1. Em supabase.com, criar a organização "Diário da Lancheira" no plano **Pro** e cadastrar o cartão.
2. Ligar a verificação em duas etapas na conta do Supabase.
3. Criar o projeto `diario-lancheira-prod` na região **São Paulo (sa-east-1)**. É o que a Política de Privacidade informa, e a região não muda depois.
4. Gerar a senha do banco e guardá-la num gerenciador de senhas.
5. Passar ao Claude só o código do projeto (não é segredo).

### 2. Banco de dados 🔒 (Claude)
1. Juntar antes à `master` os PRs pendentes: a migração 11 (capa dos vídeos) está no PR 21.
2. Ligar o CLI ao projeto novo e **conferir o alvo** com `migration list --remote` e `db push --remote --dry-run`: devem aparecer as 11 migrações e o código do projeto de produção.
3. Aplicar, conferir o agendamento da limpeza da LGPD (`pg_cron`) e rodar o verificador de segurança do painel do Supabase.
4. Voltar o CLI para o dev.

Não usar `supabase config push`: o `config.toml` tem endereços locais e a confirmação de e-mail desligada.

### 3. Login e e-mails 🔒 (os dois)
1. Criar a conta no serviço de e-mail, validar `diariodalancheira.com.br` no DNS (HostGator) e ligar o SMTP no Supabase, com rastreamento de links desligado. Sem isso, o Supabase só envia 2 e-mails por hora, e apenas para a equipe: ninguém conseguiria confirmar a conta nem recuperar a senha.
2. Depois do SMTP, subir o limite de e-mails por hora.
3. Authentication: **Confirm email ligado**, senha mínima de 8 com letras e números, proteção contra senhas vazadas ligada.
4. Redirect URLs: só `diariodalancheira://**`. Não incluir `exp://**`, que é de desenvolvimento.
5. Site URL: `https://app2.diariodalancheira.com.br/email-confirmado` (página `site-legal/email-confirmado.html`: lê o resultado, apaga os códigos do endereço e não guarda nada).
6. E-mails em português, com a marca.
7. Google: usar um projeto do Google Cloud **só da produção**, com um cliente OAuth cujo único retorno é `https://api.diariodalancheira.com.br/auth/v1/callback` (sem endereços `supabase.co`, que não podem ser comprovados como nossos na verificação da marca); ligar o provedor; **publicar** a tela de permissão e pedir a verificação. Página inicial: `https://app2.diariodalancheira.com.br` (publicada em 11/12/2026, gerada por `scripts/gerar-textos-legais.mjs`).
   - Política: citar a foto de perfil enviada pelo Google (recebida, não usada) e o Resend como fornecedor. Incluir na revisão jurídica.
8. Apple: ligar o provedor quando existir a conta Apple Developer.
9. Incluir o serviço de e-mail na lista de fornecedores da Política de Privacidade (avisar o advogado).

### 4. Funções e segredos 🔒 (os dois)
Claude publica as 7 funções. A responsável cadastra os segredos em Edge Functions › Secrets:

| Segredo | Valor |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_CUSTOMER_CODE` | da mesma conta de vídeos; criar um token só para a produção |
| `PUSH_WEBHOOK_SECRET` | texto aleatório **novo**, diferente do dev |
| `REVENUECAT_SECRET_API_KEY` | chave secreta da RevenueCat |
| `REVENUECAT_WEBHOOK_AUTH` | texto aleatório **novo**, diferente do dev |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_ID` | quando existir a conta Apple |

Depois:
- Database Webhook: INSERT em `public.notificacoes` → `enviar-push`, com o cabeçalho `x-webhook-secret`.
- RevenueCat: webhook novo para a produção. Ele precisa receber também as compras de teste (sandbox), porque a Apple compra assim durante a revisão.

### 5. Painel e equipe 🔒 (os dois)
1. A responsável cria a própria conta, e o primeiro admin é definido uma única vez (`docs/SEGURANCA.md`).
2. Claude gera o painel com a URL e a chave pública da produção e publica em `admin.diariodalancheira.com.br`. O painel publicado hoje deve sair do banco de testes nesse momento.
3. Cada pessoa da equipe cadastra o autenticador; depois, ligar a exigência de duas etapas.
4. Preencher Configurações: e-mail de suporte (`atendimento@diariodalancheira.com.br`, se confirmado), Instagram, Termos, Política e capa dos vídeos.

### 6. Conteúdo 🔒 (os dois)
1. Claude copia do dev **só o conteúdo da equipe**: receitas, categorias, dicas, fotos de capa e códigos dos vídeos. Nenhuma conta, publicação, favorito ou compra de teste é copiada.
2. A responsável revisa e publica as receitas.

### 7. App e testes 🔒 (os dois)
1. Cadastrar na Expo, ambiente `production`, a URL, a chave pública e as chaves públicas da RevenueCat das lojas. **Nunca** a chave `test_...`.
2. Gerar a versão de teste e conferir: cadastro com confirmação de e-mail, recuperar senha, Google, vídeo, foto na comunidade, aviso no celular, compra de teste, baixar dados e excluir conta.
3. Conferir que uma conta não enxerga dados de outra e que, sem assinatura, as receitas do Clube continuam fechadas.

## Se algo der errado

Até o app ser publicado não há clientes na produção: dá para refazer o projeto sem afetar ninguém. Depois da publicação, toda mudança no banco passa antes pelo dev, e o backup diário permite voltar até 7 dias.
