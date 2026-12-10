# Login com Google e Apple

Situação em 09/12/2026: **código pronto** no app. Os botões aparecem sozinhos quando o provedor é ligado no Supabase (o app consulta `/auth/v1/settings`, que é público). Nada de segredo vai para o app nem para o Git.

| Provedor | Como funciona no app | Onde aparece | Falta |
|---|---|---|---|
| Google | Abre o navegador seguro do sistema (`expo-web-browser`) na tela do Google; o Supabase valida e devolve a sessão para `diariodalancheira://auth-retorno` | Android e iPhone (também no Expo Go) | Criar o cliente OAuth no Google Cloud e ligar o Google no Supabase (passos abaixo) |
| Apple | Tela nativa do iPhone (`expo-apple-authentication`); o token de identidade é validado pelo Supabase (`signInWithIdToken`) | Só iPhone, com app de desenvolvimento/loja (não no Expo Go) | Conta Apple Developer (US$ 99/ano) e build de iOS |

## Regras implementadas

- **Mesma conta por e-mail:** se a pessoa já tem conta com o mesmo e-mail (confirmado), o Supabase junta o Google/Apple a essa conta.
- **Cadastro novo pelo Google/Apple:** o banco cria o perfil com nome público provisório ("Membro xxxx"). O app então preenche o nome completo e usa o primeiro nome como nome público, **só se estiverem vazios/provisórios** (nunca sobrescreve o que a pessoa escolheu). A Apple só envia o nome no primeiro login.
- **Termos e idade:** abaixo dos botões aparece "Ao continuar com Google ou Apple, você confirma que tem 18 anos ou mais e aceita os Termos de uso e a Política de privacidade". O aceite é gravado em `perfis_privados.aceitou_termos_em` se ainda não existir.
- **Excluir conta sem senha:** quem entrou só com Google/Apple confirma a identidade entrando de novo no provedor (o servidor exige login recente). O app confere que voltou **a mesma conta** antes de trocar a sessão; se for outra, recusa.
- Nenhuma mudança no banco, nas migrações ou nas Edge Functions.

## Passo a passo — Google (Victor, uns 15 minutos)

1. Entre em <https://console.cloud.google.com> com a conta Google da empresa e crie um projeto chamado **Diário da Lancheira**.
2. No menu, abra **Google Auth Platform** (ou "APIs e serviços › Tela de permissão OAuth"):
   - **Branding/Marca:** nome do app "Diário da Lancheira", e-mail de suporte, logo (opcional).
   - **Público/Audience:** "Externo". Depois clique em **Publicar app** (com os dados básicos — nome, e-mail e foto — o Google não exige verificação).
3. Em **Clientes/Clients › Criar cliente**:
   - Tipo: **Aplicativo da Web**. Nome: "Supabase".
   - **URIs de redirecionamento autorizados:** `https://cffgnnbbyhfufnrkcybs.supabase.co/auth/v1/callback`
   - Clique em Criar e **copie o ID do cliente e a chave secreta** (não mande a chave secreta por chat nem coloque em arquivo do projeto).
4. No Supabase (projeto `diario-lancheira-dev`): **Authentication › Sign In / Providers › Google** → ligar, colar o **Client ID** e o **Client Secret** → Salvar.
5. Conferir em **Authentication › URL Configuration › Redirect URLs** que já existem `diariodalancheira://**` e `exp://**` (cadastrados na Fase 2).
6. Abrir o app: o botão **Continuar com Google** aparece na tela de entrada.

Situação em 10/12/2026: cliente "Supabase" (Aplicativo da Web) criado no projeto Google Cloud/Firebase `diario-da-lancheira`, com o redirecionamento acima, e Google ligado no Supabase dev. **Login com Google testado e funcionando no Android (app de desenvolvimento) em 10/12/2026.** A tela de permissão ficou em **"Testando"**: o Google só libera "Publicar app" depois que o Branding tiver a **URL da página inicial** e a **URL da Política de privacidade**. Enquanto isso, só os e-mails cadastrados em **Público-alvo › Usuários de teste** (até 100) conseguem entrar com o Google. **Antes de publicar o app nas lojas:** preencher essas duas URLs e publicar a tela de permissão (ver `docs/PUBLICACAO_LOJAS.md`).

Observação: na tela do Google aparece "continuar para cffgnnbbyhfufnrkcybs.supabase.co". Para mostrar um endereço próprio será preciso domínio personalizado no Supabase (plano pago) ou o login nativo do Google (mais configuração: cliente Android com SHA-1 e cliente iOS). Fica para antes da publicação.

## Passo a passo — Apple (quando houver a conta Apple Developer)

1. Contratar a **Apple Developer Program** (organização) — US$ 99/ano.
2. Em Certificates, Identifiers & Profiles › Identifiers, no App ID `br.com.diariodalancheira.app`, ligar **Sign In with Apple** (o EAS costuma fazer isso sozinho no primeiro build, porque o `app.json` tem `usesAppleSignIn: true`).
3. No Supabase: **Authentication › Sign In / Providers › Apple** → ligar e colocar em **Client IDs** o valor `br.com.diariodalancheira.app`. Para o login nativo do iPhone não é preciso chave secreta.
4. Gerar o app de iOS: `npx.cmd eas-cli@latest build --profile development --platform ios`.
5. O botão oficial **Continuar com a Apple** aparece só no iPhone.

Login com Apple no Android (pelo navegador) não foi feito: exige Services ID e chave secreta renovada a cada 6 meses. A Apple só exige o botão no iPhone.

## Precisa de app novo?

- **Android:** não. A mudança é só de código JavaScript (`expo-web-browser` e o esquema `diariodalancheira` já estão no app de desenvolvimento).
- **iPhone:** sim, um build de iOS (por causa do módulo nativo da Apple), que depende da conta Apple Developer.

## Arquivos

- `src/lib/social-auth.ts` (+ testes): regras puras (provedores ligados, leitura do retorno, nomes).
- `src/services/social-login.ts`: fluxos do Google e da Apple e a nova confirmação de identidade.
- `src/services/account.ts`: `completeProfileAfterSocialLogin` e `invokeAccountDeletion`.
- `src/components/auth/social-sign-in.tsx`: botões na tela de entrada.
- `src/app/auth-retorno.tsx`: endereço de retorno do Google (no Android só volta para a tela anterior).
- `src/app/perfil/excluir-conta.tsx`: confirmação pelo Google/Apple para quem não tem senha.

## Testes manuais pendentes

1. Google, conta nova: entra, perfil com nome e nome público, termos registrados.
2. Google com o mesmo e-mail de uma conta já existente: cai na mesma conta (mesmos favoritos/Planejador).
3. Cancelar no meio: volta sem mensagem de erro.
4. Excluir conta criada pelo Google: pede o Google de novo; com outra conta Google, recusa.
5. Apple no iPhone (quando houver build): os mesmos 4 cenários.
