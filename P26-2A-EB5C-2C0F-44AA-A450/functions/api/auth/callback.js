import { signSession } from "../../_auth.js";
export async function onRequestGet({ request, env }) {
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return new Response("Sem code", { status: 400 });
  const r = env.DISCORD_REDIRECT_URI || (new URL(request.url).origin + "/api/auth/callback");
  const tr = await fetch("https://discord.com/api/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: r }) });
  if (!tr.ok) return new Response("Erro token", { status: 401 });
  const td = await tr.json();
  const ur = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: "Bearer " + td.access_token } });
  if (!ur.ok) return new Response("Erro user", { status: 401 });
  const du = await ur.json();
  const name = du.global_name || du.username || "Jogador";
  const av = du.avatar ? ("https://cdn.discordapp.com/avatars/" + du.id + "/" + du.avatar + ".png") : "";
  await env.DB.prepare("INSERT INTO users (discord_id, username, avatar) VALUES (?, ?, ?) ON CONFLICT(discord_id) DO UPDATE SET username=excluded.username, avatar=excluded.avatar").bind(du.id, name, av).run();
  const ck = await signSession(env.JWT_SECRET || "dev-secret", { discord_id: du.id, username: name, avatar: av });
  return new Response(null, { status: 302, headers: { Location: "/", "Set-Cookie": "sudoku_session=" + encodeURIComponent(ck) + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800" } });
}
