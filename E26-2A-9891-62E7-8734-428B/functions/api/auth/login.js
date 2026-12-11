import { randomHex } from '../../_lib/crypto.js';
import { cookie, json, redirect } from '../../_lib/http.js';

export async function onRequestGet({ request, env }) {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return json({ error: 'Login indisponível: faltam as variáveis do Discord no servidor.' }, 500);
  }
  const url = new URL(request.url);
  const state = randomHex(16);
  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/callback`,
    response_type: 'code',
    scope: 'identify',
    state,
  });
  return redirect(`https://discord.com/oauth2/authorize?${params}`, [cookie('oauth_state', state, 600)]);
}
