import { json, lerSessao } from "../_shared/session.js";

const HORA_MIN = 8;   // primeiro horário: 08:00
const HORA_MAX = 22;  // último horário começa às 21:00
const LIMITE_DIA = 2; // máximo de horas ativas por estudante por dia

// Data e hora atuais em Brasília (o servidor roda em UTC)
function agoraSP() {
  const [data, hora] = new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).split(" ");
  return { data, hora: Number(hora.slice(0, 2)) };
}
function dataValida(d) {
  try { return /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d; } catch { return false; }
}

export async function onRequestGet({ request, env }) {
  const s = await lerSessao(request, env);
  if (!s) return json({ erro: "Faça login com o Discord." }, 401);
  const data = new URL(request.url).searchParams.get("data") || "";
  if (!dataValida(data)) return json({ erro: "Data inválida." }, 400);
  const { results } = await env.DB.prepare(
    "SELECT r.id, r.sala_id, r.hora_inicio, r.user_id, u.username FROM reservas r LEFT JOIN discord_users u ON u.user_id = r.user_id WHERE r.data = ?"
  ).bind(data).all();
  return json({ reservas: results.map((r) => ({ id: r.id, sala_id: r.sala_id, hora_inicio: r.hora_inicio, username: r.username, minha: r.user_id === s.userId })) });
}

export async function onRequestPost({ request, env }) {
  const s = await lerSessao(request, env);
  if (!s) return json({ erro: "Faça login com o Discord." }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ erro: "JSON inválido." }, 400); }
  const salaId = Number(b.salaId), hora = Number(b.hora), data = String(b.data || "");
  if (!Number.isInteger(salaId) || !Number.isInteger(hora) || hora < HORA_MIN || hora >= HORA_MAX || !dataValida(data)) {
    return json({ erro: "Dados da reserva inválidos." }, 400);
  }
  // Regra 1: não reservar horário passado
  const agora = agoraSP();
  if (data < agora.data || (data === agora.data && hora <= agora.hora)) {
    return json({ erro: "Não é possível reservar horários passados." }, 422);
  }
  if (!(await env.DB.prepare("SELECT 1 FROM salas WHERE id = ?").bind(salaId).first())) return json({ erro: "Sala inexistente." }, 404);
  try {
    // Regra 3 (limite diário) aplicada dentro do próprio INSERT, de forma atômica
    const r = await env.DB.prepare(
      "INSERT INTO reservas (sala_id, user_id, data, hora_inicio) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM reservas WHERE user_id = ?2 AND data = ?3) < ?5"
    ).bind(salaId, s.userId, data, hora, LIMITE_DIA).run();
    if (!r.meta.changes) return json({ erro: "Limite de 2 horas de reserva por dia atingido." }, 422);
  } catch (e) {
    // Regra 2: UNIQUE (sala_id, data, hora_inicio) bloqueia sobreposição
    if (String(e.message).includes("UNIQUE")) return json({ erro: "Horário já reservado nesta sala." }, 409);
    return json({ erro: "Erro ao reservar." }, 500);
  }
  return json({ ok: true }, 201);
}

export async function onRequestDelete({ request, env }) {
  const s = await lerSessao(request, env);
  if (!s) return json({ erro: "Faça login com o Discord." }, 401);
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return json({ erro: "Reserva inválida." }, 400);
  const r = await env.DB.prepare("DELETE FROM reservas WHERE id = ? AND user_id = ?").bind(id, s.userId).run();
  return r.meta.changes ? json({ ok: true }) : json({ erro: "Reserva não encontrada." }, 404);
}
