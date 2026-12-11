import { currentUser, json } from '../_lib/shared.js';
export async function onRequestGet({request, env}) {
  const profile = await currentUser(request, env);
  return json({user:profile});
}
