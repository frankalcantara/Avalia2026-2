import {oauthConfigured} from '../_lib/security.js';
export async function onRequestGet({env}) {
  const db=await env.DB.prepare('SELECT 1 AS ok').first();
  return Response.json({ok:db?.ok===1,d1Connected:db?.ok===1,discordOAuthConfigured:oauthConfigured(env)});
}
