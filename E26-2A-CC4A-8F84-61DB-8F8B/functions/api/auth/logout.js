/**
 * Cloudflare Pages Function — POST /api/auth/logout
 *
 * Revoga a sessão de verdade (DELETE da linha em `sessions`) e limpa o cookie.
 */

import { assertSameOrigin, handle, noContent, requireDb } from "../../../lib/http.js";
import { clearSessionCookie, destroySession } from "../../../lib/session.js";

export const onRequestPost = handle(async ({ request, env }) => {
  assertSameOrigin(request);
  requireDb(env);
  await destroySession(request, env);
  return noContent({ "Set-Cookie": clearSessionCookie(request) });
});
