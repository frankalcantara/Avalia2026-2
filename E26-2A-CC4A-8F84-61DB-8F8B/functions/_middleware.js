/**
 * functions/_middleware.js — camada transversal de todas as rotas.
 *
 * 1. Cabeçalhos de segurança em TODA resposta (inclusive erros e redirects).
 * 2. `/api/*` com método mutante: valida Origin/Referer (403 se ausente/divergente).
 * 3. OPTIONS em `/api/*`: 204 apenas para a própria origem.
 */

import { fail, originOf } from "../lib/http.js";

const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' https://cdn.discordapp.com data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
});

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Aplica os cabeçalhos de segurança, preservando status e Set-Cookie. */
export function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
  const method = request.method.toUpperCase();

  if (isApi) {
    const declared = originOf(request);
    const expected = url.origin;

    if (method === "OPTIONS") {
      if (declared && declared !== expected) {
        return withSecurityHeaders(
          fail("ORIGIN_MISMATCH", 403, "Origem da requisição não permitida."),
        );
      }
      return withSecurityHeaders(
        new Response(null, {
          status: 204,
          headers: { Allow: "GET, POST, OPTIONS", "Cache-Control": "no-store" },
        }),
      );
    }

    if (MUTATING_METHODS.has(method) && (!declared || declared !== expected)) {
      return withSecurityHeaders(
        fail("ORIGIN_MISMATCH", 403, "Origem da requisição não permitida."),
      );
    }
  }

  const response = await next();
  return withSecurityHeaders(response);
}
