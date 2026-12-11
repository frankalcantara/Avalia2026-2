import {
  errorResponse,
  HttpError,
  json,
  methodNotAllowed,
  positiveId,
  readJson,
  readSession,
  requireDatabase,
  requireSameOrigin,
} from "../../../_lib/backend.js";

function parseTrackUrl(value) {
  if (typeof value !== "string" || value.length < 1 || value.length > 2048) {
    throw new HttpError(400, "invalid_url", "Informe um link válido de YouTube, Spotify ou SoundCloud.");
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, "invalid_url", "Informe um link válido de YouTube, Spotify ou SoundCloud.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    throw new HttpError(400, "invalid_url", "O link deve usar HTTPS e não pode conter credenciais ou porta explícita.");
  }

  const host = url.hostname.toLowerCase();
  const providers = {
    youtube: new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]),
    spotify: new Set(["open.spotify.com"]),
    soundcloud: new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com", "on.soundcloud.com"]),
  };
  for (const [provider, hosts] of Object.entries(providers)) {
    if (hosts.has(host)) return { url: url.href, provider };
  }
  throw new HttpError(400, "unsupported_provider", "Os provedores aceitos são YouTube, Spotify e SoundCloud.");
}

export async function onRequest({ request, env, params }) {
  if (request.method !== "GET" && request.method !== "POST") return methodNotAllowed("GET, POST");
  let db;
  try {
    db = requireDatabase(env);
  } catch (error) {
    return errorResponse(error);
  }
  let roomId;
  try {
    roomId = positiveId(params.roomId, "roomId");
  } catch (error) {
    return errorResponse(error);
  }

  if (request.method === "GET") {
    try {
      const room = await db.prepare("SELECT id FROM rooms WHERE id = ?").bind(roomId).first();
      if (!room) throw new HttpError(404, "room_not_found", "A sala não foi encontrada.");
      const user = await readSession(env, request, false);
      const result = await db.prepare(
        "SELECT t.id, t.room_id, t.user_id, u.username AS author_username, t.url, t.provider, t.title, t.genre, t.created_at, COALESCE(SUM(v.value), 0) AS score, COALESCE(SUM(CASE WHEN v.value = 1 THEN 1 ELSE 0 END), 0) AS upvotes, COALESCE(SUM(CASE WHEN v.value = -1 THEN 1 ELSE 0 END), 0) AS downvotes, MAX(CASE WHEN v.user_id = ? THEN v.value END) AS user_vote FROM tracks t JOIN discord_users u ON u.user_id = t.user_id LEFT JOIN votes v ON v.track_id = t.id WHERE t.room_id = ? GROUP BY t.id ORDER BY score DESC, t.created_at ASC, t.id ASC",
      ).bind(user?.userId || "", roomId).all();
      return json({ tracks: result.results || [] });
    } catch (error) {
      return errorResponse(error);
    }
  }

  if (request.method === "POST") {
    try {
      requireSameOrigin(request);
      const user = await readSession(env, request, true);
      const body = await readJson(request, 8192);
      if (typeof body.title !== "string") throw new HttpError(400, "invalid_title", "Informe o título da faixa.");
      if (typeof body.genre !== "string") throw new HttpError(400, "invalid_genre", "Informe o gênero musical.");
      const title = body.title.trim();
      const genre = body.genre.trim();
      if (title.length < 1 || title.length > 120) throw new HttpError(400, "invalid_title", "O título deve ter de 1 a 120 caracteres.");
      if (genre.length < 1 || genre.length > 60) throw new HttpError(400, "invalid_genre", "O gênero deve ter de 1 a 60 caracteres.");
      const parsed = parseTrackUrl(body.url);
      const room = await db.prepare("SELECT id FROM rooms WHERE id = ?").bind(roomId).first();
      if (!room) throw new HttpError(404, "room_not_found", "A sala não foi encontrada.");
      const result = await db.prepare(
        "INSERT INTO tracks (room_id, user_id, url, provider, title, genre) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(roomId, user.userId, parsed.url, parsed.provider, title, genre).run();
      const track = await db.prepare(
        "SELECT id, room_id, user_id, url, provider, title, genre, created_at FROM tracks WHERE id = ?",
      ).bind(result.meta.last_row_id).first();
      return json({ track }, 201);
    } catch (error) {
      return errorResponse(error);
    }
  }

  return methodNotAllowed("GET, POST");
}