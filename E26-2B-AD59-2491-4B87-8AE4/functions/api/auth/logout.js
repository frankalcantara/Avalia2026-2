import { readCookie } from "../../../lib/auth.js";

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, "session");
  if (token) {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
  }
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": "session=; Path=/; Max-Age=0" },
  });
}
