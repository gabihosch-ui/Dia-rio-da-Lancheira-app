# Vídeos das receitas — Cloudflare Stream

## Decisão

Os vídeos ficam no **Cloudflare Stream**, na **mesma conta Cloudflare** já usada pela área de membros (Lovable), com um **token de API exclusivo deste app** (decisão de 08/12/2026). Assim o plano do Stream é aproveitado e o acesso do app pode ser revogado sem afetar o outro produto.

Como a conta é compartilhada, todo vídeo enviado pelo painel recebe o nome `diario-app:receita:<id da receita>`. O app **só apaga** vídeos com esse prefixo; vídeos de outro produto vinculados por ID nunca são apagados por aqui.

## Fluxo

```
Painel (admin/) ──► Edge Function video-admin ──► Cloudflare: cria envio TUS (já com "Require signed URLs")
      │                 (confere papel no banco)
      └── arquivo vai DIRETO do navegador para a Cloudflare (tus-js-client, retoma se a conexão cair)
Painel ──► video-admin "vincular" ──► grava receita_videos (situação + duração) + auditoria
Painel ──► video-admin "atualizar_status" (automático a cada 15 s enquanto processa)
App ──► Edge Function video-token ──► link assinado de 1 h ──► expo-video (HLS)
```

Ações da função `video-admin` (sempre com `receita_id`; só admin/editor, conferido chamando `admin_obter_receita` com a identidade da pessoa):

| Ação | O que faz |
|---|---|
| `iniciar_envio` | gera o endereço TUS (limite 30 GB, vídeo de até 1 h) |
| `vincular` | confere o vídeo na Cloudflare (precisa exigir link assinado), liga à receita, apaga o vídeo anterior se for deste app |
| `atualizar_status` | consulta a Cloudflare e grava `pendente`/`pronto`/`erro` e a duração |
| `remover` | desliga o vídeo e apaga o arquivo (se for deste app) |
| `descartar_envio` | apaga um envio que falhou antes de ser vinculado |

Excluir uma receita no painel também apaga o arquivo do vídeo na Cloudflare.

## Configuração (uma vez por ambiente)

Nunca coloque esses valores no código, em `.env` versionado ou no chat.

1. **Cloudflare → My Profile → API Tokens → Create Token → Custom token**: permissão `Account` · `Stream` · `Edit`, restrito à conta. Nome sugerido: `diario-app-stream-dev`.
2. Anote o **Account ID** (barra lateral da conta) e o **código do cliente** do Stream (o `xxxx` em `customer-xxxx.cloudflarestream.com`, visível em Stream → qualquer vídeo → Embed/URL).
3. **Supabase → Edge Functions → Secrets** (Project Settings), cadastre:
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_STREAM_API_TOKEN`
   - `CLOUDFLARE_STREAM_CUSTOMER_CODE`
4. Publique as funções: `npx supabase functions deploy video-token video-admin --project-ref <ref>` (o `config.toml` já define `verify_jwt = false`; o login é conferido dentro de cada função).

Sem os segredos, as duas funções respondem `503 video_provider_not_configured` e o painel/app mostram "em configuração" — nunca um link público.

## Pendências conhecidas

- O endpoint `/token` da Cloudflare é ideal para volume baixo. Com muitos acessos por dia, trocar por **chave de assinatura** (signing key) e assinar o token dentro da `video-token`, sem chamar a API a cada play.
- Webhook da Cloudflare para atualizar a situação sem o painel aberto (hoje a situação é consultada pelo painel).
- Capa (thumbnail) do vídeo no app. ✅ 11/12/2026: capa única para todos os vídeos em Configurações do painel; sem ela, a foto da receita. ✅ 11/12/2026: capa única para todos os vídeos em Configurações do painel; sem ela, a foto da receita.
