// Sessão assinada com HMAC-SHA256 (cookie discord_session = corpo.assinatura)
const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function assinar(dado, segredo) {
  const key = await crypto.subtle.importKey("raw", enc.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(dado))));
}

export async function criarSessao(usuario, segredo) {
  const corpo = b64(enc.encode(JSON.stringify({ ...usuario, exp: Date.now() + 86400000 })));
  return corpo + "." + (await assinar(corpo, segredo));
}

export async function lerSessao(request, env) {
  if (!env.SESSION_SECRET) return null;
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)discord_session=([^;]+)/);
  if (!m) return null;
  const [corpo, sig] = m[1].split(".");
  if (!corpo || !sig || sig !== (await assinar(corpo, env.SESSION_SECRET))) return null;
  try {
    const u = JSON.parse(new TextDecoder().decode(unb64(corpo)));
    return u.exp > Date.now() ? u : null;
  } catch {
    return null;
  }
}

export const json = (dados, status = 200) => Response.json(dados, { status });
