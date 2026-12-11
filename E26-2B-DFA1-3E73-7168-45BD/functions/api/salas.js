import { json, lerSessao } from "../_shared/session.js";

export async function onRequestGet({ request, env }) {
  if (!(await lerSessao(request, env))) return json({ erro: "Faça login com o Discord." }, 401);
  const { results } = await env.DB.prepare("SELECT id, nome, tipo FROM salas ORDER BY id").all();
  return json({ salas: results });
}
