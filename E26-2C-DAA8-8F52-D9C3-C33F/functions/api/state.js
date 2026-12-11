import { json, getUser, today, dailyWord, stats } from '../lib/util.js';
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'Faça login com o Discord.' }, 401);
  const day = today();
  const rows = (await env.DB.prepare('SELECT word, result FROM guesses WHERE user_id = ? AND day = ? ORDER BY n').bind(u.id, day).all()).results;
  const game = await env.DB.prepare('SELECT status FROM games WHERE user_id = ? AND day = ?').bind(u.id, day).first();
  const status = game ? game.status : 'playing';
  const body = { user: u, day, status, guesses: rows.map(r => ({ word: r.word, result: JSON.parse(r.result) })), stats: await stats(env, u.id) };
  if (status === 'lost') body.answer = await dailyWord(env); // só revela quando o jogo acabou
  return json(body);
}
