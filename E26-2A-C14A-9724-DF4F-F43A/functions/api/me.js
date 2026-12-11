import {session,user} from '../_lib/security.js';
import {emptyResume} from '../_lib/resume.js';
export async function onRequestGet({request,env}) {
  const current=await session(request,env);
  if(!current) return Response.json({user:null,csrfToken:null,resume:null});
  const row=await env.DB.prepare('SELECT content,updated_at FROM resumes WHERE user_id=?').bind(current.user_id).first();
  return Response.json({user:user(current),csrfToken:current.csrf_token,resume:row?JSON.parse(row.content):emptyResume(current.username),updatedAt:row?.updated_at||null});
}
