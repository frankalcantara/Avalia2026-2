import { getSession } from "../../../_lib/session.js";

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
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

function isSameOrigin(request) {
  const requestOrigin = request.headers.get("Origin");
  return requestOrigin === new URL(request.url).origin;
}

function parseArticleId(rawId) {
  if (typeof rawId !== "string" || !/^[1-9]\d*$/.test(rawId)) {
    return null;
  }

  const articleId = Number(rawId);
  return Number.isSafeInteger(articleId) ? articleId : null;
}

function logError(message, error) {
  console.error(
    message,
    error instanceof Error ? error.message : "Unknown error"
  );
}

async function readSession(request, secret) {
  try {
    return { session: await getSession(request, secret) };
  } catch (error) {
    logError("Failed to verify session for article likes.", error);
    return { error: "session_verification_failed" };
  }
}

async function readLikeState(db, articleId, userId) {
  return db
    .prepare(`
      SELECT
        (SELECT COUNT(*)
          FROM article_likes
          WHERE article_id = ?) AS like_count,
        EXISTS (
          SELECT 1
          FROM article_likes
          WHERE article_id = ?
            AND user_id = ?
        ) AS liked
      FROM articles
      WHERE id = ?
    `)
    .bind(articleId, articleId, userId, articleId)
    .first();
}

export async function onRequest({ request, env, params }) {
  const articleId = parseArticleId(params?.id);

  if (!articleId) {
    return jsonResponse(
      { ok: false, error: "invalid_article_id" },
      400
    );
  }

  if (!["GET", "POST", "DELETE"].includes(request.method)) {
    return jsonResponse(
      { ok: false, error: "method_not_allowed" },
      405,
      { Allow: "GET, POST, DELETE" }
    );
  }

  if (request.method !== "GET" && !isSameOrigin(request)) {
    return jsonResponse(
      { ok: false, error: "forbidden_origin" },
      403
    );
  }

  if (!isSessionSecretConfigured(env.SESSION_SECRET)) {
    return jsonResponse(
      { ok: false, error: "session_configuration_error" },
      500
    );
  }

  const sessionResult = await readSession(request, env.SESSION_SECRET);

  if (sessionResult.error) {
    return jsonResponse(
      { ok: false, error: sessionResult.error },
      500
    );
  }

  const session = sessionResult.session;

  if (request.method !== "GET" && !session) {
    return jsonResponse(
      { ok: false, error: "unauthorized" },
      401
    );
  }

  if (!env.DB) {
    return jsonResponse(
      { ok: false, error: "database_unavailable" },
      503
    );
  }

  try {
    if (request.method === "GET") {
      const state = await readLikeState(
        env.DB,
        articleId,
        session ? session.userId : null
      );

      if (!state) {
        return jsonResponse(
          { ok: false, error: "article_not_found" },
          404
        );
      }

      return jsonResponse({
        ok: true,
        articleId,
        likes: Number(state.like_count),
        liked: Boolean(state.liked),
      });
    }

    const article = await env.DB.prepare(
      "SELECT id FROM articles WHERE id = ?"
    )
      .bind(articleId)
      .first();

    if (!article) {
      return jsonResponse(
        { ok: false, error: "article_not_found" },
        404
      );
    }

    const user = await env.DB.prepare(
      "SELECT user_id FROM discord_users WHERE user_id = ?"
    )
      .bind(session.userId)
      .first();

    if (!user) {
      return jsonResponse(
        { ok: false, error: "authenticated_user_not_found" },
        401
      );
    }

    if (request.method === "POST") {
      const insertedLike = await env.DB.prepare(`
        INSERT INTO article_likes (article_id, user_id)
        VALUES (?, ?)
        ON CONFLICT(article_id, user_id) DO NOTHING
        RETURNING article_id
      `)
        .bind(articleId, user.user_id)
        .first();

      const state = await readLikeState(
        env.DB,
        articleId,
        user.user_id
      );

      if (!state) {
        return jsonResponse(
          { ok: false, error: "article_not_found" },
          404
        );
      }

      return jsonResponse(
        {
          ok: true,
          articleId,
          likes: Number(state.like_count),
          liked: Boolean(state.liked),
          created: Boolean(insertedLike),
        },
        insertedLike ? 201 : 200
      );
    }

    const deletedLike = await env.DB.prepare(`
      DELETE FROM article_likes
      WHERE article_id = ? AND user_id = ?
      RETURNING article_id
    `)
      .bind(articleId, user.user_id)
      .first();

    const state = await readLikeState(
      env.DB,
      articleId,
      user.user_id
    );

    if (!state) {
      return jsonResponse(
        { ok: false, error: "article_not_found" },
        404
      );
    }

    return jsonResponse({
      ok: true,
      articleId,
      likes: Number(state.like_count),
      liked: Boolean(state.liked),
      removed: Boolean(deletedLike),
    });
  } catch (error) {
    logError(
      request.method === "DELETE"
        ? "Failed to remove article like from D1."
        : request.method === "POST"
          ? "Failed to create article like in D1."
          : "Failed to read article likes from D1.",
      error
    );

    return jsonResponse(
      {
        ok: false,
        error:
          request.method === "DELETE"
            ? "article_unlike_failed"
            : request.method === "POST"
              ? "article_like_failed"
              : "article_likes_read_failed",
      },
      500
    );
  }
}