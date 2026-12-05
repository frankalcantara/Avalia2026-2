export function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

export function validateJsonRequest(request) {
  const origin = request.headers.get("Origin");
  if (origin) {
    const requestUrl = new URL(request.url);
    if (new URL(origin).origin !== requestUrl.origin) return "origin";
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    if (request.headers.get("X-Memora-CSRF") !== "1") return "csrf";
  }
  return null;
}

export async function readJson(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.includes("application/json")) return null;
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(/\u0000/g, "").trim().slice(0, maxLength);
}
