import { getUser, json, isValidDate, dayNum } from "../../lib/auth.js";

// Calcula as métricas de um hábito a partir da lista de datas cumpridas
function calcular(datas, hoje, mes) {
  const dias = [...new Set(datas)].map(dayNum).sort((a, b) => a - b);

  // Streak máximo: maior sequência de dias consecutivos
  let maxStreak = 0, seq = 0, anterior = null;
  for (const d of dias) {
    seq = anterior !== null && d === anterior + 1 ? seq + 1 : 1;
    if (seq > maxStreak) maxStreak = seq;
    anterior = d;
  }

  // Streak atual: conta para trás a partir de hoje
  // (se hoje ainda não foi marcado, a contagem começa por ontem)
  const conjunto = new Set(dias);
  let d = dayNum(hoje);
  if (!conjunto.has(d)) d -= 1;
  let atual = 0;
  while (conjunto.has(d)) { atual++; d--; }

  // Taxa mensal: dias cumpridos no mês / dias do mês
  const [ano, mm] = mes.split("-").map(Number);
  const diasNoMes = new Date(Date.UTC(ano, mm, 0)).getUTCDate();
  const feitos = datas.filter((x) => x.startsWith(mes + "-")).length;
  const taxa = Math.round((feitos / diasNoMes) * 1000) / 10;

  return { maxStreak, currentStreak: atual, monthRate: taxa };
}

// GET /api/stats?month=2026-12&today=2026-12-06
// O navegador envia "today" porque o servidor trabalha em UTC e o dia local pode ser outro.
export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "não autenticado" }, 401);

  const q = new URL(request.url).searchParams;
  const month = q.get("month");
  const today = q.get("today");
  if (!/^\d{4}-\d{2}$/.test(month || "") || !isValidDate(today)) {
    return json({ error: "parâmetros inválidos" }, 400);
  }

  const habits = (await env.DB.prepare("SELECT id FROM habits WHERE user_id = ?")
    .bind(user.id).all()).results;
  const comps = (await env.DB.prepare(
    `SELECT c.habit_id, c.date FROM completions c
       JOIN habits h ON h.id = c.habit_id WHERE h.user_id = ?`
  ).bind(user.id).all()).results;

  const saida = {};
  for (const h of habits) {
    const datas = comps.filter((c) => c.habit_id === h.id).map((c) => c.date);
    saida[h.id] = calcular(datas, today, month);
  }
  return json(saida);
}
