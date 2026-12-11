import { getUser, json } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  return user ? json(user) : json({ error: "não autenticado" }, 401);
}
