export async function onRequest({request,env}){
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
if(!env.LOG_DB||!env.LOG_PASSWORD)return new Response('Setup required: '+[!env.LOG_DB?'LOG_DB':null,!env.LOG_PASSWORD?'LOG_PASSWORD':null].filter(Boolean).join(', '),{status:503,headers});
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return new Response('Unauthorized',{status:401,headers});
if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
const {results}=await env.LOG_DB.prepare("SELECT body FROM template_parts WHERE module='electrical' ORDER BY part").all();
if(!results.length)return new Response('Template missing',{status:503,headers});
return new Response(results.map(r=>r.body).join(''),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}