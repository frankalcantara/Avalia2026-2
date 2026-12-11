import { json, lerSessao } from "../_shared/session.js";

export async function onRequestGet({ request, env }) {
  const s = await lerSessao(request, env);
  return s ? json({ userId: s.userId, username: s.username, avatar: s.avatar }) : json({ erro: "Não autenticado." }, 401);
}

// Logout: apaga o cookie de sessão
export async function onRequestDelete() {
  return new Response(null, { status: 204, headers: { "Set-Cookie": "discord_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure" } });
}
