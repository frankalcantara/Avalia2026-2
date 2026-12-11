import { currentUser, json } from '../_lib/shared.js';
export async function onRequestGet({ request, env }) {
  return json({ user: await currentUser(request, env) });
}
