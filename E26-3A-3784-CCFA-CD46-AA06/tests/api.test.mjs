import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { criarD1, carregarSqlite } from "./helpers/d1-fake.mjs";
import { onRequest as mw, checarOrigem } from "../functions/api/_middleware.js";
import * as meR from "../functions/api/me.js";
import * as lbR from "../functions/api/leaderboard.js";
import * as discordR from "../functions/api/auth/discord.js";
import * as cbR from "../functions/api/auth/discord/callback.js";
import * as logoutR from "../functions/api/auth/logout.js";
import * as newR from "../functions/api/game/new.js";
import * as curR from "../functions/api/game/current.js";
import * as revR from "../functions/api/game/reveal.js";
import * as flagR from "../functions/api/game/flag.js";
import { sha256Hex } from "../src/auth.js";
import { vizinhosDe } from "../src/minesweeper.js";

const temSqlite = (await carregarSqlite()) !== null;
const ORIGEM = "https://campo.example.com";
const ENV_BASE = { DISCORD_CLIENT_ID: "123", DISCORD_CLIENT_SECRET: "segredo" };

let env;
const fetchOriginal = globalThis.fetch;
beforeEach(async () => { if (temSqlite) env = { ...ENV_BASE, DB: await criarD1() }; });
afterEach(() => { globalThis.fetch = fetchOriginal; });

/** Executa a rota passando pelo middleware (Origin) como a Cloudflare faria. */
async function chamar(modulo, metodo, caminho, { cookie, corpo, bruto, origem = ORIGEM, headers = {}, semOrigem } = {}) {
  const h = new Headers(headers);
  if (cookie) h.set("Cookie", cookie);
  if (!semOrigem && metodo !== "GET") h.set("Origin", origem);
  let body;
  if (bruto !== undefined) { body = bruto; h.set("Content-Type", "application/json"); }
  else if (corpo !== undefined) { body = JSON.stringify(corpo); h.set("Content-Type", "application/json"); }
  const request = new Request(ORIGEM + caminho, { method: metodo, headers: h, body });
  const handler = modulo[`onRequest${metodo[0] + metodo.slice(1).toLowerCase()}`];
  return mw({ request, env, next: () => handler({ request, env }) });
}

async function usuario(id = "111", nome = "Ana", avatar = null) {
  const agora = Date.now();
  await env.DB.prepare("INSERT OR REPLACE INTO usuarios (id, nome, avatar, criado_em, atualizado_em) VALUES (?1,?2,?3,?4,?4)").bind(id, nome, avatar, agora).run();
  const token = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessoes (token_hash, usuario_id, criada_em, expira_em) VALUES (?1,?2,?3,?4)").bind(await sha256Hex(token), id, agora, agora + 3600e3).run();
  return { id, cookie: `sid=${token}` };
}
const lerJson = (r) => r.json();
const novo = async (u, corpo = { dificuldade: "facil" }) => (await lerJson(await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, corpo }))).jogo;
const mina = (id) => env.DB.raw.prepare("SELECT minas_mapa FROM jogos WHERE id=?").get(id).minas_mapa;
const linCol = (i, c) => ({ linha: Math.floor(i / c), coluna: i % c });
const reveal = (u, jogoId, linha, coluna) => chamar(revR, "POST", "/api/game/reveal", { cookie: u.cookie, corpo: { jogoId, linha, coluna } });
const flag = (u, jogoId, linha, coluna) => chamar(flagR, "POST", "/api/game/flag", { cookie: u.cookie, corpo: { jogoId, linha, coluna } });

describe("middleware / Origin (anti-CSRF)", () => {
  test("checarOrigem: GET passa; POST sem Origin, com Origin diferente ou 'null' -> 403", () => {
    const r = (m, o) => new Request(ORIGEM + "/api/x", { method: m, headers: o ? { Origin: o } : {} });
    assert.equal(checarOrigem(r("GET")), null);
    assert.equal(checarOrigem(r("POST", ORIGEM)), null);
    for (const o of [undefined, "https://evil.com", "null", ORIGEM + ".evil.com", "http://campo.example.com"]) {
      assert.equal(checarOrigem(r("POST", o)).status, 403, String(o));
    }
    assert.equal(checarOrigem(r("PUT", "https://evil.com")).status, 403);
    assert.equal(checarOrigem(r("DELETE")).status, 403);
  });
  test("POST com Origin diferente -> 403 ORIGEM_INVALIDA (rotas reais)", { skip: !temSqlite }, async () => {
    const u = await usuario();
    for (const [mod, cam] of [[newR, "/api/game/new"], [revR, "/api/game/reveal"], [flagR, "/api/game/flag"], [logoutR, "/api/auth/logout"]]) {
      const res = await chamar(mod, "POST", cam, { cookie: u.cookie, corpo: { dificuldade: "facil" }, origem: "https://evil.com" });
      assert.equal(res.status, 403, cam);
      assert.equal((await lerJson(res)).codigo, "ORIGEM_INVALIDA");
    }
    const sem = await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, corpo: { dificuldade: "facil" }, semOrigem: true });
    assert.equal(sem.status, 403);
    // nenhuma partida foi criada
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM jogos").get().n, 0);
  });
  test("exceção inesperada vira 500 sem vazar detalhes", async () => {
    const request = new Request(ORIGEM + "/api/x");
    const res = await mw({ request, env: {}, next: async () => { throw new Error("segredo-interno /caminho"); } });
    assert.equal(res.status, 500);
    const t = await res.text();
    assert.ok(!t.includes("segredo-interno"));
    assert.equal(JSON.parse(t).codigo, "ERRO_INTERNO");
  });
});

describe("autenticação", { skip: !temSqlite }, () => {
  test("/api/me sem cookie e com cookie inválido -> usuario null", async () => {
    let r = await chamar(meR, "GET", "/api/me");
    assert.deepEqual(await lerJson(r), { usuario: null });
    r = await chamar(meR, "GET", "/api/me", { cookie: "sid=" + "a".repeat(64) });
    assert.deepEqual(await lerJson(r), { usuario: null });
    r = await chamar(meR, "GET", "/api/me", { cookie: "sid=' OR 1=1 --" });
    assert.deepEqual(await lerJson(r), { usuario: null });
    assert.equal(r.headers.get("Cache-Control"), "no-store");
  });
  test("/api/me com sessão: avatarUrl montado no servidor (próprio e padrão)", async () => {
    const u = await usuario("222", "Bia", "abc123");
    let b = await lerJson(await chamar(meR, "GET", "/api/me", { cookie: u.cookie }));
    assert.deepEqual(b.usuario, { id: "222", nome: "Bia", avatarUrl: "https://cdn.discordapp.com/avatars/222/abc123.png" });
    const u2 = await usuario("333", "Cid", null);
    b = await lerJson(await chamar(meR, "GET", "/api/me", { cookie: u2.cookie }));
    assert.match(b.usuario.avatarUrl, /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/[0-5]\.png$/);
    const u3 = await usuario("444", "Dan", '"><script>');
    b = await lerJson(await chamar(meR, "GET", "/api/me", { cookie: u3.cookie }));
    assert.match(b.usuario.avatarUrl, /embed\/avatars/, "avatar malicioso não entra na URL");
  });
  test("sessão expirada não autentica", async () => {
    const u = await usuario();
    env.DB.raw.exec("UPDATE sessoes SET expira_em = 1");
    const r = await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie });
    assert.equal(r.status, 401);
  });
  test("início do OAuth: 302 para o Discord, state em cookie HttpOnly", async () => {
    const r = await chamar(discordR, "GET", "/api/auth/discord");
    assert.equal(r.status, 302);
    const loc = new URL(r.headers.get("Location"));
    assert.equal(loc.origin + loc.pathname, "https://discord.com/oauth2/authorize");
    assert.equal(loc.searchParams.get("scope"), "identify");
    assert.equal(loc.searchParams.get("response_type"), "code");
    assert.equal(loc.searchParams.get("client_id"), "123");
    assert.equal(loc.searchParams.get("redirect_uri"), ORIGEM + "/api/auth/discord/callback");
    const sc = r.headers.get("Set-Cookie");
    assert.match(sc, /^oauth_state=[0-9a-f]{32};/);
    assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/); assert.match(sc, /Max-Age=600/); assert.match(sc, /Secure/);
    assert.equal(loc.searchParams.get("state"), sc.match(/oauth_state=([0-9a-f]+)/)[1]);
  });
  test("início do OAuth sem DISCORD_CLIENT_ID -> 500 OAUTH_NAO_CONFIGURADO", async () => {
    env = { DB: env.DB };
    const r = await chamar(discordR, "GET", "/api/auth/discord");
    assert.equal(r.status, 500);
    assert.equal((await lerJson(r)).codigo, "OAUTH_NAO_CONFIGURADO");
  });

  function mockDiscord({ tokenOk = true, perfil = { id: "999", username: "zed", global_name: "Zé <b>", avatar: "hashavatar" }, perfilOk = true } = {}) {
    const chamadas = [];
    globalThis.fetch = async (url, init = {}) => {
      chamadas.push({ url: String(url), init });
      if (String(url) === "https://discord.com/api/oauth2/token") {
        return tokenOk ? new Response(JSON.stringify({ access_token: "AT", token_type: "Bearer" }), { status: 200 }) : new Response("{}", { status: 400 });
      }
      if (String(url) === "https://discord.com/api/users/@me") {
        return perfilOk ? new Response(JSON.stringify(perfil), { status: 200 }) : new Response("{}", { status: 401 });
      }
      throw new Error("fetch inesperado " + url);
    };
    return chamadas;
  }
  const cb = (q, cookie) => chamar(cbR, "GET", "/api/auth/discord/callback" + q, { cookie });

  test("callback feliz: upsert, sessão (só hash), cookie sid HttpOnly, 302 /", async () => {
    const chamadas = mockDiscord();
    const r = await cb("?code=C0DE&state=abc", "oauth_state=abc");
    assert.equal(r.status, 302);
    assert.equal(new URL(r.headers.get("Location")).pathname, "/");
    assert.equal(new URL(r.headers.get("Location")).search, "");
    const cookies = r.headers.getSetCookie();
    const sid = cookies.find((c) => c.startsWith("sid="));
    assert.ok(sid, "sid definido");
    assert.match(sid, /HttpOnly/); assert.match(sid, /SameSite=Lax/); assert.match(sid, /Path=\//); assert.match(sid, /Secure/);
    assert.match(sid, /Max-Age=604800/);
    assert.ok(cookies.find((c) => c.startsWith("oauth_state=;") && /Max-Age=0/.test(c)), "state apagado");
    const token = sid.match(/^sid=([0-9a-f]{64})/)[1];
    const u = env.DB.raw.prepare("SELECT * FROM usuarios WHERE id='999'").get();
    assert.equal(u.nome, "Zé <b>"); assert.equal(u.avatar, "hashavatar");
    const ses = env.DB.raw.prepare("SELECT * FROM sessoes").all();
    assert.equal(ses.length, 1);
    assert.equal(ses[0].token_hash, await sha256Hex(token));
    assert.notEqual(ses[0].token_hash, token, "token nunca em claro");
    assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM sessoes").all()).includes(token));
    assert.equal(ses[0].expira_em - ses[0].criada_em, 7 * 864e5);
    // requisição ao Discord
    assert.equal(chamadas.length, 2);
    const corpoTok = new URLSearchParams(chamadas[0].init.body);
    assert.equal(corpoTok.get("grant_type"), "authorization_code");
    assert.equal(corpoTok.get("code"), "C0DE");
    assert.equal(corpoTok.get("redirect_uri"), ORIGEM + "/api/auth/discord/callback");
    assert.equal(corpoTok.get("client_secret"), "segredo");
    assert.equal(chamadas[1].init.headers.Authorization, "Bearer AT");
    // a sessão funciona
    const me = await lerJson(await chamar(meR, "GET", "/api/me", { cookie: `sid=${token}` }));
    assert.equal(me.usuario.id, "999");
  });
  test("callback: segundo login atualiza usuário (upsert) sem duplicar", async () => {
    mockDiscord(); await cb("?code=1&state=s", "oauth_state=s");
    mockDiscord({ perfil: { id: "999", username: "novo", avatar: null } }); await cb("?code=2&state=s", "oauth_state=s");
    const us = env.DB.raw.prepare("SELECT * FROM usuarios").all();
    assert.equal(us.length, 1); assert.equal(us[0].nome, "novo"); assert.equal(us[0].avatar, null);
  });
  test("callback: state inválido/ausente/sem cookie -> 302 /?erro=login e sem chamar o Discord", async () => {
    const chamadas = mockDiscord();
    for (const [q, ck] of [["?code=x&state=errado", "oauth_state=abc"], ["?code=x", "oauth_state=abc"], ["?code=x&state=abc", undefined],
      ["?state=abc", "oauth_state=abc"], ["?error=access_denied&state=abc", "oauth_state=abc"], ["?code=x&state=abc", "oauth_state="]]) {
      const r = await cb(q, ck);
      assert.equal(r.status, 302, q);
      const loc = new URL(r.headers.get("Location"));
      assert.equal(loc.pathname + loc.search, "/?erro=login", q);
      assert.ok(!r.headers.getSetCookie().some((c) => c.startsWith("sid=")));
    }
    assert.equal(chamadas.length, 0);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM sessoes").get().n, 0);
  });
  test("callback: falhas do Discord (token, perfil, id inválido, fetch lança) -> /?erro=login", async () => {
    for (const opt of [{ tokenOk: false }, { perfilOk: false }, { perfil: { id: "abc", username: "x" } }, { perfil: { username: "x" } }, { perfil: null }]) {
      mockDiscord(opt);
      const r = await cb("?code=x&state=s", "oauth_state=s");
      assert.equal(new URL(r.headers.get("Location")).search, "?erro=login", JSON.stringify(opt));
    }
    globalThis.fetch = async () => { throw new Error("rede"); };
    const r = await cb("?code=x&state=s", "oauth_state=s");
    assert.equal(new URL(r.headers.get("Location")).search, "?erro=login");
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM sessoes").get().n, 0);
  });
  test("callback: nome longo é truncado; sem global_name usa username", async () => {
    mockDiscord({ perfil: { id: "5", username: "u".repeat(300), avatar: null } });
    await cb("?code=x&state=s", "oauth_state=s");
    assert.equal(env.DB.raw.prepare("SELECT nome FROM usuarios WHERE id='5'").get().nome.length, 100);
  });
  test("callback: tentativa de SQL injection no code/state/perfil não quebra o banco", async () => {
    mockDiscord({ perfil: { id: "7", username: "x'); DROP TABLE usuarios;--", avatar: null } });
    const r = await cb("?code=%27%3B%20DROP%20TABLE%20usuarios%3B--&state=s", "oauth_state=s");
    assert.equal(r.status, 302);
    assert.equal(env.DB.raw.prepare("SELECT nome FROM usuarios WHERE id='7'").get().nome, "x'); DROP TABLE usuarios;--");
  });
  test("logout: apaga sessão no D1, cookie Max-Age=0, idempotente", async () => {
    const u = await usuario();
    let r = await chamar(logoutR, "POST", "/api/auth/logout", { cookie: u.cookie });
    assert.equal(r.status, 200); assert.deepEqual(await lerJson(r), { ok: true });
    assert.match(r.headers.get("Set-Cookie"), /^sid=;.*Max-Age=0/);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM sessoes").get().n, 0);
    assert.equal((await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie })).status, 401);
    r = await chamar(logoutR, "POST", "/api/auth/logout");
    assert.equal(r.status, 200); assert.deepEqual(await lerJson(r), { ok: true });
  });
});

describe("POST /api/game/new", { skip: !temSqlite }, () => {
  test("sem cookie -> 401 NAO_AUTENTICADO", async () => {
    const r = await chamar(newR, "POST", "/api/game/new", { corpo: { dificuldade: "facil" } });
    assert.equal(r.status, 401); assert.equal((await lerJson(r)).codigo, "NAO_AUTENTICADO");
  });
  test("presets -> 201 com tabuleiro oculto, iniciado false e sem minas no D1", async () => {
    const u = await usuario();
    for (const [d, l, c, m] of [["facil", 9, 9, 10], ["medio", 16, 16, 40], ["dificil", 16, 30, 99]]) {
      const r = await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, corpo: { dificuldade: d } });
      assert.equal(r.status, 201);
      assert.equal(r.headers.get("Cache-Control"), "no-store");
      const { jogo } = await lerJson(r);
      assert.deepEqual([jogo.linhas, jogo.colunas, jogo.minas], [l, c, m]);
      assert.equal(jogo.status, "ativo"); assert.equal(jogo.iniciado, false); assert.equal(jogo.decorridoMs, 0);
      assert.equal(jogo.bandeirasRestantes, m);
      assert.equal(jogo.celulas.length, l * c); assert.ok(jogo.celulas.every((v) => v === -1));
      assert.equal(mina(jogo.id), null);
      assert.match(jogo.id, /^[0-9a-f-]{36}$/);
    }
  });
  test("config personalizada válida", async () => {
    const u = await usuario();
    const r = await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, corpo: { linhas: 5, colunas: 40, minas: 191 } });
    assert.equal(r.status, 201);
  });
  test("configs inválidas -> 400 CONFIG_INVALIDA", async () => {
    const u = await usuario();
    const ruins = [{}, { dificuldade: "xyz" }, { linhas: 4, colunas: 9, minas: 3 }, { linhas: 9, colunas: 9, minas: 73 }, { linhas: 9, colunas: 9, minas: 0 },
      { linhas: "9", colunas: 9, minas: 5 }, { linhas: 9.5, colunas: 9, minas: 5 }, { linhas: 31, colunas: 9, minas: 5 }, { linhas: null, colunas: null, minas: null },
      { linhas: 9, colunas: 9, minas: 1e9 }, { dificuldade: 5 }];
    for (const c of ruins) {
      const r = await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, corpo: c });
      assert.equal(r.status, 400, JSON.stringify(c)); assert.equal((await lerJson(r)).codigo, "CONFIG_INVALIDA");
    }
    for (const bruto of ["não é json", "[]", "null", "123", '"x"', ""]) {
      const r = await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, bruto });
      assert.equal(r.status, 400, bruto); assert.equal((await lerJson(r)).codigo, "CONFIG_INVALIDA");
    }
  });
  // BUG-1: preset herdado de Object.prototype
  test("dificuldade '__proto__'/'toString' deve ser 400 e não 500 (BUG-1)", async () => {
    const u = await usuario();
    for (const d of ["__proto__", "toString", "constructor"]) {
      const r = await chamar(newR, "POST", "/api/game/new", { cookie: u.cookie, corpo: { dificuldade: d } });
      assert.equal(r.status, 400, `dificuldade=${d} -> status ${r.status}`);
    }
  });
  test("nova partida abandona a ativa anterior e mantém só uma partida do usuário", async () => {
    const u = await usuario();
    const a = await novo(u); const b = await novo(u);
    assert.notEqual(a.id, b.id);
    const rows = env.DB.raw.prepare("SELECT id FROM jogos").all();
    assert.deepEqual(rows.map((r) => r.id), [b.id]);
    assert.equal((await reveal(u, a.id, 0, 0)).status, 404);
  });
  test("nova partida de um usuário não apaga a de outro", async () => {
    const u1 = await usuario("111"); const u2 = await usuario("112", "Bob");
    await novo(u1); await novo(u2);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM jogos").get().n, 2);
  });
});

describe("GET /api/game/current", { skip: !temSqlite }, () => {
  test("401 sem login; null sem jogo; retoma ativo", async () => {
    assert.equal((await chamar(curR, "GET", "/api/game/current")).status, 401);
    const u = await usuario();
    assert.deepEqual(await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie })), { jogo: null });
    const j = await novo(u);
    const r = await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie }));
    assert.equal(r.jogo.id, j.id);
  });
  test("não vaza minas no jogo ativo (mesmo após jogadas)", async () => {
    const u = await usuario();
    const j = await novo(u);
    await reveal(u, j.id, 4, 4);
    const res = await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie });
    const txt = await res.text();
    assert.ok(!/minas_mapa|minasReveladas|explodiu/.test(txt), txt.slice(0, 200));
    const jogo = JSON.parse(txt).jogo;
    assert.equal(jogo.iniciado, true);
    const mm = mina(j.id);
    for (let i = 0; i < 81; i++) if (mm[i] === "1") assert.equal(jogo.celulas[i], -1, "mina oculta aparece como oculta");
  });
});

describe("POST /api/game/reveal", { skip: !temSqlite }, () => {
  test("sem login 401; corpo inválido 400; jogo inexistente 404", async () => {
    assert.equal((await chamar(revR, "POST", "/api/game/reveal", { corpo: { jogoId: "x", linha: 0, coluna: 0 } })).status, 401);
    const u = await usuario(); const j = await novo(u);
    const ruins = [{}, { jogoId: j.id }, { jogoId: j.id, linha: 0 }, { jogoId: 5, linha: 0, coluna: 0 }, { jogoId: "", linha: 0, coluna: 0 },
      { jogoId: "a".repeat(65), linha: 0, coluna: 0 }, { jogoId: j.id, linha: "0", coluna: 0 }, { jogoId: j.id, linha: 0, coluna: "0" },
      { jogoId: j.id, linha: 0.5, coluna: 0 }, { jogoId: j.id, linha: 0, coluna: 1.2 }, { jogoId: j.id, linha: null, coluna: 0 },
      { jogoId: j.id, linha: -1, coluna: 0 }, { jogoId: j.id, linha: 0, coluna: -1 }, { jogoId: j.id, linha: 9, coluna: 0 }, { jogoId: j.id, linha: 0, coluna: 9 },
      { jogoId: j.id, linha: 1e20, coluna: 0 }, { jogoId: j.id, linha: true, coluna: 0 }, { jogoId: j.id, linha: [0], coluna: 0 }];
    for (const c of ruins) {
      const r = await chamar(revR, "POST", "/api/game/reveal", { cookie: u.cookie, corpo: c });
      assert.equal(r.status, 400, JSON.stringify(c)); assert.equal((await lerJson(r)).codigo, "REQUISICAO_INVALIDA");
    }
    for (const bruto of ["lixo", "[]", "null", ""]) {
      assert.equal((await chamar(revR, "POST", "/api/game/reveal", { cookie: u.cookie, bruto })).status, 400, bruto);
    }
    const r = await reveal(u, "00000000-0000-0000-0000-000000000000", 0, 0);
    assert.equal(r.status, 404); assert.equal((await lerJson(r)).codigo, "JOGO_NAO_ENCONTRADO");
    // nada foi iniciado pelas requisições inválidas
    assert.equal(mina(j.id), null);
  });
  test("coordenadas inválidas em jogo inexistente: 404 vem antes? (apenas documenta)", async () => {
    const u = await usuario();
    const r = await reveal(u, "nao-existe", -5, 100);
    assert.ok([400, 404].includes(r.status));
  });
  test("jogo de outro usuário -> 404 em reveal, flag; current não mistura", async () => {
    const a = await usuario("111"); const b = await usuario("112", "Bob");
    const j = await novo(a);
    assert.equal((await reveal(b, j.id, 0, 0)).status, 404);
    assert.equal((await flag(b, j.id, 0, 0)).status, 404);
    assert.equal(mina(j.id), null, "jogada de outro usuário não inicia o jogo");
    assert.deepEqual(await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: b.cookie })), { jogo: null });
  });
  test("1ª jogada: inicia relógio, sorteia minas excluindo clique+vizinhos, resposta sem minas", async () => {
    for (let k = 0; k < 40; k++) {
      const u = await usuario("5" + k, "U" + k);
      const j = await novo(u);
      const l = k % 9, c = (k * 4) % 9;
      const res = await reveal(u, j.id, l, c);
      assert.equal(res.status, 200);
      const txt = await res.text();
      assert.ok(!/minas_mapa|minasReveladas|explodiu/.test(txt));
      const body = JSON.parse(txt);
      assert.equal(body.jogo.status, "ativo"); assert.equal(body.jogo.iniciado, true);
      assert.ok(body.mudancas.length >= 1);
      assert.ok(body.mudancas.every((m) => Number.isInteger(m.linha) && Number.isInteger(m.coluna) && m.valor >= 0 && m.valor <= 8));
      const mm = mina(j.id);
      assert.equal([...mm].filter((x) => x === "1").length, 10);
      const idx = l * 9 + c;
      assert.equal(mm[idx], "0");
      for (const v of vizinhosDe(idx, 9, 9)) assert.equal(mm[v], "0");
      // clique no 1º lance com valor 0 -> cascata coerente com celulas
      const abertas = body.jogo.celulas.map((v, i) => (v >= 0 ? i : -1)).filter((i) => i >= 0);
      assert.equal(abertas.length, body.mudancas.length);
      assert.equal(body.jogo.celulas[idx], 0);
    }
  });
  test("relógio é do servidor: decorridoMs cresce desde a 1ª jogada", async () => {
    const u = await usuario(); const j = await novo(u);
    await reveal(u, j.id, 4, 4);
    env.DB.raw.prepare("UPDATE jogos SET iniciado_em = iniciado_em - 5000 WHERE id=?").run(j.id);
    const cur = (await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie }))).jogo;
    assert.ok(cur.decorridoMs >= 5000 && cur.decorridoMs < 8000, String(cur.decorridoMs));
  });
  test("cliente não consegue injetar tempo/campos extras", async () => {
    const u = await usuario(); const j = await novo(u);
    const r = await chamar(revR, "POST", "/api/game/reveal", { cookie: u.cookie, corpo: { jogoId: j.id, linha: 4, coluna: 4, tempoMs: 1, minas_mapa: "0".repeat(81), status: "venceu" } });
    assert.equal(r.status, 200);
    const mm = mina(j.id);
    assert.equal([...mm].filter((x) => x === "1").length, 10);
    assert.equal((await lerJson(r)).jogo.status, "ativo");
  });
  test("célula já aberta ou com bandeira: 200 sem mudanças", async () => {
    const u = await usuario(); const j = await novo(u);
    await reveal(u, j.id, 4, 4);
    const r = await lerJson(await reveal(u, j.id, 4, 4));
    assert.deepEqual(r.mudancas, []);
    const mm = mina(j.id);
    const oculta = [...mm].findIndex((ch, i) => ch === "0" && r.jogo.celulas[i] === -1);
    const { linha, coluna } = linCol(oculta, 9);
    await flag(u, j.id, linha, coluna);
    const r2 = await lerJson(await reveal(u, j.id, linha, coluna));
    assert.deepEqual(r2.mudancas, []);
    assert.equal(r2.jogo.celulas[oculta], -2);
    // bandeira em mina: clique não explode
    const m = [...mm].findIndex((ch) => ch === "1");
    const p = linCol(m, 9);
    await flag(u, j.id, p.linha, p.coluna);
    const r3 = await lerJson(await reveal(u, j.id, p.linha, p.coluna));
    assert.equal(r3.jogo.status, "ativo");
  });
  test("pisar em mina -> perdeu, explodiu e minasReveladas; depois 409 JOGO_ENCERRADO", async () => {
    const u = await usuario(); const j = await novo(u);
    await reveal(u, j.id, 4, 4);
    const mm = mina(j.id); const m = [...mm].findIndex((ch) => ch === "1");
    const p = linCol(m, 9);
    const res = await reveal(u, j.id, p.linha, p.coluna);
    assert.equal(res.status, 200);
    const b = await lerJson(res);
    assert.equal(b.jogo.status, "perdeu"); assert.deepEqual(b.mudancas, []);
    assert.equal(b.jogo.explodiu, m);
    assert.deepEqual(b.jogo.minasReveladas, [...mm].map((ch, i) => (ch === "1" ? i : -1)).filter((i) => i >= 0));
    assert.equal(b.jogo.tempoFinalMs, undefined); assert.equal(b.jogo.recorde, undefined);
    for (const f of [reveal, flag]) {
      const r = await f(u, j.id, 0, 0);
      assert.equal(r.status, 409); assert.equal((await lerJson(r)).codigo, "JOGO_ENCERRADO");
    }
    // current devolve a finalizada
    const cur = (await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie }))).jogo;
    assert.equal(cur.status, "perdeu"); assert.equal(cur.explodiu, m);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM recordes").get().n, 0);
  });
  test("vitória: tempo calculado no servidor, recorde gravado, 409 depois", async () => {
    const u = await usuario(); const j = await novo(u);
    await reveal(u, j.id, 4, 4);
    env.DB.raw.prepare("UPDATE jogos SET iniciado_em = iniciado_em - 12000 WHERE id=?").run(j.id);
    const mm = mina(j.id);
    let ultimo;
    for (let i = 0; i < 81; i++) {
      if (mm[i] === "1") continue;
      const { linha, coluna } = linCol(i, 9);
      const r = await reveal(u, j.id, linha, coluna);
      assert.equal(r.status, 200);
      ultimo = await lerJson(r);
      if (ultimo.jogo.status === "venceu") break;
    }
    assert.equal(ultimo.jogo.status, "venceu");
    assert.ok(ultimo.jogo.tempoFinalMs >= 12000 && ultimo.jogo.tempoFinalMs < 16000, String(ultimo.jogo.tempoFinalMs));
    assert.equal(ultimo.jogo.decorridoMs, ultimo.jogo.tempoFinalMs);
    assert.deepEqual(ultimo.jogo.recorde, { novoRecorde: true, melhorMs: ultimo.jogo.tempoFinalMs, posicao: 1 });
    assert.equal(ultimo.jogo.minasReveladas, undefined);
    const rec = env.DB.raw.prepare("SELECT * FROM recordes").all();
    assert.equal(rec.length, 1); assert.equal(rec[0].config_chave, "9x9x10"); assert.equal(rec[0].tempo_ms, ultimo.jogo.tempoFinalMs);
    const r = await reveal(u, j.id, 0, 0);
    assert.equal(r.status, 409);
    // current mantém recorde
    const cur = (await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie }))).jogo;
    assert.equal(cur.status, "venceu"); assert.equal(cur.tempoFinalMs, ultimo.jogo.tempoFinalMs);
    assert.equal(cur.recorde.novoRecorde, true);
  });
  test("trava otimista: UPDATE com versão antiga -> 409 CONFLITO e estado intacto", async () => {
    const u = await usuario(); const j = await novo(u);
    // intercepta a leitura para simular jogada concorrente entre SELECT e UPDATE
    const prep = env.DB.prepare.bind(env.DB);
    let disparou = false;
    env.DB.prepare = (sql) => {
      const st = prep(sql);
      if (sql.startsWith("UPDATE jogos SET minas_mapa") && !disparou) {
        disparou = true;
        env.DB.raw.prepare("UPDATE jogos SET versao = versao + 1 WHERE id=?").run(j.id);
      }
      return st;
    };
    const r = await reveal(u, j.id, 4, 4);
    assert.equal(r.status, 409); assert.equal((await lerJson(r)).codigo, "CONFLITO");
    assert.equal(mina(j.id), null);
  });
  test("jogadas concorrentes (Promise.all) nunca corrompem o estado", async () => {
    const u = await usuario(); const j = await novo(u);
    const rs = await Promise.all([reveal(u, j.id, 4, 4), reveal(u, j.id, 4, 4), reveal(u, j.id, 0, 0)]);
    for (const r of rs) assert.ok([200, 409].includes(r.status), String(r.status));
    const row = env.DB.raw.prepare("SELECT minas_mapa, estado FROM jogos WHERE id=?").get(j.id);
    assert.equal([...row.minas_mapa].filter((x) => x === "1").length, 10);
  });
});

describe("POST /api/game/flag", { skip: !temSqlite }, () => {
  test("alterna bandeira e contador; célula aberta -> bandeira false sem mudar", async () => {
    const u = await usuario(); const j = await novo(u);
    let r = await flag(u, j.id, 0, 0);
    assert.equal(r.status, 200);
    assert.deepEqual(await lerJson(r), { bandeira: true, bandeirasRestantes: 9, linha: 0, coluna: 0 });
    r = await flag(u, j.id, 0, 0);
    assert.deepEqual(await lerJson(r), { bandeira: false, bandeirasRestantes: 10, linha: 0, coluna: 0 });
    // bandeiras além do nº de minas -> negativo
    for (let c = 0; c < 9; c++) await flag(u, j.id, 0, c);
    for (let c = 0; c < 3; c++) r = await flag(u, j.id, 1, c);
    assert.equal((await lerJson(r)).bandeirasRestantes, -2);
    // aberta
    const j2 = await novo(u);
    await reveal(u, j2.id, 4, 4);
    const cur = (await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie }))).jogo;
    const aberta = cur.celulas.findIndex((v) => v >= 0);
    const p = linCol(aberta, 9);
    const rr = await lerJson(await flag(u, j2.id, p.linha, p.coluna));
    assert.equal(rr.bandeira, false);
    const cur2 = (await lerJson(await chamar(curR, "GET", "/api/game/current", { cookie: u.cookie }))).jogo;
    assert.equal(cur2.celulas[aberta], cur.celulas[aberta]);
  });
  test("bandeira não inicia o jogo/relógio", async () => {
    const u = await usuario(); const j = await novo(u);
    await flag(u, j.id, 0, 0);
    assert.equal(mina(j.id), null);
    assert.equal(env.DB.raw.prepare("SELECT iniciado_em FROM jogos WHERE id=?").get(j.id).iniciado_em, null);
  });
  test("erros: 401, 400 (coordenadas/corpo), 404", async () => {
    assert.equal((await chamar(flagR, "POST", "/api/game/flag", { corpo: {} })).status, 401);
    const u = await usuario(); const j = await novo(u);
    for (const c of [{ jogoId: j.id, linha: -1, coluna: 0 }, { jogoId: j.id, linha: 0, coluna: 99 }, { jogoId: j.id, linha: "a", coluna: 0 }, { jogoId: j.id, linha: 0.1, coluna: 0 }, {}]) {
      assert.equal((await chamar(flagR, "POST", "/api/game/flag", { cookie: u.cookie, corpo: c })).status, 400, JSON.stringify(c));
    }
    assert.equal((await chamar(flagR, "POST", "/api/game/flag", { cookie: u.cookie, bruto: "{" })).status, 400);
    assert.equal((await flag(u, "naoexiste", 0, 0)).status, 404);
  });
});

describe("leaderboard e recordes", { skip: !temSqlite }, () => {
  async function vencer(u, config = { dificuldade: "facil" }, ms = 1000) {
    const j = await novo(u, config);
    await reveal(u, j.id, Math.floor(j.linhas / 2), Math.floor(j.colunas / 2));
    env.DB.raw.prepare("UPDATE jogos SET iniciado_em = ? WHERE id=?").run(Date.now() - ms, j.id);
    const mm = mina(j.id);
    let ult;
    for (let i = 0; i < mm.length; i++) {
      if (mm[i] === "1") continue;
      ult = await lerJson(await reveal(u, j.id, Math.floor(i / j.colunas), i % j.colunas));
      if (ult.jogo.status === "venceu") break;
    }
    return ult.jogo;
  }
  test("público, vazio e validação de config", async () => {
    let r = await chamar(lbR, "GET", "/api/leaderboard?dificuldade=facil");
    assert.equal(r.status, 200);
    assert.deepEqual(await lerJson(r), { config: { linhas: 9, colunas: 9, minas: 10, chave: "9x9x10" }, recordes: [] });
    r = await chamar(lbR, "GET", "/api/leaderboard?linhas=5&colunas=5&minas=3");
    assert.equal((await lerJson(r)).config.chave, "5x5x3");
    for (const q of ["", "?dificuldade=xx", "?linhas=5&colunas=5", "?linhas=5&colunas=5&minas=99", "?linhas=a&colunas=5&minas=3", "?linhas=5.5&colunas=5&minas=3",
      "?linhas=-5&colunas=5&minas=3", "?linhas=5&colunas=5&minas=3%20OR%201"]) {
      const rr = await chamar(lbR, "GET", "/api/leaderboard" + q);
      assert.equal(rr.status, 400, q); assert.equal((await lerJson(rr)).codigo, "CONFIG_INVALIDA");
    }
  });
  test("leaderboard?dificuldade=__proto__ deve ser 400 (BUG-1)", async () => {
    const r = await chamar(lbR, "GET", "/api/leaderboard?dificuldade=__proto__");
    assert.equal(r.status, 400, `status ${r.status}: ${await r.text()}`);
  });
  test("ordenado por tempo, um por jogador, só melhora o recorde", async () => {
    const a = await usuario("111", "Ana", "h1"); const b = await usuario("112", "Bob"); const c = await usuario("113", "Cat");
    const va = await vencer(a, undefined, 30000);
    assert.equal(va.recorde.novoRecorde, true); assert.equal(va.recorde.posicao, 1);
    const vb = await vencer(b, undefined, 10000);
    assert.equal(vb.recorde.posicao, 1);
    const vc = await vencer(c, undefined, 20000);
    assert.equal(vc.recorde.posicao, 2);
    // Ana joga de novo, pior: não substitui
    const pior = await vencer(a, undefined, 60000);
    assert.equal(pior.recorde.novoRecorde, false);
    assert.equal(pior.recorde.melhorMs, va.tempoFinalMs);
    assert.equal(pior.recorde.posicao, 3);
    // Ana joga de novo, melhor: substitui
    const melhor = await vencer(a, undefined, 5000);
    assert.equal(melhor.recorde.novoRecorde, true); assert.equal(melhor.recorde.posicao, 1);
    const r = await lerJson(await chamar(lbR, "GET", "/api/leaderboard?dificuldade=facil"));
    assert.deepEqual(r.recordes.map((x) => x.usuario.nome), ["Ana", "Bob", "Cat"]);
    assert.deepEqual(r.recordes.map((x) => x.posicao), [1, 2, 3]);
    const t = r.recordes.map((x) => x.tempoMs);
    assert.deepEqual([...t].sort((x, y) => x - y), t);
    assert.equal(r.recordes[0].usuario.avatarUrl.startsWith("https://cdn.discordapp.com/"), true);
    assert.ok(Number.isInteger(r.recordes[0].em));
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM recordes").get().n, 3);
    assert.ok(!JSON.stringify(r).includes("token"));
  });
  test("recordes separados por configuração", async () => {
    const a = await usuario();
    await vencer(a, { dificuldade: "facil" }, 1000);
    await vencer(a, { linhas: 5, colunas: 5, minas: 3 }, 1000);
    assert.equal((await lerJson(await chamar(lbR, "GET", "/api/leaderboard?dificuldade=facil"))).recordes.length, 1);
    assert.equal((await lerJson(await chamar(lbR, "GET", "/api/leaderboard?linhas=5&colunas=5&minas=3"))).recordes.length, 1);
    assert.equal((await lerJson(await chamar(lbR, "GET", "/api/leaderboard?dificuldade=medio"))).recordes.length, 0);
  });
  test("limite de 20 no top", async () => {
    const agora = Date.now();
    for (let i = 0; i < 25; i++) {
      env.DB.raw.prepare("INSERT INTO usuarios VALUES (?,?,?,?,?)").run("9" + i, "J" + i, null, agora, agora);
      env.DB.raw.prepare("INSERT INTO recordes VALUES (?,?,?,?,?,?,?,?)").run("9" + i, "9x9x10", 9, 9, 10, 1000 + i, null, agora + i);
    }
    const r = await lerJson(await chamar(lbR, "GET", "/api/leaderboard?dificuldade=facil"));
    assert.equal(r.recordes.length, 20); assert.equal(r.recordes[19].tempoMs, 1019);
  });
  test("desempate: mesmo tempo -> quem alcançou primeiro", async () => {
    const agora = Date.now();
    for (const [id, em] of [["1", agora + 50], ["2", agora + 10]]) {
      env.DB.raw.prepare("INSERT INTO usuarios VALUES (?,?,?,?,?)").run(id, "N" + id, null, agora, agora);
      env.DB.raw.prepare("INSERT INTO recordes VALUES (?,?,?,?,?,?,?,?)").run(id, "9x9x10", 9, 9, 10, 5000, null, em);
    }
    const r = await lerJson(await chamar(lbR, "GET", "/api/leaderboard?dificuldade=facil"));
    assert.deepEqual(r.recordes.map((x) => x.usuario.id), ["2", "1"]);
  });
});

describe("segurança do código (leitura estática)", () => {
  test("toda query em src/ e functions/ usa bind (sem concatenação de dados)", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const raiz = join(import.meta.dirname, "..");
    const arqs = [];
    const andar = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? andar(p) : p.endsWith(".js") && arqs.push(p); } };
    andar(join(raiz, "src")); andar(join(raiz, "functions"));
    for (const f of arqs) {
      const t = readFileSync(f, "utf8");
      for (const m of t.matchAll(/\.prepare\(\s*([`"'])([\s\S]*?)\1\s*\)/g)) {
        assert.ok(!/\$\{(?!COLUNAS_JOGO)/.test(m[2]), `${f}: interpolação em SQL: ${m[2].slice(0, 60)}`);
      }
      assert.ok(!/\.exec\(/.test(t), `${f}: uso de exec`);
      assert.ok(!/\.prepare\(\s*[^`"'\s]/.test(t), `${f}: prepare com argumento não literal`);
    }
  });
  test("cookies: sid e oauth_state sempre HttpOnly", async () => {
    const { montarCookie } = await import("../src/http.js");
    const req = new Request("https://x.com/");
    assert.match(montarCookie("sid", "v", { request: req, maxAge: 5 }), /HttpOnly/);
    assert.ok(!/Secure/.test(montarCookie("sid", "v", { request: new Request("http://localhost/") })));
  });
});
