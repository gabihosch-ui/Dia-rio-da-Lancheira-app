-- Fotos (capas) e títulos em MAIÚSCULAS das 10 receitas do Curso de Pães Caseiros (Supabase de DESENVOLVIMENTO).
-- JÁ APLICADO no dev em 10/12/2026, depois de enviar as fotos (tiradas do e-book) com `supabase storage cp`.
-- Rodar SÓ DEPOIS de enviar as fotos para o bucket receitas em capas/<id da receita>/<slug>.jpg.
-- Só altera estas 10 receitas (por slug); não mexe em nenhuma outra. Tudo numa transação.
begin;
update public.receitas r set
  titulo = v.titulo,
  capa_path = 'capas/' || r.id::text || '/' || r.slug || '.jpg'
from (values
  ('pao-australiano', 'PÃO AUSTRALIANO'),
  ('pao-de-cenoura', 'PÃO DE CENOURA'),
  ('pao-de-hamburguer', 'PÃO DE HAMBÚRGUER'),
  ('pao-brioche', 'PÃO BRIOCHE'),
  ('pao-de-fuba', 'PÃO DE FUBÁ'),
  ('bisnaguinha', 'BISNAGUINHA'),
  ('pao-de-leite', 'PÃO DE LEITE'),
  ('pao-de-forma', 'PÃO DE FORMA'),
  ('pao-de-batata', 'PÃO DE BATATA'),
  ('pao-de-agua', 'PÃO DE ÁGUA')
) as v(slug, titulo)
where r.slug = v.slug;
insert into public.auditoria (ator_id, acao, entidade, entidade_id, detalhes)
select (select usuario_id from public.usuario_papeis where papel = 'admin' limit 1),
  'receita_salva', 'receitas', r.id::text, '{"origem": "capas e títulos do curso de pães"}'::jsonb
from public.receitas r
where r.slug in ('pao-australiano','pao-de-cenoura','pao-de-hamburguer','pao-brioche','pao-de-fuba','bisnaguinha','pao-de-leite','pao-de-forma','pao-de-batata','pao-de-agua');
commit;
select r.slug, r.titulo, r.capa_path, r.status,
  exists (select 1 from storage.objects o where o.bucket_id = 'receitas' and o.name = r.capa_path) as foto_no_bucket
from public.receitas r
where r.slug in ('pao-australiano','pao-de-cenoura','pao-de-hamburguer','pao-brioche','pao-de-fuba','bisnaguinha','pao-de-leite','pao-de-forma','pao-de-batata','pao-de-agua')
order by r.slug;
