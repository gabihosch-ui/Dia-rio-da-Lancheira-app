/**
 * Fase 4 — Planejador: testes contra o Supabase de DESENVOLVIMENTO
 * (precisa da migração 5 aplicada). Cenários 1 e 6 de docs/SEGURANCA.md:
 * pessoa A tentando ler, alterar, ativar, copiar ou apagar planejamentos de B
 * pelo id. Também conferem regras do servidor e o resumo agregado do painel.
 * Tudo que é criado aqui é apagado no final.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { testEnv } from './env';

jest.setTimeout(60000);

function newClient(): SupabaseClient {
  return createClient(testEnv.url, testEnv.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function login(user: { email: string; password: string }, publicName: string) {
  const sb = newClient();
  const first = await sb.auth.signInWithPassword(user);
  if (!first.error) return { sb, id: first.data.user.id };
  if (first.error.code !== 'invalid_credentials') throw first.error;
  const created = await sb.auth.signUp({ ...user, options: { data: { nome: publicName, nome_publico: publicName } } });
  if (created.error || !created.data.session)
    throw created.error ?? new Error('Confirmação de e-mail ligada no projeto dev.');
  return { sb, id: created.data.user!.id };
}

type Who = Awaited<ReturnType<typeof login>>;
let A: Who;
let B: Who;
let ADMIN: Who;
const suffix = Date.now().toString(36);
const recipes: string[] = [];
const grants: string[] = [];
const plans: { who: () => Who; id: string }[] = [];
const anon = newClient();

async function publishRecipe(n: number) {
  const { data, error } = await ADMIN.sb.rpc('admin_salvar_receita', {
    p: {
      titulo: `Planejador teste ${n}`,
      slug: `planejador-teste-${n}-${suffix}`,
      descricao: 'Receita criada pelos testes automáticos do Planejador.',
      tempo_preparo_min: 10,
      tempo_cozimento_min: 0,
      rendimento: '4 porções',
      pode_congelar: false,
      exclusiva: true,
      destaque: false,
      categorias: [],
      ingredientes: [{ nome: 'ovos', quantidade: 2, unidade_id: 'unidade' }],
      passos: ['Misture.'],
      congelamento: null,
      video: null,
    },
  });
  if (error) throw new Error(`admin_salvar_receita: ${error.message}`);
  const st = await ADMIN.sb.rpc('admin_definir_status_receita', { p_id: data, p_status: 'publicada' });
  if (st.error) throw new Error(`publicar: ${st.error.message}`);
  recipes.push(data as string);
  return data as string;
}

function plan(extra: Record<string, unknown> = {}) {
  const [r1, r2] = recipes;
  const days = Object.fromEntries(
    ['seg', 'ter', 'qua', 'qui', 'sex'].map((d, i) => [d, { receitas: [i % 2 ? r2 : r1], itens: [], personalizados: [] }]),
  );
  return {
    titulo: 'Semana de teste',
    semana_inicio: '2026-12-14',
    etapa_atual: 3,
    receitas: [
      { receita_id: r1, preparo: 'preparar' },
      { receita_id: r2, preparo: 'pronta' },
    ],
    dias: days,
    despensa: ['n:ovos'],
    ...extra,
  };
}

async function save(who: Who, p: Record<string, unknown>) {
  return who.sb.rpc('salvar_planejamento', { p });
}

beforeAll(async () => {
  A = await login(testEnv.userA, 'Teste A');
  B = await login(testEnv.userB, 'Teste B');
  ADMIN = await login(testEnv.admin, 'Teste Admin');
  for (const who of [testEnv.userA, testEnv.userB]) {
    const g = await ADMIN.sb.rpc('admin_conceder_acesso_teste', { p_email: who.email, p_dias: 1, p_motivo: 'teste planejador' });
    if (g.error) throw new Error(`acesso de teste: ${g.error.message}`);
    grants.push(g.data as string);
  }
  await publishRecipe(1);
  await publishRecipe(2);
});

afterAll(async () => {
  for (const p of plans) await p.who()?.sb.from('planejamentos').delete().eq('id', p.id);
  for (const g of grants) await ADMIN?.sb.rpc('admin_revogar_acesso', { p_id: g });
  for (const id of recipes) await ADMIN?.sb.rpc('admin_excluir_receita', { p_id: id });
  await Promise.all([A?.sb.auth.signOut(), B?.sb.auth.signOut(), ADMIN?.sb.auth.signOut()]);
});

let planA = '';
let planB = '';

describe('1. cada pessoa só vê os próprios planejamentos', () => {
  it('A e B criam rascunhos', async () => {
    const a = await save(A, plan());
    expect(a.error).toBeNull();
    planA = a.data as string;
    plans.push({ who: () => A, id: planA });
    const b = await save(B, plan({ titulo: 'Semana de B' }));
    expect(b.error).toBeNull();
    planB = b.data as string;
    plans.push({ who: () => B, id: planB });
  });

  it('A lê o próprio com receitas, dias e despensa', async () => {
    const { data, error } = await A.sb
      .from('planejamentos')
      .select(
        'id, planejamento_receitas!planejamento_receitas_planejamento_id_fkey(receita_id), planejamento_dia_itens!planejamento_dia_itens_planejamento_id_fkey(dia), planejamento_despensa(ingrediente_chave)',
      )
      .eq('id', planA)
      .single();
    expect(error).toBeNull();
    expect(data!.planejamento_receitas).toHaveLength(2);
    expect(data!.planejamento_dia_itens).toHaveLength(5);
    expect(data!.planejamento_despensa).toEqual([{ ingrediente_chave: 'n:ovos' }]);
  });

  it.each(['planejamentos', 'planejamento_receitas', 'planejamento_dia_itens', 'planejamento_despensa'])(
    'B não lê %s de A',
    async (table) => {
      const col = table === 'planejamentos' ? 'id' : 'planejamento_id';
      const { data } = await B.sb.from(table).select('*').eq(col, planA);
      expect(data ?? []).toEqual([]);
    },
  );

  it('a equipe (admin) também não lê planejamentos de outras pessoas', async () => {
    const { data } = await ADMIN.sb.from('planejamentos').select('id').in('id', [planA, planB]);
    expect(data ?? []).toEqual([]);
  });

  it('sem login, nada', async () => {
    const { data } = await anon.from('planejamentos').select('id');
    expect(data ?? []).toEqual([]);
    const rpc = await anon.rpc('salvar_planejamento', { p: plan() });
    expect(rpc.error).not.toBeNull();
  });
});

describe('6. manipulação de ids', () => {
  it('B não altera o planejamento de A', async () => {
    const r = await save(B, plan({ id: planA, titulo: 'invadido' }));
    expect(r.error?.message).toMatch(/planejamento_nao_encontrado/);
    const { data } = await A.sb.from('planejamentos').select('titulo').eq('id', planA).single();
    expect(data!.titulo).toBe('Semana de teste');
  });

  it('B não ativa, não arquiva e não copia o de A', async () => {
    for (const s of ['ativo', 'arquivado']) {
      const r = await B.sb.rpc('definir_status_planejamento', { p_id: planA, p_status: s });
      expect(r.error?.message).toMatch(/planejamento_nao_encontrado/);
    }
    const d = await B.sb.rpc('duplicar_planejamento', { p_id: planA, p_titulo: 'x', p_semana_inicio: '2026-12-21' });
    expect(d.error?.message).toMatch(/planejamento_nao_encontrado/);
  });

  it('B não apaga o de A', async () => {
    await B.sb.from('planejamentos').delete().eq('id', planA);
    const { data } = await A.sb.from('planejamentos').select('id').eq('id', planA);
    expect(data).toHaveLength(1);
  });

  it('escrita direta nas tabelas é bloqueada', async () => {
    const ins = await A.sb.from('planejamentos').insert({ titulo: 'x', semana_inicio: '2026-12-14' });
    expect(ins.error).not.toBeNull();
    const upd = await A.sb.from('planejamentos').update({ status: 'ativo' }).eq('id', planA).select();
    expect(upd.error ?? upd.data?.length === 0).toBeTruthy();
    const child = await A.sb.from('planejamento_despensa').insert({ planejamento_id: planA, ingrediente_chave: 'x' });
    expect(child.error).not.toBeNull();
  });
});

describe('regras do servidor', () => {
  it('recusa receita repetida e dia com receita fora da semana', async () => {
    const dup = await save(A, plan({ receitas: [{ receita_id: recipes[0] }, { receita_id: recipes[0] }], dias: {} }));
    expect(dup.error?.message).toMatch(/repetida/);
    const out = await save(A, plan({ receitas: [{ receita_id: recipes[0] }], dias: { seg: { receitas: [recipes[1]] } } }));
    expect(out.error?.message).toMatch(/fora da semana/);
  });

  it('ativa semana completa, arquiva e deixa somente leitura', async () => {
    const ok = await A.sb.rpc('definir_status_planejamento', { p_id: planA, p_status: 'ativo' });
    expect(ok.error).toBeNull();
    const arq = await A.sb.rpc('definir_status_planejamento', { p_id: planA, p_status: 'arquivado' });
    expect(arq.error).toBeNull();
    const edit = await save(A, plan({ id: planA }));
    expect(edit.error?.message).toMatch(/somente leitura/);
  });

  it('reaproveitar semana cria um rascunho novo da própria pessoa', async () => {
    const d = await A.sb.rpc('duplicar_planejamento', { p_id: planA, p_titulo: 'Cópia', p_semana_inicio: '2026-12-21' });
    expect(d.error).toBeNull();
    plans.push({ who: () => A, id: d.data as string });
    const { data } = await A.sb.from('planejamentos').select('status').eq('id', d.data).single();
    expect(data!.status).toBe('rascunho');
  });

  it('sem acesso ao Clube não cria', async () => {
    await ADMIN.sb.rpc('admin_revogar_acesso', { p_id: grants[1] });
    const r = await save(B, plan());
    expect(r.error?.message).toMatch(/sem_acesso_clube/);
    // Mas continua lendo os próprios.
    const { data } = await B.sb.from('planejamentos').select('id').eq('id', planB);
    expect(data).toHaveLength(1);
  });
});

describe('painel', () => {
  it('usuário comum não altera regras nem vê o resumo', async () => {
    expect((await A.sb.rpc('admin_salvar_regras_planejador', { p_min: 1, p_max: 2, p_max_personalizados: 1 })).error).not.toBeNull();
    expect((await A.sb.rpc('admin_resumo_planejador')).error).not.toBeNull();
  });

  it('admin vê só números agregados', async () => {
    const { data, error } = await ADMIN.sb.rpc('admin_resumo_planejador');
    expect(error).toBeNull();
    const text = JSON.stringify(data);
    expect(text).not.toContain(A.id);
    expect(text).not.toContain('@');
    expect(data.planejamentos).toBeDefined();
  });
});
