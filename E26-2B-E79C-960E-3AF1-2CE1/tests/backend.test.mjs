// Testes do backend (Agente de Teste e Validação). Executar: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { criarD1 } from "./d1-shim.mjs";
import { signSession, verifySession } from "../functions/_lib/session.js";
import { validarCurriculo } from "../functions/_lib/curriculo.js";
import { onRequest as curriculo } from "../functions/api/curriculo.js";
import { onRequestGet as me } from "../functions/api/me.js";
import { onRequest as logout } from "../functions/api/auth/logout.js";
import { onRequestGet as iniciarLogin } from "../functions/api/auth/discord.js";
import { onRequestGet as callback } from "../functions/api/auth/discord/callback.js";

const ORIGEM = "https://exemplo.pages.dev";
const SECRET = "segredo-de-teste-com-mais-de-16-caracteres";

function ambiente() {
  return { DB: criarD1(), SESSION_SECRET: SECRET, DISCORD_CLIENT_ID: "123", DISCORD_CLIENT_SECRET: "abc" };
}
async function cookieDe(uid, name = "Fulano") {
  return `session=${await signSession({ uid, name, avatar: "https://cdn.discordapp.com/embed/avatars/0.png" }, SECRET)}`;
}
function put(corpo, cookie, extra = {}) {
  return new Request(`${ORIGEM}/api/curriculo`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Origin: ORIGEM, ...(cookie ? { Cookie: cookie } : {}), ...extra },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}
const exemplo = () => ({
  nome_completo: "Maria Silva", titulo: "Dev", email: "maria@exemplo.com", localizacao: "Curitiba", resumo: "Olá", tema: "moderno",
  experiencias: [{ empresa: "ACME", cargo: "Estagiária", inicio: "2024", fim: "2025", descricao: "Fiz coisas" }],
  formacoes: [{ instituicao: "UTFPR", curso: "TADS", inicio: "2023", fim: "2026" }],
  projetos: [{ nome: "Site", descricao: "d", url: "https://github.com/x/y" }],
  habilidades: [{ nome: "JS", nivel: "Avançado" }, { nome: "SQL", nivel: "" }],
  links: [{ rotulo: "GitHub", url: "https://github.com/x" }],
});

test("sessão: assina, verifica, rejeita adulteração, segredo errado e expiração", async () => {
  const t = await signSession({ uid: "1", name: "A" }, SECRET);
  assert.equal((await verifySession(t, SECRET)).uid, "1");
  const [p, s] = t.split(".");
  const forjado = Buffer.from(JSON.stringify({ uid: "999", exp: 9999999999 })).toString("base64url");
  assert.equal(await verifySession(`${forjado}.${s}`, SECRET), null);
  assert.equal(await verifySession(`${p}.${s}x`, SECRET), null);
  assert.equal(await verifySession(t, "outro-segredo-qualquer-123"), null);
  const vencido = await signSession({ uid: "1" }, SECRET, -10);
  assert.equal(await verifySession(vencido, SECRET), null);
  assert.equal(await verifySession("lixo", SECRET), null);
});

test("cookie antigo sem assinatura (base64 de JSON) NÃO autentica", async () => {
  const falso = btoa(encodeURIComponent(JSON.stringify({ userId: "1", username: "x" })));
  const r = await curriculo({ request: put(exemplo(), `discord_session=${falso}; session=${falso}`), env: ambiente() });
  assert.equal(r.status, 401);
});

test("PUT sem login => 401; origem diferente => 403; content-type errado => 415", async () => {
  const env = ambiente();
  assert.equal((await curriculo({ request: put(exemplo(), null), env })).status, 401);
  const c = await cookieDe("10");
  assert.equal((await curriculo({ request: put(exemplo(), c, { Origin: "https://evil.example" }), env })).status, 403);
  const semOrigin = new Request(`${ORIGEM}/api/curriculo`, { method: "PUT", headers: { "Content-Type": "application/json", Cookie: c }, body: "{}" });
  assert.equal((await curriculo({ request: semOrigin, env })).status, 403);
  assert.equal((await curriculo({ request: put("x", c, { "Content-Type": "text/plain" }), env })).status, 415);
});

test("PUT salva e GET público lê; user_id do corpo é ignorado (dono = sessão)", async () => {
  const env = ambiente();
  const corpo = { ...exemplo(), user_id: "777", userId: "777" };
  const r = await curriculo({ request: put(corpo, await cookieDe("10", "Maria")), env });
  assert.equal(r.status, 200);
  const pub = await curriculo({ request: new Request(`${ORIGEM}/api/curriculo?user=10`), env });
  assert.equal(pub.status, 200);
  const d = await pub.json();
  assert.equal(d.curriculo.nome_completo, "Maria Silva");
  assert.equal(d.curriculo.tema, "moderno");
  assert.equal(d.habilidades.length, 2);
  assert.equal(d.usuario.username, "Maria");
  const outro = await curriculo({ request: new Request(`${ORIGEM}/api/curriculo?user=777`), env });
  assert.equal(outro.status, 404);
});

test("usuário B não consegue alterar o currículo de A", async () => {
  const env = ambiente();
  await curriculo({ request: put(exemplo(), await cookieDe("10", "A")), env });
  const b = { ...exemplo(), nome_completo: "Invasor", user_id: "10" };
  await curriculo({ request: put(b, await cookieDe("20", "B")), env });
  const a = await (await curriculo({ request: new Request(`${ORIGEM}/api/curriculo?user=10`), env })).json();
  assert.equal(a.curriculo.nome_completo, "Maria Silva");
});

test("PUT substitui as listas (não acumula) e respeita a ordem", async () => {
  const env = ambiente();
  const c = await cookieDe("10");
  await curriculo({ request: put(exemplo(), c), env });
  const novo = { ...exemplo(), habilidades: [{ nome: "Go", nivel: "" }] };
  await curriculo({ request: put(novo, c), env });
  const d = await (await curriculo({ request: new Request(`${ORIGEM}/api/curriculo?user=10`), env })).json();
  assert.deepEqual(d.habilidades.map((h) => h.nome), ["Go"]);
});

test("validação: URLs perigosas, tema, e-mail, tipos e limites", () => {
  const base = exemplo();
  const rej = (alt) => assert.equal(validarCurriculo({ ...base, ...alt }).ok, false);
  rej({ links: [{ rotulo: "x", url: "javascript:alert(1)" }] });
  rej({ links: [{ rotulo: "x", url: "data:text/html,<script>1</script>" }] });
  rej({ links: [{ rotulo: "x", url: "https://user:pass@site.com" }] });
  rej({ links: [{ rotulo: "x", url: "" }] });
  rej({ projetos: [{ nome: "p", url: "ftp://x.com" }] });
  rej({ tema: "hacker" });
  rej({ email: "nao-e-email" });
  rej({ nome_completo: { a: 1 } });
  rej({ habilidades: "JS" });
  rej({ experiencias: [{ empresa: "", cargo: "x" }] });
  rej({ habilidades: Array.from({ length: 41 }, () => ({ nome: "x" })) });
  assert.equal(validarCurriculo(null).ok, false);
  assert.equal(validarCurriculo([]).ok, false);
  assert.equal(validarCurriculo(base).ok, true);
});

test("validação: corta tamanho, remove caracteres de controle e preserva HTML como texto", () => {
  const r = validarCurriculo({ nome_completo: "A".repeat(500) + "\u0000", titulo: "<img src=x onerror=alert(1)>", resumo: "linha1\nlinha2\u0007" });
  assert.equal(r.ok, true);
  assert.equal(r.dados.nome_completo.length, 120);
  assert.equal(r.dados.titulo, "<img src=x onerror=alert(1)>"); // guardado como texto; o front usa textContent
  assert.equal(r.dados.resumo, "linha1\nlinha2");
});

test("corpo gigante => 413; JSON inválido => 400", async () => {
  const env = ambiente();
  const c = await cookieDe("10");
  assert.equal((await curriculo({ request: put("x".repeat(120 * 1024), c), env })).status, 413);
  assert.equal((await curriculo({ request: put("{nao json", c), env })).status, 400);
});

test("GET sem login e sem ?user => 401; ?user inválido => 400; método inválido => 405", async () => {
  const env = ambiente();
  assert.equal((await curriculo({ request: new Request(`${ORIGEM}/api/curriculo`), env })).status, 401);
  assert.equal((await curriculo({ request: new Request(`${ORIGEM}/api/curriculo?user=1;DROP`), env })).status, 400);
  assert.equal((await curriculo({ request: new Request(`${ORIGEM}/api/curriculo`, { method: "DELETE" }), env })).status, 405);
});

test("GET logado sem dados devolve modelo vazio", async () => {
  const env = ambiente();
  const r = await curriculo({ request: new Request(`${ORIGEM}/api/curriculo`, { headers: { Cookie: await cookieDe("55", "Novo") } }), env });
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.curriculo.tema, "classico");
  assert.equal(d.usuario.userId, "55");
});

test("/api/me e logout", async () => {
  const env = ambiente();
  const anon = await (await me({ request: new Request(`${ORIGEM}/api/me`), env })).json();
  assert.equal(anon.authenticated, false);
  const logado = await (await me({ request: new Request(`${ORIGEM}/api/me`, { headers: { Cookie: await cookieDe("1", "Z") } }), env })).json();
  assert.equal(logado.authenticated, true);
  assert.equal(logado.user.username, "Z");
  assert.equal((await logout({ request: new Request(`${ORIGEM}/api/auth/logout`, { method: "GET" }) })).status, 405);
  assert.equal((await logout({ request: new Request(`${ORIGEM}/api/auth/logout`, { method: "POST", headers: { Origin: "https://evil.example" } }) })).status, 403);
  const ok = await logout({ request: new Request(`${ORIGEM}/api/auth/logout`, { method: "POST", headers: { Origin: ORIGEM } }) });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("login: redireciona ao Discord com state e cookie HttpOnly; sem configuração => 503", async () => {
  const r = await iniciarLogin({ request: new Request(`${ORIGEM}/api/auth/discord`), env: ambiente() });
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get("Location"));
  assert.equal(loc.origin, "https://discord.com");
  assert.equal(loc.searchParams.get("scope"), "identify");
  const state = loc.searchParams.get("state");
  assert.ok(state && state.length >= 16);
  assert.match(r.headers.get("Set-Cookie"), new RegExp(`oauth_state=${state}.*HttpOnly.*Secure`));
  const sem = await iniciarLogin({ request: new Request(`${ORIGEM}/api/auth/discord`), env: {} });
  assert.equal(sem.status, 503);
});

test("callback: state ausente/diferente é recusado; fluxo válido grava usuário e emite sessão assinada", async () => {
  const env = ambiente();
  const sem = await callback({ request: new Request(`${ORIGEM}/api/auth/discord/callback?code=x&state=a`), env });
  assert.match(sem.headers.get("Location"), /auth_error=invalid_state/);
  const dif = await callback({ request: new Request(`${ORIGEM}/api/auth/discord/callback?code=x&state=a`, { headers: { Cookie: "oauth_state=b" } }), env });
  assert.match(dif.headers.get("Location"), /auth_error=invalid_state/);

  const original = globalThis.fetch;
  globalThis.fetch = async (url) => String(url).endsWith("/token")
    ? new Response(JSON.stringify({ access_token: "tok" }))
    : new Response(JSON.stringify({ id: "424242", username: "lucas", global_name: "Lucas", avatar: "abc" }));
  try {
    const ok = await callback({ request: new Request(`${ORIGEM}/api/auth/discord/callback?code=x&state=a`, { headers: { Cookie: "oauth_state=a" } }), env });
    assert.match(ok.headers.get("Location"), /login=success/);
    const cookies = ok.headers.getSetCookie();
    const sessao = cookies.find((c) => c.startsWith("session="));
    assert.match(sessao, /HttpOnly/);
    const dados = await verifySession(sessao.split(";")[0].slice("session=".length), SECRET);
    assert.equal(dados.uid, "424242");
    assert.equal(dados.name, "Lucas");
    const linha = await env.DB.prepare("SELECT username FROM discord_users WHERE user_id = ?").bind("424242").first();
    assert.equal(linha.username, "Lucas");
  } finally {
    globalThis.fetch = original;
  }
});
