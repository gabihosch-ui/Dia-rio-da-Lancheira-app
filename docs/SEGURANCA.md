# Segurança

## Isolamento do sistema existente (regra permanente)

A área de membros atual (Lovable + Supabase de produção, com clientes reais) **não** é tocada por este projeto:

- Sem acesso ao código, ao banco, a migrações, policies, funções, webhooks ou pagamentos existentes.
- Sem credenciais de produção neste repositório.
- Os nomes `planner_*` do sistema atual servem apenas como referência conceitual.
- Qualquer integração/migração futura exige planejamento próprio e aprovação expressa.

Na Fase 1 o app não faz nenhuma chamada de rede de dados.

## Princípios

1. **Servidor decide.** Assinatura, papéis e posse de dados são verificados no backend/RLS. A interface apenas reflete.
   - No protótipo existe `demoHasClubAccess` (em `src/state/demo-store.tsx`): é **somente visual** e será removido. Nunca usar uma flag local como `isPremium` para liberar conteúdo.
2. **Negado por padrão.** RLS habilitada em toda tabela com dados de usuário; policies explícitas por operação.
3. **Identidade vem do token.** Nunca confiar em `user_id` enviado pelo cliente; usar `auth.uid()`.
4. **Sem segredos no app.** Apenas URL e chave anon do Supabase. Nada de `service_role`.
5. **Conteúdo exclusivo não é público.** Vídeos com tokens temporários (Cloudflare Stream signed URLs); imagens exclusivas em bucket privado com URLs assinadas; o servidor omite ingredientes/preparo sem direito válido.
6. **Funções privilegiadas** (`security definer`) mínimas, com `search_path` fixo, validação de entrada e registro em auditoria.
7. **Admin com MFA** e papéis granulares; painel separado do app.
8. **Uploads (Fase 6):** tipos e tamanhos limitados, remoção de EXIF/GPS, nomes gerados pelo servidor, moderação, limites de envio.
9. **Logs sem dados sensíveis** (sem e-mail, tokens ou conteúdo privado).
10. **Sessão:** tokens em `expo-secure-store`; revogação de sessões; recuperação de acesso por e-mail.

## Testes obrigatórios (automatizados, a partir da Fase 2)

1. Usuário A tentando acessar dados privados do usuário B.
2. Usuário sem assinatura abrindo receita exclusiva.
3. Assinatura expirada tentando reproduzir vídeo.
4. Manipulação de permissões pelo app.
5. Função administrativa chamada por usuário comum.
6. Manipulação de IDs de receitas/planejamentos.
7. Notificação de pagamento duplicada (idempotência).
8. Upload de arquivo inválido. (Fase 6: `image-sanitize.test.ts` e `comunidade.test.ts`)
9. Revogação após reembolso.
10. Exclusão de conta e dados associados.

Nenhum mecanismo é considerado aprovado só por "funcionar visualmente".

## Primeiro administrador

Nenhum usuário consegue se tornar admin pelo app: só um admin pode conceder papéis (e toda concessão vai para `auditoria`). O primeiro admin é definido uma única vez pela responsável, no SQL Editor do projeto, depois de criar a própria conta:

```sql
insert into public.usuario_papeis (usuario_id, papel)
select id, 'admin' from auth.users where email = 'EMAIL-DA-RESPONSAVEL';
```

## Variáveis de ambiente do app

Somente `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` (ver `.env.example`). O arquivo `.env` não vai para o Git. A chave `service_role` nunca entra no app nem no repositório.

## Configuração do Auth por ambiente

| Opção | Desenvolvimento | Produção (obrigatório) |
|---|---|---|
| Confirm email | desligado (para testes automatizados) | **ligado** |
| Senha mínima | 8, letras e números | 8, letras e números |
| Novos cadastros | ligados | ligados |

As contas de teste (`.env.test`) existem apenas no projeto de desenvolvimento.

## Biblioteca de receitas (Fase 3)

- **Acesso ao conteúdo exclusivo** é decidido no banco por `private.tem_acesso_clube()` (equipe ou direito ativo em `direitos_acesso`). O app só consulta `meu_acesso_clube()` para a interface; esconder um botão não é proteção.
- **Acesso de teste:** concedido apenas por admin (painel › Acessos de teste ou função `admin_conceder_acesso_teste`), com prazo de 1 a 90 dias, motivo e auditoria. Não é assinatura, não gera cobrança, não é comprovante de pagamento. O app não tem nenhum caminho para conceder direitos.
- **Rascunhos e despublicadas** não são entregues a ninguém fora da equipe.
- **Escrita de receitas** só por funções `admin_*` (security definer com verificação de papel, validação e auditoria). Escrita direta nas tabelas está revogada.
- **Vídeos:** o `provider_video_id` não é legível pelo app (privilégio por coluna). A Edge Function `video-token` valida o login, consulta o vídeo **como a própria pessoa** (RLS decide), limita a 30 pedidos/10 min por pessoa e pede ao Cloudflare um token assinado de 1 hora. Credenciais do Cloudflare ficam só como segredos da função. Sem credenciais, responde 503 — nunca devolve link público.
- **Fotos:** só a equipe envia; o painel reduz e recodifica a imagem (remove EXIF/GPS); o bucket limita tipo e tamanho.
- **Painel administrativo:** usa só a chave pública; cada ação é verificada no banco.
- **Verificação em duas etapas da equipe (migração 10):** cada pessoa cadastra um autenticador (TOTP) em painel › Minha segurança. Com a chave `seguranca.mfa_equipe` ligada (painel › Configurações › Segurança), `private.tem_papel` só reconhece papéis em sessão `aal2`: sem o código, admin/editor/moderador viram usuários comuns no banco. Só uma sessão `aal2` liga a exigência. Emergência (autenticador perdido): desligar no SQL Editor com `update public.configuracoes_app set valor = 'false' where chave = 'seguranca.mfa_equipe';`.

### Testes de integração (executados contra o projeto dev)
`tests/integration/receitas.test.ts` cobre: listagem de publicadas; bloqueio de conteúdo exclusivo; acesso por permissão de teste e revogação; bloqueio de rascunhos; favoritar, remover e isolamento; bloqueio de edição por usuário comum (funções, tabelas e storage); cadastro/edição/publicação pelo admin; validação de entradas; token de vídeo negado sem direito; vídeo indisponível.
Exige a conta `TEST_ADMIN_EMAIL` (em `.env.test`) com papel admin concedido manualmente.

## Comunidade (Fase 6)

Regras completas em `docs/COMUNIDADE.md`.

- **Participação** decidida no banco por `private.pode_participar()` (Clube e sem suspensão). Esconder o botão no app não é proteção.
- **Escrita só por funções** (`criar_publicacao`, `comentar`, `curtir`, `denunciar`, `bloquear`, `definir_avatar`, `mod_*`), com validação de texto, limites contra abuso e identidade sempre por `auth.uid()`. Insert/update/delete diretos estão revogados; `avatar_path` deixou de ser editável direto.
- **Visibilidade** pela RLS: conteúdo `em_revisao`/`oculta` só para a pessoa autora e a moderação; bloqueio nos dois sentidos vale para feed, comentários, fotos (storage) e perfil.
- **Moderação**: só `admin`/`moderador`; toda decisão na `auditoria`; o painel nunca mostra quem denunciou. Colunas internas (`moderado_por`, detalhes de denúncias) não são legíveis pelo app.
- **Uploads (cenário 8)**: bucket privado; só a Edge Function grava; tipo pelo conteúdo, 5 MB, remoção de EXIF/GPS no aparelho e no servidor, nome gerado no servidor, URLs assinadas de 1 hora.
- **Push**: o token do aparelho é da própria pessoa; a função `enviar-push` só aceita chamadas com o segredo do webhook (`PUSH_WEBHOOK_SECRET`) e não registra conteúdo nos logs.
- Testes: `supabase/tests/validar-comunidade-pglite.mjs` (local) e `tests/integration/comunidade.test.ts` (dev) cobrem os cenários 1, 4, 5, 6, 8 e 10 na comunidade.


## LGPD (Fase 7.1)

Detalhes em `docs/LGPD.md`. Aceite dos termos com versão (`aceitar_termos`), exportação dos dados (`exportar_meus_dados`), prazos de guarda com limpeza diária (`private.limpar_registros_antigos` + `pg_cron`), exclusão que alcança RevenueCat e Apple. Validação local: `supabase/tests/validar-lgpd-pglite.mjs` (25 verificações).
