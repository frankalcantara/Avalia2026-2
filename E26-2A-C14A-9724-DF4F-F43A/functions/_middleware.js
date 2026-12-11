const routes = {
  '/api/me':['GET'], '/api/resume':['GET','PUT'], '/api/logout':['POST'],
  '/api/status':['GET'], '/api/auth/discord':['GET'], '/api/auth/discord/callback':['GET']
};
export async function onRequest(context) {
  let response;
  const path=new URL(context.request.url).pathname;
  try {
    if(path.startsWith('/api/')) {
      const allowed=routes[path];
      if(!allowed) response=Response.json({error:'not_found',message:'Rota não encontrada.'},{status:404});
      else if(!allowed.includes(context.request.method)) response=Response.json({error:'method_not_allowed',message:'Método não permitido.'},{status:405,headers:{Allow:allowed.join(', ')}});
    }
    if(!response) response=await context.next();
  }
  catch(error) {
    console.error('Request failed:',error?.name || 'Error');
    response=Response.json({error:'server_error',message:'Não foi possível concluir. Verifique a configuração do serviço e tente novamente.'},{status:503});
  }
  const result=new Response(response.body,response);
  result.headers.set('X-Content-Type-Options','nosniff');
  result.headers.set('Referrer-Policy','strict-origin-when-cross-origin');
  result.headers.set('X-Frame-Options','DENY');
  result.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(path.startsWith('/api/')) result.headers.set('Cache-Control','no-store');
  return result;
}
