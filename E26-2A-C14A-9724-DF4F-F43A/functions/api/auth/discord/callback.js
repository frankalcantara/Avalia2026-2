import {randomToken,hash,sign,verify,cookieValue,cookie,fail,oauthConfigured} from '../../../_lib/security.js';
export async function onRequestGet({request,env}) {
  if (!oauthConfigured(env)) return fail(503,'oauth_not_configured','O login Discord ainda não está configurado.');
  const url=new URL(request.url);
  const state=url.searchParams.get('state');
  const saved=await verify(cookieValue(request,'portfolio_oauth_state'),env);
  const headers=new Headers();
  headers.append('Set-Cookie',cookie(request,'portfolio_oauth_state','',0));
  function redirect(error) {
    headers.set('Location',error?'/?auth_error='+encodeURIComponent(error):'/?login=success');
    return new Response(null,{status:302,headers});
  }
  if (!state || saved!==state) return redirect('invalid_state');
  const consumed=await env.DB.prepare('DELETE FROM oauth_states WHERE state_hash=? AND expires_at>? RETURNING state_hash').bind(await hash(state),Date.now()).first();
  if (!consumed) return redirect('expired_state');
  const code=url.searchParams.get('code');
  if (url.searchParams.has('error') || !code) return redirect('access_denied');
  try {
    const tokenResponse=await fetch('https://discord.com/api/oauth2/token',{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:env.DISCORD_CLIENT_ID,client_secret:env.DISCORD_CLIENT_SECRET,grant_type:'authorization_code',code,redirect_uri:new URL('/api/auth/discord/callback',url.origin).href}),
      signal:AbortSignal.timeout(10000)
    });
    if(!tokenResponse.ok) return redirect('token_exchange_failed');
    const tokenData=await tokenResponse.json();
    if(typeof tokenData.access_token!=='string') return redirect('token_exchange_failed');
    const profileResponse=await fetch('https://discord.com/api/users/@me',{headers:{Authorization:`Bearer ${tokenData.access_token}`},signal:AbortSignal.timeout(10000)});
    if(!profileResponse.ok) return redirect('fetch_user_failed');
    const profile=await profileResponse.json();
    if(!/^\d{5,25}$/.test(profile.id) || typeof profile.username!=='string') return redirect('invalid_profile');
    const avatar=typeof profile.avatar==='string' && /^[a-zA-Z0-9_]+$/.test(profile.avatar)
      ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
      : 'https://cdn.discordapp.com/embed/avatars/0.png';
    const token=randomToken();
    const csrf=randomToken();
    const signed=await sign(token,env);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO discord_users(user_id,username,avatar) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,avatar=excluded.avatar,updated_at=CURRENT_TIMESTAMP').bind(profile.id,profile.username,avatar),
      env.DB.prepare('INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES (?,?,?,?)').bind(await hash(token),profile.id,csrf,Date.now()+604800000)
    ]);
    headers.append('Set-Cookie',cookie(request,'portfolio_session',signed,604800));
    return redirect();
  } catch(error) {
    console.error('Discord callback failed:',error?.name || 'Error');
    return redirect('service_unavailable');
  }
}
