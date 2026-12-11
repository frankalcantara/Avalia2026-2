import {randomToken,hash,sign,cookie,fail,oauthConfigured} from '../../_lib/security.js';
export async function onRequestGet({request,env}) {
  if (!oauthConfigured(env)) return fail(503,'oauth_not_configured','O login Discord ainda não está configurado.');
  const state=randomToken();
  const now=Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM oauth_states WHERE expires_at<=?').bind(now),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
    env.DB.prepare('INSERT INTO oauth_states(state_hash,expires_at) VALUES (?,?)').bind(await hash(state),now+600000)
  ]);
  const url=new URL(request.url);
  const authorize=new URL('https://discord.com/oauth2/authorize');
  authorize.searchParams.set('client_id',env.DISCORD_CLIENT_ID);
  authorize.searchParams.set('redirect_uri',new URL('/api/auth/discord/callback',url.origin).href);
  authorize.searchParams.set('response_type','code');
  authorize.searchParams.set('scope','identify');
  authorize.searchParams.set('state',state);
  return new Response(null,{status:302,headers:{Location:authorize.href,'Set-Cookie':cookie(request,'portfolio_oauth_state',await sign(state,env),600)}});
}
