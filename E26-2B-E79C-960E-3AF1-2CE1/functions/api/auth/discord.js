/**
 * /api/auth/discord | inicia o login OAuth2 do Discord (scope identify).
 * Gera um "state" aleatorio, guarda num cookie HttpOnly e valida no callback (anti-CSRF de login).
 */
import { STATE_COOKIE, buildCookie, json, randomToken, secretIsConfigured } from "../../_lib/session.js";

export async function onRequestGet(contexto) {
  const { request, env } = contexto;
  const url = new URL(request.url);

  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !secretIsConfigured(env)) {
    return json({
      configured: false,
      message: "Defina DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET e SESSION_SECRET nos segredos do Cloudflare Pages.",
    }, 503);
  }

  const codigoState = randomToken();
  const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;
  const enderecoDiscord = new URL("https://discord.com/api/oauth2/authorize");
  enderecoDiscord.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  enderecoDiscord.searchParams.set("redirect_uri", redirectUri);
  enderecoDiscord.searchParams.set("response_type", "code");
  enderecoDiscord.searchParams.set("scope", "identify");
  enderecoDiscord.searchParams.set("state", codigoState);

  return new Response(null, {
    status: 302,
    headers: {
      Location: enderecoDiscord.href,
      "Set-Cookie": buildCookie(STATE_COOKIE, codigoState, { maxAge: 600, path: "/api/auth" }),
      "Cache-Control": "no-store",
    },
  });
}