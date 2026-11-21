import { parseCookies, verifySession } from "../_auth.js";
export async function onRequestGet({ request, env }) {
  const s = await verifySession(env.JWT_SECRET || "dev-secret", parseCookies(request).sudoku_session);
  return Response.json({ user: s ? { discord_id: s.discord_id, username: s.username, avatar: s.avatar } : null });
}
