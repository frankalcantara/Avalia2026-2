import {session,csrf,fail} from '../_lib/security.js';
import {validateResume} from '../_lib/resume.js';
// Covers the maximum validated fields, including multibyte UTF-8 text.
const MAX_RESUME_BYTES=512*1024;
export async function onRequestGet({request,env}) {
  const userId=new URL(request.url).searchParams.get('user');
  if(!/^\d{5,25}$/.test(userId||'')) return fail(400,'invalid_user','Identificador inválido.');
  const row=await env.DB.prepare('SELECT content,updated_at FROM resumes WHERE user_id=? AND published=1').bind(userId).first();
  if(!row) return fail(404,'resume_not_found','Currículo não encontrado ou não publicado.');
  return Response.json({resume:JSON.parse(row.content),updatedAt:row.updated_at});
}
export async function onRequestPut({request,env}) {
  const current=await session(request,env);
  if(!current) return fail(401,'unauthorized','Entre com o Discord para salvar seu currículo.');
  if(!csrf(request,current)) return fail(403,'invalid_csrf','Sessão de segurança inválida. Atualize a página.');
  const mediaType=request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if(mediaType!=='application/json') return fail(415,'invalid_content_type','Envie application/json.');
  if(Number(request.headers.get('Content-Length'))>MAX_RESUME_BYTES) return fail(413,'too_large','Currículo muito grande.');
  const reader=request.body?.getReader();
  if(!reader) return fail(400,'invalid_body','Corpo JSON obrigatório.');
  let size=0;
  const chunks=[];
  while(true) {
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.byteLength;
    if(size>MAX_RESUME_BYTES) {await reader.cancel();return fail(413,'too_large','Currículo muito grande.');}
    chunks.push(value);
  }
  const body=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
  let resume;
  try {resume=validateResume(JSON.parse(new TextDecoder().decode(body)));}
  catch(error){return fail(400,'invalid_resume',error instanceof SyntaxError?'JSON inválido.':error.message);}
  const row=await env.DB.prepare('INSERT INTO resumes(user_id,content,published) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET content=excluded.content,published=excluded.published,updated_at=CURRENT_TIMESTAMP RETURNING updated_at').bind(current.user_id,JSON.stringify(resume),resume.published?1:0).first();
  return Response.json({ok:true,resume,updatedAt:row.updated_at});
}
