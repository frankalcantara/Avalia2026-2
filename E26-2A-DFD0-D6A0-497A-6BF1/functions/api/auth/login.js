import { cookie, randomToken, redirect, STATE_COOKIE } from '../../_lib/shared.js';

export async function onRequestGet({request, env}) {
  const clientId = env.DISCORD_CLIENT_ID;
  const callback = env.DISCORD_REDIRECT_URI;
  if (!clientId || !callback) return new Response('O login com Discord ainda não foi configurado.', { status:503 });
  const challenge = randomToken();
  const target = new URL('https://discord.com/oauth2/authorize');
  target.searchParams.set('client_id', clientId);
  target.searchParams.set('redirect_uri', callback);
  target.searchParams.set('response_type', 'code');
  target.searchParams.set('scope', 'identify');
  target.searchParams.set('state', challenge);
  return redirect(target.href, [cookie(STATE_COOKIE, challenge, 600, request)]);
}
