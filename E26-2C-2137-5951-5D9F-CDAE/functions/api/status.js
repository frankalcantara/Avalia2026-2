import { getSession } from "../_lib/session.js";

const PROJECT_KEY = "E26-2C-2137-5951-5D9F-CDAE";
const PROJECT_ID = 27;
const PROJECT_TITLE = "Motor de Blog Minimalista Multi-Autor";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      ...NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

function isSessionSecretConfigured(secret) {
  return (
    typeof secret === "string" &&
    new TextEncoder().encode(secret).length >= 32
  );
}

function logError(message, error) {
  console.error(
    message,
    error instanceof Error ? error.message : "Unknown error"
  );
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET") {
    return jsonResponse(
      { ok: false, error: "method_not_allowed" },
      405,
      { Allow: "GET" }
    );
  }

  const sessionConfigured = isSessionSecretConfigured(env.SESSION_SECRET);
  let sessionUser = null;

  if (sessionConfigured) {
    try {
      const session = await getSession(request, env.SESSION_SECRET);

      if (session) {
        sessionUser = {
          userId: session.userId,
          username: session.username,
          avatar: session.avatar,
        };
      }
    } catch (error) {
      logError("Status diagnostics session verification failed.", error);

      return jsonResponse(
        { ok: false, error: "session_verification_failed" },
        500
      );
    }
  }

  let d1Connected = false;
  let totalRegistros = 0;
  let ultimosRegistros = [];
  let d1Error = null;

  if (!env.DB) {
    d1Error = "database_binding_missing";
  } else {
    try {
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM project_records"
      ).first();

      const total = Number(countRow?.total);

      if (!Number.isSafeInteger(total) || total < 0) {
        throw new Error("D1 returned an invalid project record count.");
      }

      totalRegistros = total;

      if (sessionUser) {
        const listResult = await env.DB.prepare(`
          SELECT id, user_id, username, conteudo, created_at
          FROM project_records
          WHERE user_id = ?
          ORDER BY id DESC
          LIMIT ?
        `)
          .bind(sessionUser.userId, 10)
          .all();

        if (!Array.isArray(listResult.results)) {
          throw new Error("D1 returned an invalid project record list.");
        }

        ultimosRegistros = listResult.results;
      }

      d1Connected = true;
    } catch (error) {
      logError("Status diagnostic D1 query failed.", error);
      d1Error = "database_query_failed";
      totalRegistros = 0;
      ultimosRegistros = [];
    }
  }

  return jsonResponse({
    ok: true,
    chave: PROJECT_KEY,
    projectId: PROJECT_ID,
    projectTitle: PROJECT_TITLE,
    d1Connected,
    d1Error,
    discordOAuthConfigured: Boolean(
      env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
    ),
    sessionConfigured,
    sessionUser,
    totalRegistros,
    ultimosRegistros,
    serverTimestamp: new Date().toISOString(),
  });
}