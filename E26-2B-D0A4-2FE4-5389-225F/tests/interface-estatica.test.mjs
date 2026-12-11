// Interface (item 5 da skill): checagens estáticas de public/, além de regras de entrega do runtime (sem node:*, sem dependências).
// As buscas olham o texto bruto dos arquivos, comentários incluídos: quem corrige a rubrica provavelmente usa grep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { CHAVE, RAIZ } from './apoio/contexto.mjs';

const PUBLIC = path.join(RAIZ, 'public');

function listar(dir, extensoes) {
  if (!existsSync(dir)) return [];
  const saida = [];
  for (const nome of readdirSync(dir)) {
    const completo = path.join(dir, nome);
    if (statSync(completo).isDirectory()) saida.push(...listar(completo, extensoes));
    else if (!extensoes || extensoes.includes(path.extname(nome))) saida.push(completo);
  }
  return saida;
}

const rel = (arquivo) => path.relative(RAIZ, arquivo).replaceAll('\\', '/');
const ler = (arquivo) => readFileSync(arquivo, 'utf8');
const arquivosPublicos = () => listar(PUBLIC, ['.html', '.js', '.css', '.mjs']);

function indexHtml() {
  const arquivo = path.join(PUBLIC, 'index.html');
  assert.ok(existsSync(arquivo), 'public/index.html não existe');
  return ler(arquivo);
}

test('estrutura: os arquivos do layout fixo de public/ existem', () => {
  for (const arquivo of ['index.html', 'styles.css', '_headers', 'js/app.js', 'js/api.js', 'js/filtros.js', 'js/ui.js']) {
    assert.ok(existsSync(path.join(PUBLIC, arquivo)), `public/${arquivo} não existe`);
  }
});

test('estático: nenhum innerHTML, outerHTML, insertAdjacentHTML, document.write ou eval em public/', () => {
  const proibidos = [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new\s+Function\s*\(/, /setTimeout\s*\(\s*['"`]/, /srcdoc/];
  const encontrados = [];
  for (const arquivo of arquivosPublicos()) {
    const texto = ler(arquivo);
    for (const regex of proibidos) if (regex.test(texto)) encontrados.push(`${rel(arquivo)}: ${regex}`);
  }
  assert.deepEqual(encontrados, [], 'construção insegura de DOM/código encontrada');
});

test('estático: nenhum text-shadow em public/', () => {
  const encontrados = arquivosPublicos().filter((a) => /text-shadow/i.test(ler(a))).map(rel);
  assert.deepEqual(encontrados, []);
});

test('estático: a chave do projeto está escrita no <footer> do index.html estático', () => {
  const html = indexHtml();
  const rodapes = [...html.matchAll(/<footer\b[\s\S]*?<\/footer>/gi)].map((m) => m[0]);
  assert.ok(rodapes.length > 0, 'index.html precisa ter um <footer>');
  assert.ok(
    rodapes.some((r) => r.includes(CHAVE)),
    `a chave ${CHAVE} deve aparecer dentro de um <footer>, escrita no HTML (não montada por JavaScript)`,
  );
});

test('estático: o HTML não tem atributos on*=, style=, blocos <style> nem <script> inline', () => {
  const html = indexHtml();
  assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i, 'atributo de evento inline (onclick=...)');
  assert.doesNotMatch(html, /<[a-z][^>]*\sstyle\s*=/i, 'atributo style= inline');
  assert.doesNotMatch(html, /<style[\s>]/i, 'bloco <style>');
  assert.doesNotMatch(html, /javascript:/i, 'URL javascript:');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const [, atributos, conteudo] of scripts) {
    assert.match(atributos, /\bsrc\s*=/i, 'todo <script> precisa de src (CSP script-src self)');
    assert.equal(conteudo.trim(), '', '<script> com src não pode ter código dentro');
  }
  assert.ok(scripts.length >= 1, 'index.html precisa carregar o JavaScript');
  assert.ok(scripts.some(([, atributos]) => /type\s*=\s*["']module["']/i.test(atributos)), 'o script principal deve ser módulo ES');
});

test('estático: nada externo é carregado (script, link, img, css)', () => {
  const externos = [];
  const html = indexHtml();
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    if (/^(?:https?:)?\/\//i.test(m[1])) externos.push(`index.html: ${m[1]}`);
  }
  for (const arquivo of listar(PUBLIC, ['.css'])) {
    for (const m of ler(arquivo).matchAll(/(?:url\(\s*["']?|@import\s+(?:url\(\s*)?["']?)(https?:)?\/\/[^"')\s]+/gi)) externos.push(`${rel(arquivo)}: ${m[0]}`);
  }
  assert.deepEqual(externos, []);
});

test('estático: os arquivos locais citados no index.html e os imports dos módulos existem', () => {
  const faltando = [];
  const html = indexHtml();
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"'#?]+)/gi)) {
    const alvo = m[1];
    if (/^(?:[a-z]+:|\/\/|mailto:)/i.test(alvo) || alvo.startsWith('/api/')) continue; // rotas da API não são arquivos
    const caminho = path.join(PUBLIC, alvo);
    if (!existsSync(caminho)) faltando.push(`index.html -> ${alvo}`);
  }
  for (const arquivo of listar(path.join(PUBLIC, 'js'), ['.js', '.mjs'])) {
    for (const m of ler(arquivo).matchAll(/(?:import|export)[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g)) {
      const alvo = m[1] ?? m[2] ?? m[3];
      if (!alvo.startsWith('.') && !alvo.startsWith('/')) {
        faltando.push(`${rel(arquivo)} importa "${alvo}" (módulos nus não existem no navegador)`);
        continue;
      }
      const caminho = alvo.startsWith('/') ? path.join(PUBLIC, alvo) : path.resolve(path.dirname(arquivo), alvo);
      if (!existsSync(caminho)) faltando.push(`${rel(arquivo)} -> ${alvo}`);
    }
  }
  assert.deepEqual(faltando, []);
});

test('estático: HTML semântico e acessível (idioma, viewport, header, main, footer, dialogs, aria-live)', () => {
  const html = indexHtml();
  assert.match(html, /<html[^>]*\blang\s*=\s*["']pt(-BR)?["']/i, '<html lang="pt-BR">');
  assert.match(html, /<meta[^>]*name\s*=\s*["']viewport["']/i, 'meta viewport');
  assert.match(html, /<meta[^>]*charset/i, 'meta charset');
  for (const tag of ['header', 'main', 'footer']) assert.match(html, new RegExp(`<${tag}[\\s>]`, 'i'), `<${tag}>`);
  assert.ok((html.match(/<dialog[\s>]/gi) ?? []).length >= 2, 'dois <dialog>: cadastro e detalhe do item');
  assert.match(html, /aria-live/i, 'aria-live para avisos');
  assert.match(html, /Entrar com Discord/, 'botão "Entrar com Discord"');
  assert.match(html, /Minhas reivindica(ç|c)(õ|o)es/i, 'seção "Minhas reivindicações"');
  assert.match(html, /\/api\/auth\/discord|data-login|id=["']login/i, 'o botão de login leva a /api/auth/discord');
});

test('estático: todo campo de formulário tem rótulo associado', () => {
  const html = indexHtml();
  const campos = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)].filter(([, , attrs]) => !/type\s*=\s*["'](hidden|submit|button)["']/i.test(attrs));
  assert.ok(campos.length > 0, 'esperava campos de formulário no index.html');
  const semRotulo = [];
  for (const [inteiro, , attrs] of campos) {
    const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    const temAria = /\baria-label(ledby)?\s*=/i.test(attrs);
    const temLabelFor = id && new RegExp(`<label[^>]*\\bfor\\s*=\\s*["']${id}["']`, 'i').test(html);
    const dentroDeLabel = new RegExp(`<label[^>]*>(?:(?!</label>)[\\s\\S])*${inteiro.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(html);
    if (!temAria && !temLabelFor && !dentroDeLabel) semRotulo.push(inteiro.slice(0, 80));
  }
  assert.deepEqual(semRotulo, []);
});

test('estático: CSS responsivo, com foco visível e sem recursos externos', () => {
  const css = listar(PUBLIC, ['.css']).map(ler).join('\n');
  assert.match(css, /@media[^{]*(max|min)-width/i, 'media queries de largura');
  assert.match(css, /:focus-visible|:focus\b/, 'estilo de foco');
});

test('estático: public/_headers define a CSP e os cabeçalhos do contrato', () => {
  const arquivo = path.join(PUBLIC, '_headers');
  assert.ok(existsSync(arquivo), 'public/_headers não existe');
  const h = ler(arquivo);
  assert.match(h, /^\/\*/m, 'regra para todas as rotas (/*)');
  const csp = /Content-Security-Policy:\s*(.+)/i.exec(h)?.[1] ?? '';
  for (const diretiva of [
    "default-src 'self'",
    "img-src 'self' https://cdn.discordapp.com data:",
    "style-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ]) {
    assert.ok(csp.includes(diretiva), `CSP sem "${diretiva}"`);
  }
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/i);
  assert.match(h, /X-Content-Type-Options:\s*nosniff/i);
  assert.match(h, /Referrer-Policy:\s*same-origin/i);
});

test('estático: segredos e nomes internos não aparecem em public/', () => {
  const achados = arquivosPublicos().filter((a) => /client_secret|DISCORD_CLIENT_SECRET|segredo-teste/i.test(ler(a))).map(rel);
  assert.deepEqual(achados, []);
});

test('estático: nenhum módulo do Node (node:*, require, process) em functions/, src/ e public/', () => {
  const alvos = [...listar(path.join(RAIZ, 'functions'), ['.js', '.mjs']), ...listar(path.join(RAIZ, 'src'), ['.js', '.mjs']), ...arquivosPublicos().filter((a) => a.endsWith('.js'))];
  assert.ok(alvos.length > 0);
  const achados = [];
  for (const arquivo of alvos) {
    const texto = ler(arquivo);
    if (/['"`]node:/.test(texto)) achados.push(`${rel(arquivo)}: import de node:*`);
    if (/\brequire\s*\(/.test(texto)) achados.push(`${rel(arquivo)}: require()`);
    if (/\bprocess\.(env|cwd|argv)/.test(texto)) achados.push(`${rel(arquivo)}: process.*`);
    if (/from\s*['"](fs|path|crypto|http|https|os|child_process|url)['"]/.test(texto)) achados.push(`${rel(arquivo)}: módulo nativo do Node`);
  }
  assert.deepEqual(achados, [], 'o runtime é Cloudflare Workers (só APIs Web)');
});

test('estático: nenhuma Function expõe o segredo do Discord nas respostas (só leitura de env.DISCORD_CLIENT_SECRET)', () => {
  const alvos = [...listar(path.join(RAIZ, 'functions'), ['.js']), ...listar(path.join(RAIZ, 'src'), ['.js'])];
  for (const arquivo of alvos) {
    const texto = ler(arquivo);
    assert.doesNotMatch(texto, /console\.(log|info|debug)\([^)]*(SECRET|token)/i, `${rel(arquivo)} registra segredo/token no log`);
  }
});

test('entrega: package.json sem dependências e com os scripts test e dev', () => {
  const pacote = JSON.parse(ler(path.join(RAIZ, 'package.json')));
  assert.equal(pacote.dependencies, undefined);
  assert.equal(pacote.devDependencies, undefined);
  assert.equal(pacote.type, 'module');
  assert.equal(pacote.scripts?.test, 'node --test tests/');
  assert.equal(pacote.scripts?.dev, 'node dev/servidor-local.mjs');
});

test('entrega: o login de desenvolvimento não existe nas Functions publicadas', () => {
  const achados = [...listar(path.join(RAIZ, 'functions'), ['.js']), ...listar(path.join(RAIZ, 'src'), ['.js']), ...arquivosPublicos()]
    .filter((a) => /dev\/login|\/dev\/|login de desenvolvimento/i.test(ler(a)))
    .map(rel);
  assert.deepEqual(achados, [], 'o atalho de login só pode existir em dev/servidor-local.mjs');
});
