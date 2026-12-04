const SESSION_COOKIE_NAME = "discord_session";
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const encoder = new TextEncoder();

function getSecretBytes(secret) {
  if (typeof secret !== "string") {
    throw new Error("SESSION_SECRET não está configurada.");
  }

  const secretBytes = encoder.encode(secret);

  if (secretBytes.length < 32) {
    throw new Error("SESSION_SECRET deve ter pelo menos 32 bytes.");
  }

  return secretBytes;
}

async function importHmacKey(secretBytes) {
  return crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function bytesToBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    !/^[A-Za-z0-9_-]+$/.test(value) ||
    value.length % 4 === 1
  ) {
    throw new Error("Valor Base64URL inválido.");
  }

  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");

  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (character) =>
    character.charCodeAt(0)
  );

  if (bytesToBase64Url(bytes) !== value) {
    throw new Error("Valor Base64URL inválido.");
  }

  return bytes;
}

function isValidIdentity(user) {
  return (
    user !== null &&
    typeof user === "object" &&
    typeof user.userId === "string" &&
    user.userId.length > 0 &&
    user.userId.length <= 64 &&
    typeof user.username === "string" &&
    user.username.length > 0 &&
    user.username.length <= 128 &&
    (typeof user.avatar === "string" || user.avatar === null) &&
    (user.avatar === null || user.avatar.length <= 2048)
  );
}

function getSessionToken(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  let token = null;

  for (const item of cookieHeader.split(";")) {
    const cookie = item.trim();
    const prefix = `${SESSION_COOKIE_NAME}=`;

    if (cookie.startsWith(prefix)) {
      if (token !== null) {
        return null;
      }

      token = cookie.slice(prefix.length);
    }
  }

  return token;
}

function isValidSessionPayload(payload, nowSeconds) {
  if (
    payload === null ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    payload.version !== 1 ||
    !isValidIdentity(payload) ||
    !Number.isSafeInteger(payload.iat) ||
    !Number.isSafeInteger(payload.exp)
  ) {
    return false;
  }

  return (
    payload.iat <= nowSeconds &&
    payload.exp > nowSeconds &&
    payload.exp > payload.iat &&
    payload.exp - payload.iat <= SESSION_TTL_SECONDS
  );
}

export async function createSessionCookie(user, sessionSecret) {
  if (!isValidIdentity(user)) {
    throw new TypeError("Dados de identidade do usuário inválidos.");
  }

  const secretBytes = getSecretBytes(sessionSecret);
  const key = await importHmacKey(secretBytes);
  const nowSeconds = Math.floor(Date.now() / 1000);

  const payload = {
    version: 1,
    userId: user.userId,
    username: user.username,
    avatar: user.avatar,
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };

  const encodedPayload = bytesToBase64Url(
    encoder.encode(JSON.stringify(payload))
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(encodedPayload)
  );

  const encodedSignature = bytesToBase64Url(new Uint8Array(signature));
  const token = `${encodedPayload}.${encodedSignature}`;

  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export async function getSession(request, sessionSecret) {
  const secretBytes = getSecretBytes(sessionSecret);
  const token = getSessionToken(request);

  if (!token) {
    return null;
  }

  const separator = token.indexOf(".");

  if (
    separator <= 0 ||
    separator !== token.lastIndexOf(".") ||
    separator === token.length - 1
  ) {
    return null;
  }

  const encodedPayload = token.slice(0, separator);
  const encodedSignature = token.slice(separator + 1);

  let payloadBytes;
  let signatureBytes;

  try {
    payloadBytes = base64UrlToBytes(encodedPayload);
    signatureBytes = base64UrlToBytes(encodedSignature);
  } catch {
    return null;
  }

  if (signatureBytes.length !== 32) {
    return null;
  }

  const key = await importHmacKey(secretBytes);
  const signatureIsValid = await crypto.subtle.verify(
    "HMAC",
    key,
    signatureBytes,
    encoder.encode(encodedPayload)
  );

  if (!signatureIsValid) {
    return null;
  }

  let payload;

  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes);
    payload = JSON.parse(json);
  } catch {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);

  if (!isValidSessionPayload(payload, nowSeconds)) {
    return null;
  }

  return {
    userId: payload.userId,
    username: payload.username,
    avatar: payload.avatar,
    expiresAt: payload.exp,
  };
}