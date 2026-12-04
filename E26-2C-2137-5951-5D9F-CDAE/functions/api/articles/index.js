import { getSession } from "../../_lib/session.js";

const MAX_TITLE_LENGTH = 160;
const MAX_CONTENT_LENGTH = 20000;
const ARTICLE_LIST_LIMIT = 50;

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

export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: "database_unavailable" },
        503
      );
    }

    try {
      const result = await env.DB.prepare(`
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
        ORDER BY articles.created_at DESC, articles.id DESC
        LIMIT ?
      `)
        .bind(ARTICLE_LIST_LIMIT)
        .all();

      return jsonResponse({
        ok: true,
        articles: (result.results || []).map(formatArticle),
      });
    } catch (error) {
      console.error(
        "Failed to list articles from D1.",
        error instanceof Error ? error.message : "Unknown error"
      );

      return jsonResponse(
        { ok: false, error: "article_list_failed" },
        500
      );
    }
  }

  if (request.method === "POST") {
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
      typeof body.title !== "string" ||
      typeof body.content !== "string"
    ) {
      return jsonResponse(
        { ok: false, error: "invalid_payload" },
        400
      );
    }

    const title = body.title.trim();
    const content = body.content.trim();

    if (!title || !content) {
      return jsonResponse(
        { ok: false, error: "title_and_content_required" },
        400
      );
    }

    if (title.length > MAX_TITLE_LENGTH) {
      return jsonResponse(
        { ok: false, error: "title_too_long" },
        400
      );
    }

    if (content.length > MAX_CONTENT_LENGTH) {
      return jsonResponse(
        { ok: false, error: "content_too_long" },
        400
      );
    }

    try {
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

      const article = await env.DB.prepare(`
        INSERT INTO articles (author_id, title, content)
        VALUES (?, ?, ?)
        RETURNING id, author_id, title, content, created_at, updated_at
      `)
        .bind(author.user_id, title, content)
        .first();

      if (!article) {
        console.error("Article insert returned no row.");

        return jsonResponse(
          { ok: false, error: "article_creation_failed" },
          500
        );
      }

      return jsonResponse(
        {
          ok: true,
          article: {
            id: article.id,
            title: article.title,
            content: article.content,
            createdAt: article.created_at,
            updatedAt: article.updated_at,
            author: {
              id: author.user_id,
              username: author.username,
              avatar: author.avatar,
            },
          },
        },
        201
      );
    } catch (error) {
      console.error(
        "Failed to create article in D1.",
        error instanceof Error ? error.message : "Unknown error"
      );

      return jsonResponse(
        { ok: false, error: "article_creation_failed" },
        500
      );
    }
  }

  return jsonResponse(
    { ok: false, error: "method_not_allowed" },
    405,
    { Allow: "GET, POST" }
  );
}