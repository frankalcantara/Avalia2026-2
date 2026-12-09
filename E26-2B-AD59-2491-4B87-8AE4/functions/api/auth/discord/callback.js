/**
 * /api/auth/discord/callback — o Discord devolve o usuário para cá.
 * Confere o state, troca o code pelo token, lê o perfil, grava no D1 e cria a sessão.
 */
import { readCookie } from "../../../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const salvo = readCookie(request, "oauth_state");

  const voltar = (motivo) =>
    new Response(null, { status: 302, headers: { Location: "/?auth_error=" + encodeURIComponent(motivo) } });

  if (error || !code) return voltar(error || "missing_code");
  if (!state || state !== salvo) return voltar("state_invalido");
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) return voltar("missing_credentials");

  const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;

  try {
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenRes.ok) return voltar("token_exchange_failed");
    const { access_token } = await tokenRes.json();

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!userRes.ok) return voltar("fetch_user_failed");
    const du = await userRes.json();

    const userId = du.id;
    const username = du.global_name || du.username;
    const avatar = du.avatar
      ? `https://cdn.discordapp.com/avatars/${userId}/${du.avatar}.png`
      : "https://cdn.discordapp.com/embed/avatars/0.png";

    await env.DB.prepare(
      `INSERT INTO discord_users (user_id, username, avatar, updated_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP`
    ).bind(userId, username, avatar).run();

    // Sessão de 7 dias com token aleatório de 64 caracteres hexadecimais
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(token, userId, Date.now() + 7 * 86400000).run();

    const headers = new Headers({ Location: "/" });
    headers.append("Set-Cookie", `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure`);
    headers.append("Set-Cookie", "oauth_state=; Path=/; Max-Age=0");
    return new Response(null, { status: 302, headers });
  } catch (err) {
    return voltar("exception");
  }
}
