import { getSession } from "../../../_lib/session.js";

const MAX_COMMENT_LENGTH = 2000;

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

function formatComment(row) {
  return {
    id: row.id,
    articleId: row.article_id,
    content: row.content,
    createdAt: row.created_at,
    author: {
      id: row.author_id,
      username: row.author_name,
      avatar: row.author_avatar,
    },
  };
}

export async function onRequest({ request, env, params }) {
  const articleId = parseArticleId(params?.id);

  if (!articleId) {
    return jsonResponse(
      { ok: false, error: "invalid_article_id" },
      400
    );
  }

  if (request.method === "GET") {
    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: "database_unavailable" },
        503
      );
    }

    try {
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

      const result = await env.DB.prepare(`
        SELECT
          comments.id,
          comments.article_id,
          comments.user_id AS author_id,
          comments.content,
          comments.created_at,
          discord_users.username AS author_name,
          discord_users.avatar AS author_avatar
        FROM comments
        INNER JOIN discord_users
          ON discord_users.user_id = comments.user_id
        WHERE comments.article_id = ?
        ORDER BY comments.created_at ASC, comments.id ASC
      `)
        .bind(articleId)
        .all();

      return jsonResponse({
        ok: true,
        comments: (result.results || []).map(formatComment),
      });
    } catch (error) {
      console.error(
        "Failed to list article comments from D1.",
        error instanceof Error ? error.message : "Unknown error"
      );

      return jsonResponse(
        { ok: false, error: "comment_list_failed" },
        500
      );
    }
  }

  if (request.method !== "POST") {
    return jsonResponse(
      { ok: false, error: "method_not_allowed" },
      405,
      { Allow: "GET, POST" }
    );
  }

  if (!isSameOrigin(request)) {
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

  const session = await getSession(request, env.SESSION_SECRET);

  if (!session) {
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

  let body;

  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { ok: false, error: "invalid_json" },
      400
    );
  }

  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.content !== "string"
  ) {
    return jsonResponse(
      { ok: false, error: "invalid_payload" },
      400
    );
  }

  const content = body.content.trim();

  if (!content) {
    return jsonResponse(
      { ok: false, error: "content_required" },
      400
    );
  }

  if (content.length > MAX_COMMENT_LENGTH) {
    return jsonResponse(
      { ok: false, error: "content_too_long" },
      400
    );
  }

  try {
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

    const author = await env.DB.prepare(
      "SELECT user_id, username, avatar FROM discord_users WHERE user_id = ?"
    )
      .bind(session.userId)
      .first();

    if (!author) {
      return jsonResponse(
        { ok: false, error: "authenticated_user_not_found" },
        401
      );
    }

    const comment = await env.DB.prepare(`
      INSERT INTO comments (article_id, user_id, content)
      VALUES (?, ?, ?)
      RETURNING id, article_id, user_id AS author_id, content, created_at
    `)
      .bind(articleId, author.user_id, content)
      .first();

    if (!comment) {
      console.error("Comment insert returned no row.");

      return jsonResponse(
        { ok: false, error: "comment_creation_failed" },
        500
      );
    }

    return jsonResponse(
      {
        ok: true,
        comment: formatComment({
          ...comment,
          author_name: author.username,
          author_avatar: author.avatar,
        }),
      },
      201
    );
  } catch (error) {
    console.error(
      "Failed to create article comment in D1.",
      error instanceof Error ? error.message : "Unknown error"
    );

    return jsonResponse(
      { ok: false, error: "comment_creation_failed" },
      500
    );
  }
}