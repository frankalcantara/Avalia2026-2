import { cookie, json, methodNotAllowed, requireSameOrigin } from "../../_lib/backend.js";

export async function onRequest({ request }) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    requireSameOrigin(request);
    const secure = new URL(request.url).protocol === "https:";
    return json({ ok: true }, 200, { "Set-Cookie": cookie("discord_session", "", secure, 0) });
  } catch (error) {
    return json({ error: { code: error.code || "internal_error", message: error.message || "Ocorreu um erro interno." } }, error.status || 500);
  }
}