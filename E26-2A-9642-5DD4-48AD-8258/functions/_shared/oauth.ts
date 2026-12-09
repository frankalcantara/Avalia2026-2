import { cookieValue, expiredCookie, json, setCookie } from "./http";
import { createSession, sessionCookieName, sessionTtlSeconds, signPayload, verifyPayload } from "./auth";
import type { Env } from "./types";

interface DiscordProfile {
  subject: string;
  displayName: string;
  avatarUrl: string | null;
}

const OAUTH_STATE_TTL = 600;
const CALLBACK_PATH = "/api/auth/discord/callback";
const STATE_COOKIE = "__Secure-salao_oauth_discord";

function appRedirect(request: Request, result: string): Response {
  const url = new URL("/", request.url);
  url.searchParams.set("auth", result);
  return new Response(null, {
    status: 302,
    headers: { Location: url.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

export async function beginDiscordOAuth(request: Request, env: Env): Promise<Response> {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return json({ error: "Login com Discord ainda não está configurado." }, 503);
  }
  try {
    const state = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    const verifier = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = bytesToBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const issuedAt = Math.floor(Date.now() / 1000);
    const signedState = await signPayload(env, { state, verifier, provider: "discord", iat: issuedAt, exp: issuedAt + OAUTH_STATE_TTL });
    const redirectUri = new URL(CALLBACK_PATH, request.url).toString();
    const destination = new URL("https://discord.com/oauth2/authorize");
    destination.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
    destination.searchParams.set("redirect_uri", redirectUri);
    destination.searchParams.set("response_type", "code");
    destination.searchParams.set("scope", "identify");
    destination.searchParams.set("state", state);
    destination.searchParams.set("code_challenge", challenge);
    destination.searchParams.set("code_challenge_method", "S256");
    return new Response(null, {
      status: 302,
      headers: {
        Location: destination.toString(),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Set-Cookie": setCookie(STATE_COOKIE, signedState, OAUTH_STATE_TTL),
      },
    });
  } catch (error) {
    console.error("Discord OAuth start failed", error instanceof Error ? error.message : "unknown error");
    return json({ error: "Não foi possível iniciar o login." }, 500);
  }
}

export async function finishDiscordOAuth(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const clearStateCookie = expiredCookie(STATE_COOKIE);
  if (url.searchParams.has("error") || !code || !state) {
    const response = appRedirect(request, "cancelled");
    response.headers.append("Set-Cookie", clearStateCookie);
    return response;
  }

  try {
    const signedState = cookieValue(request, STATE_COOKIE);
    const statePayload = signedState ? await verifyPayload(env, signedState) : null;
    if (!statePayload || statePayload.state !== state || statePayload.provider !== "discord" || typeof statePayload.verifier !== "string" || typeof statePayload.exp !== "number" || statePayload.exp <= Date.now() / 1000) {
      const response = appRedirect(request, "invalid_state");
      response.headers.append("Set-Cookie", clearStateCookie);
      return response;
    }
    if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) throw new Error("Discord OAuth is not configured");

    const redirectUri = new URL(CALLBACK_PATH, request.url).toString();
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code_verifier: statePayload.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) throw new Error(`Discord token exchange failed (${tokenResponse.status})`);
    const tokenData = await tokenResponse.json() as { access_token?: string };
    if (!tokenData.access_token) throw new Error("Discord returned no access token");
    const profile = await loadDiscordProfile(tokenData.access_token);
    const userId = await saveDiscordProfile(env, profile);
    const session = await createSession(env, userId);
    const response = new Response(null, {
      status: 302,
      headers: {
        Location: new URL("/?auth=success", request.url).toString(),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
    response.headers.append("Set-Cookie", clearStateCookie);
    response.headers.append("Set-Cookie", setCookie(sessionCookieName, session, sessionTtlSeconds));
    return response;
  } catch (error) {
    console.error("Discord OAuth callback failed", error instanceof Error ? error.message : "unknown error");
    const response = appRedirect(request, "failed");
    response.headers.append("Set-Cookie", clearStateCookie);
    return response;
  }
}

export async function endSession(request: Request): Promise<Response> {
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL("/", request.url).toString(),
      "Set-Cookie": expiredCookie(sessionCookieName),
      "Cache-Control": "no-store",
    },
  });
}

async function loadDiscordProfile(accessToken: string): Promise<DiscordProfile> {
  const response = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Discord profile request failed (${response.status})`);
  const data = await response.json() as Record<string, unknown>;
  const subject = typeof data.id === "string" ? data.id : "";
  if (!subject) throw new Error("Discord profile did not include an id");
  const username = typeof data.username === "string" ? data.username : "Cliente";
  const displayName = typeof data.global_name === "string" && data.global_name.trim() ? data.global_name.trim() : username;
  const avatarHash = typeof data.avatar === "string" ? data.avatar : null;
  const avatarExtension = avatarHash?.startsWith("a_") ? "gif" : "png";
  const avatarUrl = avatarHash ? `https://cdn.discordapp.com/avatars/${subject}/${avatarHash}.${avatarExtension}?size=96` : null;
  return { subject, displayName, avatarUrl };
}

async function saveDiscordProfile(env: Env, profile: DiscordProfile): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const newId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO users (id, discord_id, display_name, avatar_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(discord_id) DO UPDATE SET
       display_name = excluded.display_name,
       avatar_url = excluded.avatar_url,
       updated_at = excluded.updated_at`,
  ).bind(newId, profile.subject, profile.displayName.slice(0, 100), profile.avatarUrl, now, now).run();
  const user = await env.DB.prepare("SELECT id FROM users WHERE discord_id = ? LIMIT 1")
    .bind(profile.subject).first<{ id: string }>();
  if (!user) throw new Error("Discord profile could not be saved");
  return user.id;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
