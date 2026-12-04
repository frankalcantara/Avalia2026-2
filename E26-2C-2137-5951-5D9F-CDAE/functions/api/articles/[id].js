import { getSession } from "../../_lib/session.js";

const MAX_TITLE_LENGTH = 160;
const MAX_CONTENT_LENGTH = 20000;

const ARTICLE_SELECT = `
  SELECT
    articles.id,
    articles.author_id,
    articles.title,
    articles.content,
    articles.created_at,
    articles.updated_at,
    discord_users.username AS author_name,
    discord_users.avatar AS author_avatar
  FROM articles
  INNER JOIN discord_users
    ON discord_users.user_id = articles.author_id
  WHERE articles.id = ?
  LIMIT 1
`;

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

function formatArticle(row) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: {
      id: row.author_id,
      username: row.author_name,
      avatar: row.author_avatar,
    },
  };
}

async function readArticle(db, articleId) {
  return db.prepare(ARTICLE_SELECT).bind(articleId).first();
}

async function readJsonBody(request) {
  try {
    return { body: await request.json() };
  } catch {
    return { error: "invalid_json" };
  }
}

function validateArticleBody(body) {
  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.title !== "string" ||
    typeof body.content !== "string"
  ) {
    return { error: "invalid_payload" };
  }

  const title = body.title.trim();
  const content = body.content.trim();

  if (!title || !content) {
    return { error: "title_and_content_required" };
  }

  if (title.length > MAX_TITLE_LENGTH) {
    return { error: "title_too_long" };
  }

  if (content.length > MAX_CONTENT_LENGTH) {
    return { error: "content_too_long" };
  }

  return { title, content };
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
      const article = await readArticle(env.DB, articleId);

      if (!article) {
        return jsonResponse(
          { ok: false, error: "article_not_found" },
          404
        );
      }

      return jsonResponse({
        ok: true,
        article: formatArticle(article),
      });
    } catch (error) {
      console.error(
        "Failed to read article from D1.",
        error instanceof Error ? error.message : "Unknown error"
      );

      return jsonResponse(
        { ok: false, error: "article_read_failed" },
        500
      );
    }
  }

  if (request.method !== "PUT" && request.method !== "DELETE") {
    return jsonResponse(
      { ok: false, error: "method_not_allowed" },
      405,
      { Allow: "GET, PUT, DELETE" }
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

  let validatedBody = null;

  if (request.method === "PUT") {
    const parsedBody = await readJsonBody(request);

    if (parsedBody.error) {
      return jsonResponse(
        { ok: false, error: parsedBody.error },
        400
      );
    }

    validatedBody = validateArticleBody(parsedBody.body);

    if (validatedBody.error) {
      return jsonResponse(
        { ok: false, error: validatedBody.error },
        400
      );
    }
  }

  try {
    const existingArticle = await readArticle(env.DB, articleId);

    if (!existingArticle) {
      return jsonResponse(
        { ok: false, error: "article_not_found" },
        404
      );
    }

    if (existingArticle.author_id !== session.userId) {
      return jsonResponse(
        { ok: false, error: "forbidden" },
        403
      );
    }

    if (request.method === "PUT") {
      const updatedArticle = await env.DB.prepare(`
        UPDATE articles
        SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND author_id = ?
        RETURNING id, author_id, title, content, created_at, updated_at
      `)
        .bind(
          validatedBody.title,
          validatedBody.content,
          articleId,
          session.userId
        )
        .first();

      if (!updatedArticle) {
        return jsonResponse(
          { ok: false, error: "article_not_found" },
          404
        );
      }

      return jsonResponse({
        ok: true,
        article: formatArticle({
          ...updatedArticle,
          author_name: existingArticle.author_name,
          author_avatar: existingArticle.author_avatar,
        }),
      });
    }

    const deletedArticle = await env.DB.prepare(`
      DELETE FROM articles
      WHERE id = ? AND author_id = ?
      RETURNING id
    `)
      .bind(articleId, session.userId)
      .first();

    if (!deletedArticle) {
      return jsonResponse(
        { ok: false, error: "article_not_found" },
        404
      );
    }

    return jsonResponse({
      ok: true,
      deleted: true,
      id: deletedArticle.id,
    });
  } catch (error) {
    console.error(
      request.method === "PUT"
        ? "Failed to update article in D1."
        : "Failed to delete article from D1.",
      error instanceof Error ? error.message : "Unknown error"
    );

    return jsonResponse(
      {
        ok: false,
        error:
          request.method === "PUT"
            ? "article_update_failed"
            : "article_delete_failed",
      },
      500
    );
  }
}