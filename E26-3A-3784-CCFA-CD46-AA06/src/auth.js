// Sessão por cookie HttpOnly (no D1 só o SHA-256 do token) e utilitários do Discord.
import { apagarCookie, erro, lerCookies, montarCookie } from "./http.js";

export const COOKIE_SESSAO = "sid";
export const COOKIE_STATE = "oauth_state";
export const SESSAO_MS = 7 * 24 * 60 * 60 * 1000;
export const STATE_SEGUNDOS = 10 * 60;

export function bytesAleatoriosHex(n = 32) {
  const buf = new Uint8Array(n);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(texto) {
  const dados = new TextEncoder().encode(texto);
  const h = await globalThis.crypto.subtle.digest("SHA-256", dados);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparação em tempo (quase) constante para strings. */
export function iguaisSeguro(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** URL do avatar montada no servidor (avatar próprio ou padrão do Discord). */
export function avatarUrl(id, avatar) {
  if (avatar && /^[A-Za-z0-9_]+$/.test(avatar) && /^\d+$/.test(String(id))) {
    const ext = avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${id}/${avatar}.${ext}`;
  }
  let n = 0;
  try {
    n = Number((BigInt(id) >> 22n) % 6n);
  } catch {
    n = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${n}.png`;
}

export function usuarioPublico(u) {
  return { id: u.id, nome: u.nome, avatarUrl: avatarUrl(u.id, u.avatar) };
}

/** Cria sessão no D1 (só o hash) e devolve o Set-Cookie do `sid`. */
export async function criarSessao(env, request, usuarioId, agora = Date.now()) {
  const token = bytesAleatoriosHex(32);
  const hash = await sha256Hex(token);
  await env.DB.prepare("DELETE FROM sessoes WHERE expira_em < ?1").bind(agora).run();
  await env.DB
    .prepare("INSERT INTO sessoes (token_hash, usuario_id, criada_em, expira_em) VALUES (?1, ?2, ?3, ?4)")
    .bind(hash, usuarioId, agora, agora + SESSAO_MS)
    .run();
  return montarCookie(COOKIE_SESSAO, token, { maxAge: SESSAO_MS / 1000, request });
}

/** Usuário da sessão atual ({id, nome, avatar}) ou null. */
export async function obterUsuario(request, env, agora = Date.now()) {
  const token = lerCookies(request)[COOKIE_SESSAO];
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const hash = await sha256Hex(token);
  const u = await env.DB
    .prepare(
      "SELECT u.id AS id, u.nome AS nome, u.avatar AS avatar FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ?1 AND s.expira_em > ?2",
    )
    .bind(hash, agora)
    .first();
  return u || null;
}

/** Exige login: { usuario } ou { resposta } (401 NAO_AUTENTICADO). */
export async function exigirUsuario(request, env) {
  const usuario = await obterUsuario(request, env);
  if (!usuario) return { resposta: erro(401, "NAO_AUTENTICADO", "Faça login com o Discord para jogar.") };
  return { usuario };
}

export async function encerrarSessao(request, env) {
  const token = lerCookies(request)[COOKIE_SESSAO];
  if (token) {
    const hash = await sha256Hex(token);
    await env.DB.prepare("DELETE FROM sessoes WHERE token_hash = ?1").bind(hash).run();
  }
  return apagarCookie(COOKIE_SESSAO, request);
}
