import { WORDS } from './words.js';

export const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), {
  status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h }
});
// Dia de jogo em horário de Brasília (UTC-3, sem horário de verão).
export const today = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export function cookie(req, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? m[1] : null;
}
export async function getUser(req, env) {
  const t = cookie(req, '__Host-session');
  if (!t) return null;
  return env.DB.prepare(
    'SELECT u.id, u.name, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(await sha(t), Date.now()).first();
}
// Sorteio da palavra do dia: hash(segredo + data) escolhe o índice. O segredo (WORD_SALT) fica no Cloudflare.
export async function dailyWord(env, day = today()) {
  if (!env.WORD_SALT) throw new Error('WORD_SALT não configurado no Cloudflare.');
  const h = await sha(env.WORD_SALT + day);
  return WORDS[parseInt(h.slice(0, 8), 16) % WORDS.length];
}
// Avalia a tentativa tratando letras repetidas corretamente.
export function evaluate(guess, answer) {
  const r = Array(5).fill('absent'), left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) r[i] = 'correct';
    else left[answer[i]] = (left[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (r[i] === 'absent' && left[guess[i]] > 0) { r[i] = 'present'; left[guess[i]]--; }
  }
  return r;
}
// rows: jogos terminados ('won'/'lost') em ordem crescente de dia.
export function calcStats(rows, t = today()) {
  const dist = [0, 0, 0, 0, 0, 0];
  let won = 0, best = 0, run = 0, prev = null;
  for (const g of rows) {
    if (g.status === 'won') {
      won++; dist[g.attempts - 1]++;
      run = prev && Date.parse(g.day) - Date.parse(prev) === 864e5 ? run + 1 : 1;
      best = Math.max(best, run); prev = g.day;
    } else { run = 0; prev = null; }
  }
  const y = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  return { played: rows.length, won, streak: prev === t || prev === y ? run : 0, best, dist };
}
export async function stats(env, uid) {
  const { results } = await env.DB.prepare(
    "SELECT day, status, attempts FROM games WHERE user_id = ? AND status IN ('won','lost') ORDER BY day"
  ).bind(uid).all();
  return calcStats(results);
}
