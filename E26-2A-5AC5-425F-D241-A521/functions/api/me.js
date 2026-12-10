import { errorResponse, json, methodNotAllowed, readSession } from "../_lib/backend.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return methodNotAllowed("GET");
  try {
    const user = await readSession(env, request, true);
    return json({ user: { user_id: user.userId, username: user.username, avatar: user.avatar } });
  } catch (error) {
    return errorResponse(error);
  }
}