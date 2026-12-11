import { randomId } from '../../../lib/util.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const state = randomId();
  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/callback`,
    response_type: 'code',
    scope: 'identify',
    state,
    prompt: 'none',
  });
  return new Response(null, {
    status: 302,
    headers: {
      location: `https://discord.com/oauth2/authorize?${params}`,
      'set-cookie': `oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
}
