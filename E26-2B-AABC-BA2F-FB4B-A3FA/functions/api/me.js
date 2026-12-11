import { json } from "../_utils/http.js";
import { readSession } from "../_utils/session.js";

export async function onRequestGet(context) {
  const session = await readSession(context.request, context.env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  return json({ ok: true, user: { userId: session.userId, username: session.username, avatar: session.avatar } });
}
