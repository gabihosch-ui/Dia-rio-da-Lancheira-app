# Comunidade e moderação (Fase 6)

## Regras (decididas no banco, não no app)

| Ação | Quem pode |
|---|---|
| Ler o feed, comentários e perfis públicos | Qualquer pessoa logada |
| Publicar, comentar, curtir, enviar foto de publicação | Quem tem acesso ao Clube (equipe ou direito ativo) **e** não está suspenso. Decisão do Victor em 09/12/2026 |
| Denunciar, bloquear, trocar foto de perfil | Qualquer pessoa logada (não suspensa, no caso da foto) |
| Fila de moderação, ocultar/restaurar, pausar pessoa | Papéis `admin` e `moderador` |

- **Bloqueio** vale nos dois sentidos: nenhuma das duas pessoas vê publicações, comentários, fotos ou o perfil da outra, e não conseguem curtir nem comentar. Bloquear desfaz as curtidas entre elas. A pessoa bloqueada não é avisada e não consegue saber.
- **Denúncia**: uma aberta por pessoa e alvo. Com **3 denúncias abertas** de pessoas diferentes, a publicação/comentário fica `em_revisao` (some para os outros, a pessoa autora vê o aviso) até a moderação decidir. Quem denunciou nunca aparece no painel nem para a pessoa denunciada.
- **Moderação**: ocultar (a pessoa autora recebe notificação com o motivo), restaurar, encerrar denúncias como procedentes/improcedentes (improcedente devolve o que estava em revisão), pausar a participação por 1 a 365 dias (`perfis_publicos.suspenso_ate`). Moderador não pausa alguém da equipe; ninguém pausa a si mesmo. Tudo vai para a `auditoria`.
- **Perfil público**: só nome público, foto, data de entrada e publicações. E-mail e nome completo nunca aparecem.

### Limites contra abuso (`private.limite_comunidade`)

| Limite | Valor |
|---|---|
| Publicações por pessoa | 10 por dia |
| Comentários | 20 a cada 10 min, 100 por dia |
| Curtidas | 300 por hora |
| Denúncias | 20 por dia |
| Fotos enviadas | 30 por dia |
| Links por texto | 2 |
| Mesmo texto publicado de novo | recusado por 24 h |
| Tamanho | publicação 1–2000, comentário 1–1000, denúncia 500 caracteres |

Para mudar um limite: nova migração que recria `private.limite_comunidade`.

## Fotos (cenário 8 de SEGURANCA.md)

1. **No aparelho** (`src/lib/photos.ts`): a foto escolhida é reduzida (lado maior 1600 px) e regravada como JPEG a partir dos pixels, o que descarta EXIF/GPS.
2. **No servidor** (Edge Function `comunidade-foto`): confere o login e pergunta ao banco, como a própria pessoa, se ela pode enviar (`pode_enviar_foto`: Clube, suspensão, limite diário). Lê no máximo 5 MB, descobre o tipo **pelo conteúdo** (só JPEG e PNG; HTML, SVG, GIF, executáveis são recusados mesmo com nome de foto), recusa arquivo truncado ou com dimensões acima de 6000 px, e **remove de novo todos os metadados** (`_shared/image-sanitize.ts`: no JPEG, blocos APP1–APP15 e comentários; no PNG, blocos de texto/eXIf; dados escondidos depois do fim da imagem são descartados).
3. O **nome do arquivo é gerado pelo servidor**: `<id da pessoa>/<uuid>.jpg|png`, no bucket **privado** `comunidade` (5 MB, só JPEG/PNG). O app não tem permissão de gravar no bucket.
4. A publicação só aceita caminhos registrados em `envios_foto` **da própria pessoa** e ainda não usados.
5. A leitura é por **URL assinada de 1 hora**, e só funciona se a pessoa pode ver a publicação (mesma regra do feed, incluindo bloqueio e moderação). Foto de perfil: visível para quem não foi bloqueado pela pessoa.
6. Excluir publicação apaga os arquivos; excluir a conta apaga a pasta inteira da pessoa (função `excluir-conta`).

## Notificações e push

- Curtida (uma por pessoa e publicação, sem repetir ao curtir/descurtir), comentário e moderação geram linhas em `notificacoes`. A tela Notificações do app lê, marca como lidas e abre a publicação ao tocar.
- **Push** (aviso no celular): o app registra o token do Expo em `dispositivos_push` quando a pessoa toca em "Ligar avisos" (ou automaticamente, se a permissão já existe). Ao sair da conta, o aparelho é removido.
- O envio é feito pela Edge Function `enviar-push`, chamada por um **Database Webhook** a cada nova notificação. Tokens que a Expo diz não existirem mais são apagados.
- **Limitações**: no Expo Go para Android o push remoto não funciona (desde o SDK 53); é preciso o app de teste instalado (development build). O push também exige o ID do projeto EAS no `app.json`.

## Passo a passo para ligar no Supabase de desenvolvimento

> Só no projeto **dev**, e só com autorização escrita do Victor. A migração 7 **não apaga nem altera dados**: só cria tabelas, funções, policies e o bucket.

No PowerShell, na pasta do projeto:

```powershell
# 1. Conferir o que vai ser aplicado (não muda nada)
npx.cmd supabase db push --remote --dry-run

# 2. Aplicar a migração 7
npx.cmd supabase db push --remote

# 3. Publicar as funções novas e a excluir-conta atualizada
npx.cmd supabase functions deploy comunidade-foto enviar-push excluir-conta
```

Push (pode ficar para depois):

1. Criar um segredo forte e guardá-lo **só** no Supabase: `npx.cmd supabase secrets set PUSH_WEBHOOK_SECRET=<texto-aleatório-longo>`.
2. Supabase › Database › Webhooks › Create: tabela `public.notificacoes`, evento **Insert**, tipo **Supabase Edge Functions**, função `enviar-push`, cabeçalho `x-webhook-secret` com o mesmo valor.
3. Projeto EAS (`extra.eas.projectId`) e Firebase já prontos: `google-services.json` na raiz e chave FCM V1 em expo.dev › Credentials › Android (feito em 09/12/2026). Mudou algo nativo? Gere um novo app de teste.
4. Gerar o app de teste: `npx.cmd eas-cli@latest build --profile development --platform android`.
5. Opcional: se ligar "enhanced push security" na Expo, `npx.cmd supabase secrets set EXPO_ACCESS_TOKEN=<token>`.

## Testes

| Onde | O que | Como rodar |
|---|---|---|
| Local (PGlite, sem internet) | 72 verificações de RLS, isolamento, bloqueio, moderação, limites, storage e exclusão | `npm i --no-save @electric-sql/pglite` e `node supabase/tests/validar-comunidade-pglite.mjs .` |
| Local (Jest) | limpeza de imagem (cenário 8), envio de push, regras do app | `npm test` |
| Painel (Vitest) | textos e validações da fila de moderação | `cd admin; npm test` |
| Supabase dev | `tests/integration/comunidade.test.ts`: contas reais, função de fotos, bloqueio, moderação, exclusão de conta | `npm run test:rls` (depois de aplicar a migração e publicar as funções) |
