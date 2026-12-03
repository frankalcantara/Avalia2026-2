// Helpers HTTP compartilhados pelas Functions (APIs do runtime Workers, sem dependências).

const CABECALHOS_BASE = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
});

/** Resposta JSON com Cache-Control: no-store. `extras` pode conter "Set-Cookie" (string ou array). */
export function json(corpo, status = 200, extras = {}) {
  const headers = new Headers(CABECALHOS_BASE);
  for (const [k, v] of Object.entries(extras)) {
    if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
    else headers.set(k, v);
  }
  return new Response(JSON.stringify(corpo), { status, headers });
}

/** Resposta de erro padronizada: { erro, codigo }. */
export function erro(status, codigo, mensagem, extras = {}) {
  return json({ erro: mensagem, codigo }, status, extras);
}

/** Redirecionamento 302 (aceita cookies em `setCookies`). */
export function redirecionar(url, setCookies = []) {
  const headers = new Headers({ Location: String(url), "Cache-Control": "no-store" });
  for (const c of setCookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

export function lerCookies(request) {
  const cru = request.headers.get("Cookie") || "";
  const out = {};
  for (const parte of cru.split(";")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    const nome = parte.slice(0, i).trim();
    if (!nome || nome in out) continue;
    try {
      out[nome] = decodeURIComponent(parte.slice(i + 1).trim());
    } catch {
      out[nome] = parte.slice(i + 1).trim();
    }
  }
  return out;
}

export function ehHttps(request) {
  return new URL(request.url).protocol === "https:";
}

/** Monta um Set-Cookie. Sempre HttpOnly; Secure quando a requisição é HTTPS. */
export function montarCookie(nome, valor, { maxAge, request, sameSite = "Lax", path = "/" } = {}) {
  let c = `${nome}=${encodeURIComponent(valor)}; Path=${path}; HttpOnly; SameSite=${sameSite}`;
  if (Number.isFinite(maxAge)) c += `; Max-Age=${Math.floor(maxAge)}`;
  if (request && ehHttps(request)) c += "; Secure";
  return c;
}

export function apagarCookie(nome, request) {
  return montarCookie(nome, "", { maxAge: 0, request });
}

/** Lê o corpo JSON; devolve um objeto simples ou null se ausente/inválido. */
export async function lerJson(request) {
  try {
    const v = await request.json();
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Executa o handler e converte exceções inesperadas em 500 sem vazar detalhes. */
export async function comTratamento(fn) {
  try {
    return await fn();
  } catch (e) {
    try {
      console.error("erro interno:", e && e.message ? e.message : e);
    } catch { /* ignora */ }
    return erro(500, "ERRO_INTERNO", "Erro interno do servidor.");
  }
}
