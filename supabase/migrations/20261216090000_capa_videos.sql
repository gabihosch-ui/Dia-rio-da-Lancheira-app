-- Migração 11 — Capa única dos vídeos
--
-- Não destrutiva: só ACRESCENTA uma linha em configuracoes_app. Nada é
-- apagado, renomeado ou alterado.
--
-- Contexto: antes de dar play, o vídeo da receita mostra uma capa. Até aqui
-- a capa era a foto da receita. Agora a equipe pode enviar, no painel
-- (Configurações do app), UMA foto que vira a capa de TODOS os vídeos. Se a
-- configuração estiver vazia, o app volta a usar a foto da receita.
--
-- O valor é o endereço público (https) da foto, guardada no bucket público
-- "receitas" em capas/videos/. O envio usa as policies de storage que já
-- existem para as capas (só a equipe de receitas); a gravação do endereço usa
-- admin_salvar_configuracao (só admin, com auditoria e validação de https).
-- Depende da migração 4 (configuracoes_app).

insert into public.configuracoes_app (chave, grupo, rotulo, ajuda, tipo, valor, publica, ordem) values
  ('videos.capa_url', 'Vídeos', 'Capa dos vídeos',
   'Foto mostrada antes do play em todos os vídeos. Vazio: cada vídeo usa a foto da receita.',
   'url', '""', true, 33)
on conflict (chave) do nothing;
