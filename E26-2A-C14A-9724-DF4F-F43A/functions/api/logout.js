import {session,csrf,cookie,fail} from '../_lib/security.js';
export async function onRequestPost({request,env}) {
  const current=await session(request,env);
  if(!current) return fail(401,'unauthorized','Sessão não encontrada.');
  if(!csrf(request,current)) return fail(403,'invalid_csrf','Sessão de segurança inválida. Atualize a página.');
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(current.token_hash).run();
  return Response.json({ok:true},{headers:{'Set-Cookie':cookie(request,'portfolio_session','',0)}});
}
