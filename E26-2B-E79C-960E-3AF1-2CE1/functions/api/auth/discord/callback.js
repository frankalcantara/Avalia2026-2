/**
 * /api/auth/discord/callback | conclui o OAuth2: valida o state, troca o code pelo token,
 * le o perfil (@me: id, nome e avatar), grava no D1 e emite o cookie de sessao ASSINADO.
 */
import {
  SESSION_COOKIE, SESSION_TTL_SECONDS, STATE_COOKIE, buildCookie, clearCookie,
  parseCookies, secretIsConfigured, signSession,
} from "../../../_lib/session.js";

function voltar(url, query, cookies = []) {
  const headers = new Headers({ Location: new URL(`/${query}`, url.origin).href, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

export async function onRequestGet(contexto) {
  const { request, env } = contexto;
  const url = new URL(request.url);
  const limparState = clearCookie(STATE_COOKIE, "/api/auth");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const erroDiscord = url.searchParams.get("error");
  if (erroDiscord || !code) return voltar(url, `?auth_error=${encodeURIComponent(erroDiscord || "missing_code")}`, [limparState]);

  const esperado = parseCookies(request.headers.get("Cookie"))[STATE_COOKIE];
  if (!state || !esperado || state !== esperado) return voltar(url, "?auth_error=invalid_state", [limparState]);

  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !secretIsConfigured(env) || !env.DB) {
    return voltar(url, "?auth_error=server_not_configured", [limparState]);
  }

  try {
    const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;
    const respostaToken = await fetch("https://discord.com/api/oauth2/token", {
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
    if (!respostaToken.ok) return voltar(url, "?auth_error=token_exchange_failed", [limparState]);
    const dadosToken = await respostaToken.json();

    const respostaPerfil = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${dadosToken.access_token}` },
    });
    if (!respostaPerfil.ok) return voltar(url, "?auth_error=fetch_user_failed", [limparState]);
    const perfilDiscord = await respostaPerfil.json();

    const userId = String(perfilDiscord.id || "");
    if (!/^[0-9]{1,25}$/.test(userId)) return voltar(url, "?auth_error=invalid_user", [limparState]);
    const username = String(perfilDiscord.global_name || perfilDiscord.username || "").slice(0, 80);
    const avatar = perfilDiscord.avatar
      ? `https://cdn.discordapp.com/avatars/${userId}/${perfilDiscord.avatar}.png`
      : "https://cdn.discordapp.com/embed/avatars/0.png";

    await env.DB.prepare(
      "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) " +
      "ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP"
    ).bind(userId, username, avatar).run();

    const token = await signSession({ uid: userId, name: username, avatar }, env.SESSION_SECRET);
    return voltar(url, "?login=success", [
      buildCookie(SESSION_COOKIE, token, { maxAge: SESSION_TTL_SECONDS }),
      limparState,
    ]);
  } catch {
    return voltar(url, "?auth_error=exception", [limparState]);
  }
}