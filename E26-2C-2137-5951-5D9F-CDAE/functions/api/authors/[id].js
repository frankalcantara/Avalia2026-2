function jsonResponse(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function parseAuthorId(rawId) {
  if (
    typeof rawId !== "string" ||
    !/^[1-9]\d{0,63}$/.test(rawId)
  ) {
    return null;
  }

  return rawId;
}

export async function onRequest({ request, env, params }) {
  if (request.method !== "GET") {
    return jsonResponse(
      { ok: false, error: "method_not_allowed" },
      405,
      { Allow: "GET" }
    );
  }

  const authorId = parseAuthorId(params?.id);

  if (!authorId) {
    return jsonResponse(
      { ok: false, error: "invalid_author_id" },
      400
    );
  }

  if (!env.DB) {
    return jsonResponse(
      { ok: false, error: "database_unavailable" },
      503
    );
  }

  try {
    const result = await env.DB.prepare(`
      SELECT
        discord_users.user_id AS author_id,
        discord_users.username AS author_name,
        discord_users.avatar AS author_avatar,
        articles.id AS article_id,
        articles.title,
        articles.content,
        articles.created_at,
        articles.updated_at,
        COUNT(articles.id) OVER () AS article_count
      FROM discord_users
      LEFT JOIN articles
        ON articles.author_id = discord_users.user_id
      WHERE discord_users.user_id = ?
      ORDER BY articles.created_at DESC, articles.id DESC
    `)
      .bind(authorId)
      .all();

    const rows = result.results || [];

    if (rows.length === 0) {
      return jsonResponse(
        { ok: false, error: "author_not_found" },
        404
      );
    }

    const author = {
      id: rows[0].author_id,
      username: rows[0].author_name,
      avatar: rows[0].author_avatar,
    };

    const articles = rows
      .filter((row) => row.article_id !== null)
      .map((row) => ({
        id: row.article_id,
        title: row.title,
        content: row.content,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        author: {
          id: row.author_id,
          username: row.author_name,
          avatar: row.author_avatar,
        },
      }));

    return jsonResponse({
      ok: true,
      author,
      articleCount: Number(rows[0].article_count),
      articles,
    });
  } catch (error) {
    console.error(
      "Failed to read author profile from D1.",
      error instanceof Error ? error.message : "Unknown error"
    );

    return jsonResponse(
      { ok: false, error: "author_profile_failed" },
      500
    );
  }
}