import { cookie, randomToken, redirect, STATE_COOKIE } from '../../_lib/shared.js';

export async function onRequestGet({ request, env }) {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_REDIRECT_URI) {
    return new Response('Login Discord não configurado.', { status: 503 });
  }
  const state = randomToken();
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, redirect_uri: env.DISCORD_REDIRECT_URI, response_type: 'code', scope: 'identify', state }).toString();
  return redirect(url.toString(), [cookie(STATE_COOKIE, state, 600, request)]);
}
