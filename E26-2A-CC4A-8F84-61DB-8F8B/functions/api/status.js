/**
 * Cloudflare Pages Function — GET /api/status
 *
 * Healthcheck honesto e sem PII:
 *  - SOMENTE GET (qualquer outro método -> 405);
 *  - sem DDL, sem `project_records`, sem sessão, sem listagem de usuários;
 *  - `d1Connected` reflete um `SELECT 1` real no binding DB.
 */

import { handle, json, methodNotAllowed } from "../../lib/http.js";

const CHAVE = "E26-2A-CC4A-8F84-61DB-8F8B";
const PROJECT_ID = 3;
const PROJECT_TITLE = "Batalha Naval Tático";
const VERSION = "1.0.0";

async function statusGet({ env }) {
  let d1Connected = false;

  if (env && env.DB && typeof env.DB.prepare === "function") {
    try {
      const probe = await env.DB.prepare("SELECT 1 AS ok").first();
      d1Connected = Number(probe?.ok) === 1;
    } catch {
      d1Connected = false;
    }
  }

  return json({
    ok: true,
    chave: CHAVE,
    projectId: PROJECT_ID,
    projectTitle: PROJECT_TITLE,
    d1Connected,
    version: VERSION,
    serverTimestamp: new Date().toISOString(),
  });
}

export const onRequestGet = handle(statusGet);

// Fallback para métodos não-GET (e para roteadores que só chamam onRequest).
export const onRequest = handle(async (context) => {
  if (context.request.method.toUpperCase() === "GET") return statusGet(context);
  return methodNotAllowed("GET");
});
