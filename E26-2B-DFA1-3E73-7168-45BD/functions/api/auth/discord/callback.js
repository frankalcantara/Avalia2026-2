import { criarSessao } from "../../../_shared/session.js";

/** /api/auth/discord/callback: troca o code pelo token, lê o perfil (@me), grava no D1 e cria sessão assinada. */
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const volta = (motivo) => Response.redirect(new URL("/?auth_error=" + encodeURIComponent(motivo), url.origin).href, 302);

  if (error || !code) return volta(error || "missing_code");
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.SESSION_SECRET) {
    return Response.json({ ok: false, error: "missing_credentials", message: "Defina DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET e SESSION_SECRET nas variáveis do Cloudflare Pages." }, { status: 500 });
  }

  try {
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: new URL("/api/auth/discord/callback", url.origin).href,
      }),
    });
    if (!tokenRes.ok) return volta("token_exchange_failed");

    const { access_token } = await tokenRes.json();
    const userRes = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${access_token}` } });
    if (!userRes.ok) return volta("fetch_user_failed");

    const du = await userRes.json();
    const userId = du.id;
    const username = du.global_name || du.username;
    const avatar = du.avatar ? `https://cdn.discordapp.com/avatars/${userId}/${du.avatar}.png` : "https://cdn.discordapp.com/embed/avatars/0.png";

    await env.DB.prepare(
      "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP"
    ).bind(userId, username, avatar).run();

    const sessao = await criarSessao({ userId, username, avatar }, env.SESSION_SECRET);
    return new Response(null, {
      status: 302,
      headers: { Location: "/?login=success", "Set-Cookie": `discord_session=${sessao}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400; Secure` },
    });
  } catch {
    return volta("exception");
  }
}
