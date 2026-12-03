import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const raiz = join(import.meta.dirname, "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8");
const CHAVE = "E26-3A-3784-CCFA-CD46-AA06";
const html = ler("public/index.html");
const js = ler("public/app.js");
const css = ler("public/styles.css");

test("<footer> contém a chave única", () => {
  const blocos = [...html.matchAll(/<footer\b[^>]*>([\s\S]*?)<\/footer>/gi)].map((m) => m[1]);
  assert.ok(blocos.length >= 1);
  assert.ok(blocos.some((b) => b.includes(CHAVE)));
});

test("README e HTML contêm a chave; README tem URL_CLOUDFLARE", () => {
  assert.ok(ler("README.md").includes(CHAVE));
  assert.match(ler("README.md"), /URL_CLOUDFLARE/);
});

test("nenhum innerHTML/outerHTML/insertAdjacentHTML/document.write/eval no JS", () => {
  for (const re of [/\.innerHTML\b/, /\.outerHTML\b/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new Function\s*\(/]) {
    assert.ok(!re.test(js), String(re));
  }
});

test("nomes e textos externos entram via textContent", () => {
  assert.match(js, /el\.nome\.textContent\s*=\s*estado\.usuario\.nome/);
  assert.ok(/textContent/.test(js));
});

test("avatar só aceita URL do CDN do Discord", () => {
  assert.match(js, /cdn\.discordapp\.com/);
  assert.match(js, /startsWith\(AVATAR_PREFIXO\)/);
});

test("sem frameworks/bibliotecas externas", () => {
  assert.ok(!/<script[^>]+src=["']https?:/i.test(html));
  assert.ok(!/<link[^>]+href=["']https?:/i.test(html));
  assert.ok(!/\bimport\s+.*from\s+['"][^./]/.test(js), "import de pacote");
  assert.ok(!/\b(React|Vue|angular|jQuery|\$\(|lodash|bootstrap|tailwind)\b/i.test(js + html.replace(/<footer[\s\S]*<\/footer>/, "")));
  assert.ok(!/@import|https?:\/\//.test(css.replace(/\/\*[\s\S]*?\*\//g, "")), "CSS sem recursos externos");
  assert.equal(existsSync(join(raiz, "public/node_modules")), false);
});

test("nenhum script ou estilo inline, nem handlers on*= / style=", () => {
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    assert.match(m[1], /\bsrc=/, "script sem src");
    assert.equal(m[2].trim(), "", "script inline");
  }
  assert.ok(!/<style\b/i.test(html));
  assert.ok(!/\sstyle\s*=/i.test(html));
  assert.ok(!/\son[a-z]+\s*=/i.test(html));
  assert.ok(!/javascript:/i.test(html + js));
});

test("CSP em _headers é restritiva e compatível com o front", () => {
  const h = ler("public/_headers");
  const csp = h.match(/Content-Security-Policy:\s*(.+)/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp));
  assert.match(csp, /img-src[^;]*https:\/\/cdn\.discordapp\.com/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(h, /X-Content-Type-Options:\s*nosniff/);
});

test("JS do cliente não contém minas/ não pede posição de minas ao servidor e só usa fetch same-origin", () => {
  assert.ok(!/minas_mapa/.test(js));
  for (const m of js.matchAll(/fetch\(([^)]*)\)/g)) assert.ok(!/https?:\/\//.test(m[1]));
  assert.match(js, /abrirNoDom/);
});

test("HTML: lang, viewport, title, labels e alvos de recursos existem", () => {
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  for (const m of html.matchAll(/(?:src|href)="(\/[^"#]*)"/g)) {
    if (m[1].startsWith("/api/")) continue;
    assert.ok(existsSync(join(raiz, "public", m[1])), `recurso ausente: ${m[1]}`);
  }
  for (const m of html.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)) {
    assert.ok(new RegExp(`<label[^>]*for="${m[1]}"`).test(html), `sem label: ${m[1]}`);
  }
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "ids duplicados");
  for (const m of js.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(m[1]), `app.js usa id inexistente: ${m[1]}`);
});

test("rotas chamadas pelo front existem em functions/", () => {
  for (const m of js.matchAll(/api\(\s*['"](\/api\/[^'"?$]+)['"]/g)) {
    const rota = m[1].replace(/\/$/, "");
    const arq = join(raiz, "functions", rota.replace(/^\//, "") + ".js");
    assert.ok(existsSync(arq), `rota sem função: ${rota}`);
  }
  for (const r of ["reveal", "flag", "new", "current"]) assert.ok(existsSync(join(raiz, "functions/api/game", r + ".js")));
  assert.match(js, /api\(`\/api\/game\/\$\{rota\}`/);
});
