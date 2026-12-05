// Cookies, token de sessão, hash SHA-256 e usuário atual (docs/CONTRATO.md, seções 2 e 4).

import { ErroApi, bancoDeDados } from './http.js';

export const COOKIE_SESSAO = 'ap_session';
export const COOKIE_STATE = 'ap_oauth_state';
export const VALIDADE_SESSAO_MS = 7 * 24 * 60 * 60 * 1000;
export const VALIDADE_STATE_SEGUNDOS = 10 * 60;

const TOKEN_VALIDO = /^[A-Za-z0-9_-]{43}$/; // 32 bytes em base64url, sem preenchimento.
const AVATAR_VALIDO = /^[A-Za-z0-9_]{1,64}$/;

export function agora() {
  return new Date().toISOString();
}

/** Codifica bytes em base64url (sem "="). */
export function base64url(bytes) {
  let texto = '';
  for (const b of bytes) texto += String.fromCharCode(b);
  return btoa(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 32 bytes aleatórios em base64url (token de sessão e state do OAuth). */
export function gerarTokenAleatorio() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** SHA-256 em hexadecimal do token. */
export async function hashToken(token) {
  const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(token)));
  return Array.from(new Uint8Array(resumo), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparação de textos em tempo constante (em relação ao conteúdo). */
export function compararConstante(a, b) {
  const x = String(a);
  const y = String(b);
  let diferenca = x.length ^ y.length;
  const tamanho = Math.max(x.length, y.length);
  for (let i = 0; i < tamanho; i += 1) {
    diferenca |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diferenca === 0;
}

/** Lê o valor de um cookie da requisição, ou null. */
export function lerCookie(request, nome) {
  const cabecalho = request.headers.get('Cookie');
  if (!cabecalho) return null;
  for (const par of cabecalho.split(';')) {
    const indice = par.indexOf('=');
    if (indice < 0) continue;
    if (par.slice(0, indice).trim() === nome) return par.slice(indice + 1).trim();
  }
  return null;
}

export function cookieSessao(token) {
  return `${COOKIE_SESSAO}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${VALIDADE_SESSAO_MS / 1000}`;
}

export function cookieSessaoApagado() {
  return `${COOKIE_SESSAO}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function cookieState(state) {
  return `${COOKIE_STATE}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=${VALIDADE_STATE_SEGUNDOS}`;
}

export function cookieStateApagado() {
  return `${COOKIE_STATE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=0`;
}

/** Upsert do usuário do Discord (guardamos só id, username, global_name e avatar). */
export async function salvarUsuario(env, { id, username, global_name = null, avatar = null }) {
  const db = bancoDeDados(env);
  const agoraIso = agora();
  await db
    .prepare(
      `INSERT INTO users (id, username, global_name, avatar, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         username = excluded.username,
         global_name = excluded.global_name,
         avatar = excluded.avatar,
         updated_at = excluded.updated_at`,
    )
    .bind(String(id), String(username), global_name ?? null, avatar ?? null, agoraIso, agoraIso)
    .run();
}

/** Cria a sessão (guarda só o hash do token) e devolve o token e o Set-Cookie completo. */
export async function criarSessao(env, userId) {
  const db = bancoDeDados(env);
  const token = gerarTokenAleatorio();
  const tokenHash = await hashToken(token);
  const criada = new Date();
  const expira = new Date(criada.getTime() + VALIDADE_SESSAO_MS);
  await db
    .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, String(userId), criada.toISOString(), expira.toISOString())
    .run();
  return { token, cookie: cookieSessao(token) };
}

/** Usuário da sessão atual ({ id, username, global_name, avatar }) ou null. Sessão vencida é apagada. */
export async function usuarioDaSessao(request, env) {
  const token = lerCookie(request, COOKIE_SESSAO);
  if (!token || !TOKEN_VALIDO.test(token)) return null;
  const db = bancoDeDados(env);
  const tokenHash = await hashToken(token);
  const linha = await db
    .prepare(
      `SELECT s.expires_at AS expires_at, u.id AS id, u.username AS username,
              u.global_name AS global_name, u.avatar AS avatar
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`,
    )
    .bind(tokenHash)
    .first();
  if (!linha) return null;
  if (linha.expires_at <= agora()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return {
    id: linha.id,
    username: linha.username,
    global_name: linha.global_name ?? null,
    avatar: linha.avatar ?? null,
  };
}

/** Exige sessão válida: devolve o usuário ou falha com 401. */
export async function exigirSessao(request, env) {
  const usuario = await usuarioDaSessao(request, env);
  if (!usuario) throw new ErroApi(401, 'SEM_SESSAO', 'É preciso entrar com o Discord para continuar.');
  return usuario;
}

/** Apaga do banco a sessão do cookie da requisição (se existir). */
export async function apagarSessaoAtual(request, env) {
  const token = lerCookie(request, COOKIE_SESSAO);
  if (!token || !TOKEN_VALIDO.test(token)) return;
  const db = bancoDeDados(env);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hashToken(token)).run();
}

/** Remove as sessões vencidas de um usuário. */
export async function limparSessoesVencidas(env, userId) {
  const db = bancoDeDados(env);
  await db
    .prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')
    .bind(String(userId), agora())
    .run();
}

/**
 * Objeto usuário público: { id, nome, avatar_url }.
 * nome = global_name ou "Estudante" + 4 últimos dígitos do id; o username (contato) nunca é usado aqui.
 */
export function usuarioPublico({ id, global_name, avatar }) {
  const avatarUrl =
    avatar && AVATAR_VALIDO.test(avatar)
      ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=64`
      : null;
  const nomeExibicao = typeof global_name === 'string' ? global_name.trim() : '';
  const nome = nomeExibicao || `Estudante ${String(id).slice(-4)}`;
  return { id, nome, avatar_url: avatarUrl };
}
