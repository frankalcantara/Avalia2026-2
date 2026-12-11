import { cookie } from '../../../_lib/util.js';
export function onRequestGet({ request, env }) {
  const origin = new URL(request.url).origin, state = crypto.randomUUID();
  const q = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, redirect_uri: origin + '/api/auth/discord/callback', response_type: 'code', scope: 'identify', state });
  return new Response(null, { status: 302, headers: { Location: 'https://discord.com/oauth2/authorize?' + q, 'Set-Cookie': cookie('oauth_state', state, 600) } });
}
