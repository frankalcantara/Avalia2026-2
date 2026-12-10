import {
  errorResponse,
  HttpError,
  json,
  methodNotAllowed,
  readJson,
  readSession,
  requireDatabase,
  requireSameOrigin,
} from "../../_lib/backend.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "POST") return methodNotAllowed("GET, POST");
  let db;
  try {
    db = requireDatabase(env);
  } catch (error) {
    return errorResponse(error);
  }
  if (request.method === "GET") {
    try {
      const url = new URL(request.url);
      const rawLimit = url.searchParams.get("limit");
      const requestedLimit = rawLimit === null ? 50 : Number(rawLimit);
      if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) {
        throw new HttpError(400, "invalid_limit", "O limite deve ser um inteiro entre 1 e 100.");
      }
      const limit = requestedLimit;
      const result = await db.prepare(
        "SELECT r.id, r.name, r.description, r.created_by, r.created_at, u.username AS creator_username, COUNT(t.id) AS track_count FROM rooms r JOIN discord_users u ON u.user_id = r.created_by LEFT JOIN tracks t ON t.room_id = r.id GROUP BY r.id ORDER BY r.created_at DESC, r.id DESC LIMIT ?",
      ).bind(limit).all();
      return json({ rooms: result.results || [] });
    } catch (error) {
      return errorResponse(error);
    }
  }

  if (request.method === "POST") {
    try {
      requireSameOrigin(request);
      const user = await readSession(env, request, true);
      const body = await readJson(request, 4096);
      if (typeof body.name !== "string") throw new HttpError(400, "invalid_name", "Informe o nome da sala.");
      const name = body.name.trim();
      if (name.length < 1 || name.length > 80) throw new HttpError(400, "invalid_name", "O nome deve ter de 1 a 80 caracteres.");
      let description = null;
      if (body.description !== undefined && body.description !== null) {
        if (typeof body.description !== "string") throw new HttpError(400, "invalid_description", "A descrição deve ser texto.");
        description = body.description.trim() || null;
        if (description && description.length > 500) throw new HttpError(400, "invalid_description", "A descrição aceita no máximo 500 caracteres.");
      }

      const result = await db.prepare(
        "INSERT INTO rooms (name, description, created_by) VALUES (?, ?, ?)",
      ).bind(name, description, user.userId).run();
      const room = await db.prepare(
        "SELECT id, name, description, created_by, created_at FROM rooms WHERE id = ?",
      ).bind(result.meta.last_row_id).first();
      return json({ room }, 201);
    } catch (error) {
      return errorResponse(error);
    }
  }

  return methodNotAllowed("GET, POST");
}