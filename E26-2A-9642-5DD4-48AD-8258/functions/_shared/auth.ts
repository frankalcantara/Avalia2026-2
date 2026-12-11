import { cookieValue, errorJson } from "./http";
import type { AuthenticatedUser, Env } from "./types";

const SESSION_COOKIE = "__Host-salao_session";
const SESSION_TTL = 60 * 60 * 24 * 7;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function secretBytes(env: Env): Uint8Array {
  const secret = env.SESSION_SECRET;
  if (!secret || new TextEncoder().encode(secret).byteLength < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

async function hmac(env: Env, value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", secretBytes(env), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function signPayload(env: Env, payload: Record<string, unknown>): Promise<string> {
  const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = bytesToBase64Url(await hmac(env, encoded));
  return `${encoded}.${signature}`;
}

export async function verifyPayload(env: Env, token: string): Promise<Record<string, unknown> | null> {
  if (token.length > 4096) return null;
  const [encoded, suppliedSignature, extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra) return null;
  try {
    const expected = await hmac(env, encoded);
    if (!equalBytes(expected, base64UrlToBytes(suppliedSignature))) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encoded)));
    return payload && typeof payload === "object" ? payload as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function createSession(env: Env, userId: string): Promise<string> {
  const issuedAt = Math.floor(Date.now() / 1000);
  return signPayload(env, { sub: userId, iat: issuedAt, exp: issuedAt + SESSION_TTL });
}

export async function currentUser(request: Request, env: Env): Promise<AuthenticatedUser | null> {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  const payload = await verifyPayload(env, token);
  if (!payload || typeof payload.sub !== "string" || typeof payload.exp !== "number" || payload.exp <= Date.now() / 1000) return null;
  return await env.DB.prepare(
    "SELECT id, display_name, avatar_url, discord_id FROM users WHERE id = ? LIMIT 1",
  ).bind(payload.sub).first<AuthenticatedUser>();
}

export async function requireUser(request: Request, env: Env): Promise<AuthenticatedUser | Response> {
  try {
    const user = await currentUser(request, env);
    return user || errorJson("Entre na sua conta para continuar.", 401);
  } catch {
    return errorJson("Não foi possível validar sua sessão.", 500);
  }
}

export const sessionCookieName = SESSION_COOKIE;
export const sessionTtlSeconds = SESSION_TTL;
