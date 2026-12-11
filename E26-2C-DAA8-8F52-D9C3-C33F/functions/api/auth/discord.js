import { rand } from '../../lib/util.js';
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url), state = rand();
  const q = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify',
    redirect_uri: url.origin + '/api/auth/discord/callback', state
  });
  return new Response(null, { status: 302, headers: {
    location: 'https://discord.com/oauth2/authorize?' + q,
    'set-cookie': `__Host-oauth=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
  } });
}
