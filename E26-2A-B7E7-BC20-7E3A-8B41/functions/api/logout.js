import { clearCookie, cookies } from "../_lib/session.js";

export async function onRequest(context) {
  const isHttps = new URL(context.request.url).protocol === "https:";
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": clearCookie(cookies.session, isHttps) },
  });
}
