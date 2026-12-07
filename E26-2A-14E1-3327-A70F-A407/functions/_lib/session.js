
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);

  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function getSigningKey(secret) {
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres.");
  }

  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function createSessionToken(user, secret) {
  const payload = {
    userId: String(user.userId),
    username: String(user.username),
    avatar: user.avatar || null,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000
  };

  const encodedPayload = toBase64Url(
    encoder.encode(JSON.stringify(payload))
  );

  const key = await getSigningKey(secret);

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(encodedPayload)
  );

  return encodedPayload + "." + toBase64Url(new Uint8Array(signature));
}

export async function readSessionUser(request, secret) {
  const cookies = request.headers.get("Cookie") || "";
  const match = cookies.match(/(?:^|;\s*)discord_session=([^;]+)/);

  if (!match) return null;

  try {
    const parts = match[1].split(".");
    if (parts.length !== 2) return null;

    const [encodedPayload, encodedSignature] = parts;

    const key = await getSigningKey(secret);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      fromBase64Url(encodedSignature),
      encoder.encode(encodedPayload)
    );

    if (!valid) return null;

    const payload = JSON.parse(
      decoder.decode(fromBase64Url(encodedPayload))
    );

    if (!payload.userId || !payload.username) return null;
    if (!Number.isFinite(payload.expiresAt)) return null;
    if (payload.expiresAt < Date.now()) return null;

    return {
      userId: payload.userId,
      username: payload.username,
      avatar: payload.avatar || null
    };
  } catch {
    return null;
  }
}

export function buildSessionCookie(token) {
  return `discord_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`;
}

export function clearSessionCookie() {
  return "discord_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
