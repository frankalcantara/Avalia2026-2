import { json, getUser, today, dailyWord, evaluate, stats } from '../lib/util.js';
export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'Origem não permitida.' }, 403);
  if (!env.WORD_SALT) return json({ error: 'Servidor sem WORD_SALT configurado.' }, 500);
  const u = await getUser(request, env);
  if (!u) return json({ error: 'Faça login com o Discord.' }, 401);
  let body; try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
  const word = String(body.word || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!/^[A-Z]{5}$/.test(word)) return json({ error: 'Digite uma palavra de 5 letras.' }, 400);
  const day = today();
  // O número de tentativas vem sempre do banco, nunca do navegador.
  const used = (await env.DB.prepare('SELECT COUNT(*) AS c FROM guesses WHERE user_id = ? AND day = ?').bind(u.id, day).first()).c;
  const game = await env.DB.prepare('SELECT status FROM games WHERE user_id = ? AND day = ?').bind(u.id, day).first();
  if ((game && game.status !== 'playing') || used >= 6) return json({ error: 'O jogo de hoje já terminou.' }, 409);
  const answer = await dailyWord(env);
  const result = evaluate(word, answer), n = used + 1;
  const status = word === answer ? 'won' : n >= 6 ? 'lost' : 'playing';
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO guesses(user_id,day,n,word,result) VALUES(?,?,?,?,?)').bind(u.id, day, n, word, JSON.stringify(result)),
      env.DB.prepare('INSERT INTO games(user_id,day,status,attempts) VALUES(?,?,?,?) ON CONFLICT(user_id,day) DO UPDATE SET status=excluded.status, attempts=excluded.attempts').bind(u.id, day, status, n)
    ]);
  } catch { return json({ error: 'Tentativa duplicada. Recarregue a página.' }, 409); }
  const out = { result, status, attempts: n, stats: await stats(env, u.id) };
  if (status === 'lost') out.answer = answer;
  return json(out);
}
