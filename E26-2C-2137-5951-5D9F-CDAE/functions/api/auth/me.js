import { getSession } from "../../_lib/session.js";

export async function onRequestGet({ request, env }) {
  if (
    typeof env.SESSION_SECRET !== "string" ||
    new TextEncoder().encode(env.SESSION_SECRET).length < 32
  ) {
    return Response.json(
      { ok: false, error: "session_configuration_error" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const session = await getSession(request, env.SESSION_SECRET);

  if (!session) {
    return Response.json(
      { ok: false, error: "unauthorized" },
      {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  if (!env.DB) {
    return Response.json(
      { ok: false, error: "database_unavailable" },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  let user;

  try {
    user = await env.DB.prepare(
      "SELECT user_id, username, avatar FROM discord_users WHERE user_id = ?"
    )
      .bind(session.userId)
      .first();
  } catch (error) {
    console.error(
      "Failed to load authenticated user from D1.",
      error instanceof Error ? error.message : "Unknown error"
    );

    return Response.json(
      { ok: false, error: "database_query_failed" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  if (!user) {
    return Response.json(
      { ok: false, error: "unauthorized" },
      {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  return Response.json(
    {
      ok: true,
      user: {
        id: user.user_id,
        username: user.username,
        avatar: user.avatar,
      },
    },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );
}