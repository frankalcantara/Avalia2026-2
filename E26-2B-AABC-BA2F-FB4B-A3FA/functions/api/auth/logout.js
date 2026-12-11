import { json, validateJsonRequest } from "../../_utils/http.js";
import { sessionCookieForLogout } from "../../_utils/session.js";

export async function onRequestPost(context) {
  const csrfError = validateJsonRequest(context.request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", sessionCookieForLogout());
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers,
  });
}
