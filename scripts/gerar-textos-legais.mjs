// Gera, a partir de docs/legal/*.md (fonte única dos textos legais):
//   1. src/content/legal-texts.ts  → textos exibidos dentro do app
//   2. site-legal/*.html           → páginas para publicar no site (exigidas pelas lojas e pelo Google)
//
// Uso (na raiz do projeto):
//   node scripts/gerar-textos-legais.mjs          (gera os arquivos)
//   node scripts/gerar-textos-legais.mjs --check  (só confere se estão em dia; usado no npm test)
//
// As notas "[REVISÃO JURÍDICA ...]" e a palavra "Rascunho" ficam só nos .md (para o advogado):
// não aparecem no app nem no site. Os campos "[PREENCHER ...]" aparecem até serem preenchidos.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Mude a versão sempre que o texto mudar de forma relevante: o app pede novo aceite. */
export const VERSAO_TERMOS = '2026-12-10';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = [
  { id: 'privacidade', arquivo: 'politica-de-privacidade', titulo: 'Política de Privacidade' },
  { id: 'termos', arquivo: 'termos-de-uso', titulo: 'Termos de Uso' },
  { id: 'regras', arquivo: 'regras-da-comunidade', titulo: 'Regras da Comunidade' },
];

function limpar(md) {
  return md
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => !/^\s*\[REVISÃO JURÍDICA/.test(l))
    .join('\n')
    .replace(/\s*Rascunho para revisão jurídica\./g, '')
    .replace(/\s*\[REVISÃO JURÍDICA[^\]]*\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

function html(md) {
  const out = [];
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.startsWith('# ')) out.push(`<h1>${inline(l.slice(2))}</h1>`);
    else if (l.startsWith('## ')) out.push(`<h2>${inline(l.slice(3))}</h2>`);
    else if (l.startsWith('- ') || /^\s+- /.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*- /.test(lines[i])) {
        const sub = /^\s+- /.test(lines[i]);
        items.push(`<li${sub ? ' class="sub"' : ''}>${inline(lines[i].replace(/^\s*- /, ''))}</li>`);
        i++;
      }
      i--;
      out.push(`<ul>${items.join('')}</ul>`);
    } else if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      i--;
      const [head, , ...body] = rows;
      out.push(
        `<table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>` +
          body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table>',
      );
    } else out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('\n');
}

const CSS = `
:root{--navy:#0D3056;--cream:#FFFBF4;--yellow:#F8AE14;--pink:#FEE3EB;--gray:#4A5065}
*{box-sizing:border-box}body{margin:0;background:var(--cream);color:var(--navy);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 20px 64px}h1{font-size:28px;line-height:1.2}h2{font-size:20px;margin-top:32px}
p,li,td{color:var(--gray)}strong{color:var(--navy)}a{color:var(--navy)}li.sub{margin-left:20px}
table{width:100%;border-collapse:collapse;margin:12px 0;font-size:14px}th,td{border:1px solid #E8EAF0;padding:8px;text-align:left;vertical-align:top}th{background:#FEF0CC}
nav{display:flex;gap:16px;flex-wrap:wrap;font-size:14px;margin-bottom:24px}footer{margin-top:48px;font-size:13px;color:var(--gray)}
.card{background:#fff;border:1px solid #E8EAF0;border-radius:16px;padding:20px;margin:16px 0}`;

const NAV = `<nav><a href="politica-de-privacidade.html">Política de Privacidade</a><a href="termos-de-uso.html">Termos de Uso</a><a href="regras-da-comunidade.html">Regras da Comunidade</a><a href="excluir-conta.html">Excluir conta</a></nav>`;

const page = (titulo, corpo) => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · Diário da Lancheira</title>
<style>${CSS}</style>
</head>
<body>
<main>
${NAV}
${corpo}
<footer>Diário da Lancheira</footer>
</main>
</body>
</html>
`;

const EXCLUIR = `<h1>Excluir sua conta do Diário da Lancheira</h1>
<p><strong>Pelo aplicativo (mais rápido):</strong> abra o app, toque em <strong>Perfil › Excluir minha conta</strong>, confirme sua senha (ou entre de novo com Google ou Apple) e confirme. A exclusão é imediata.</p>
<div class="card">
<p><strong>Sem acesso ao app?</strong> Envie um e-mail para <strong>atendimento@diariodalancheira.com.br</strong> com o assunto <strong>"Excluir minha conta"</strong>, a partir do mesmo e-mail usado no cadastro. Por segurança, podemos pedir uma confirmação. Atendemos em até 15 dias.</p>
</div>
<h2>O que é apagado</h2>
<ul><li>Conta e perfil (nome, nome público, e-mail e foto).</li><li>Favoritos, cardápios do Planejador e preferências.</li><li>Publicações, comentários, curtidas e fotos da comunidade.</li><li>Notificações e aparelhos cadastrados para avisos.</li><li>Cadastro na plataforma de assinaturas (RevenueCat).</li></ul>
<h2>O que fica guardado por um tempo</h2>
<ul><li>Comprovantes de eventos de pagamento, sem dados de cartão e sem ligação com a conta: até 5 anos.</li><li>Registros de auditoria de segurança, sem e-mail ou nome: até 5 anos.</li><li>Registros de acesso exigidos pelo Marco Civil da Internet: 6 meses.</li></ul>
<p><strong>Atenção:</strong> excluir a conta não cancela a assinatura na App Store ou no Google Play. Cancele também na loja.</p>`;

// Página inicial do site: apresenta o app (exigida pelo Google para verificar a marca).
const INICIO = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Diário da Lancheira</title>
<meta name="description" content="Diário da Lancheira é o aplicativo para quem prepara lancheiras escolares: receitas em vídeo e texto, planejador da semana e comunidade.">
<link rel="icon" type="image/png" href="marca/favicon.png">
<style>
*{box-sizing:border-box;min-width:0}
body{margin:0;background:#fff;color:#0D3056;font:17px/1.55 Nunito,"Segoe UI",system-ui,-apple-system,Roboto,sans-serif}
.faixa{padding:clamp(36px,6vw,72px) max(5vw,20px)}
.dentro{max-width:1040px;margin:0 auto}
.abertura{background:#FBDF98}
.abertura .dentro{display:grid;grid-template-columns:1.1fr .9fr;gap:clamp(24px,5vw,64px);align-items:center}
.logo{display:block;width:min(300px,78%);height:auto;margin-bottom:28px}
.lancheira{display:block;width:min(420px,100%);height:auto;margin:0 auto}
h1{margin:0 0 16px;font-size:clamp(32px,4.6vw,48px);line-height:1.08;text-wrap:balance}
h2{margin:0 0 12px;font-size:clamp(24px,3vw,32px);line-height:1.15}
h3{margin:0 0 6px;font-size:20px;line-height:1.25}
p{margin:0;max-width:62ch}
.aviso{margin-top:20px;font-weight:700}
.partes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(24px,4vw,48px);margin-top:28px}
.conta{background:#DDF9FC}
.conta p+p{margin-top:12px}
a{color:inherit;text-underline-offset:3px}
a:focus-visible{outline:3px solid #F8AE14;outline-offset:3px;border-radius:4px}
footer{background:#0D3056;color:#fff}
footer ul{display:flex;flex-wrap:wrap;gap:4px 28px;margin:0 0 20px;padding:0;list-style:none}
footer li a{display:inline-block;padding:10px 0}
footer p{font-size:15px}
@media(max-width:720px){
.abertura .dentro{grid-template-columns:1fr}.lancheira{width:min(250px,70%)}
.partes{grid-template-columns:1fr}
}
</style>
</head>
<body>
<header class="faixa abertura">
<div class="dentro">
<div>
<img class="logo" src="marca/logo.png" width="720" height="303" alt="Diário da Lancheira">
<h1>O aplicativo de quem prepara a lancheira da escola</h1>
<p>O Diário da Lancheira reúne receitas, planejamento da semana e troca de ideias entre famílias em um só lugar.</p>
<p class="aviso">Em breve na App Store e no Google Play.</p>
</div>
<img class="lancheira" src="marca/lancheira.png" width="520" height="525" alt="">
</div>
</header>
<main>
<section class="faixa">
<div class="dentro">
<h2>O que você faz no app</h2>
<div class="partes">
<div><h3>Receitas</h3><p>Receitas para a lancheira em vídeo e texto, com ingredientes e modo de preparo.</p></div>
<div><h3>Planejador</h3><p>Você monta as lancheiras da semana e recebe a lista de compras pronta.</p></div>
<div><h3>Comunidade</h3><p>Famílias compartilham fotos e ideias e comentam as publicações umas das outras.</p></div>
</div>
</div>
</section>
<section class="faixa conta">
<div class="dentro">
<h2>Entrar com a conta Google</h2>
<p>Quem preferir pode criar a conta do app com o Google, sem precisar de outra senha. Nesse caso, o Google nos envia os dados básicos da conta: nome, e-mail, foto de perfil e identificador. Usamos o nome, o e-mail e o identificador para criar o seu perfil e reconhecer você quando entrar. A foto do Google não aparece no app.</p>
<p>O app não acessa o Gmail, os contatos, o Drive nem outros dados da conta Google. Os detalhes estão na <a href="politica-de-privacidade">Política de Privacidade</a>.</p>
</div>
</section>
</main>
<footer class="faixa">
<div class="dentro">
<ul><li><a href="politica-de-privacidade">Política de Privacidade</a></li><li><a href="termos-de-uso">Termos de Uso</a></li><li><a href="regras-da-comunidade">Regras da Comunidade</a></li><li><a href="excluir-conta">Excluir conta</a></li></ul>
<p>Atendimento: <a href="mailto:atendimento@diariodalancheira.com.br">atendimento@diariodalancheira.com.br</a></p>
<p>Diário da Lancheira Ltda. · CNPJ 47.788.779/0001-15</p>
</div>
</footer>
</body>
</html>
`;

function gerar() {
  const docs = {};
  const arquivos = {};
  for (const d of DOCS) {
    const md = limpar(fs.readFileSync(path.join(root, 'docs/legal', d.arquivo + '.md'), 'utf8'));
    docs[d.id] = { titulo: d.titulo, md };
    arquivos[`site-legal/${d.arquivo}.html`] = page(d.titulo, html(md));
  }
  arquivos['site-legal/excluir-conta.html'] = page('Excluir conta', EXCLUIR);
  arquivos['site-legal/index.html'] = INICIO;
  arquivos['src/content/legal-texts.ts'] =
    `// ARQUIVO GERADO por scripts/gerar-textos-legais.mjs a partir de docs/legal/*.md. Não edite à mão.\n` +
    '\n' +
    `/** Versão atual dos Termos e da Política. Mudou = o app pede novo aceite. */\n` +
    `export const TERMS_VERSION = ${JSON.stringify(VERSAO_TERMOS)};\n\n` +
    `export type LegalDocId = ${DOCS.map((d) => JSON.stringify(d.id)).join(' | ')};\n\n` +
    `export const LEGAL_DOCS: Record<LegalDocId, { titulo: string; md: string }> = ${JSON.stringify(docs, null, 2)};\n`;
  return arquivos;
}

const check = process.argv.includes('--check');
let desatualizado = false;
for (const [rel, conteudo] of Object.entries(gerar())) {
  const alvo = path.join(root, rel);
  const atual = fs.existsSync(alvo) ? fs.readFileSync(alvo, 'utf8').replace(/\r\n/g, '\n') : null;
  if (atual === conteudo) continue;
  if (check) {
    desatualizado = true;
    console.error('Desatualizado:', rel);
  } else {
    fs.mkdirSync(path.dirname(alvo), { recursive: true });
    fs.writeFileSync(alvo, conteudo, 'utf8');
    console.log('Gerado:', rel);
  }
}
if (check && desatualizado) {
  console.error('Rode: node scripts/gerar-textos-legais.mjs');
  process.exit(1);
}
const pendentes = Object.values(gerar()).join('').match(/\[PREENCHER[^\]]*\]/g) ?? [];
if (pendentes.length && !check) console.log(`Atenção: ${new Set(pendentes).size} campo(s) [PREENCHER] ainda sem dados.`);
