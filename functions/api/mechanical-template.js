export async function onRequest({request,env}){
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
if(!env.LOG_DB||!env.LOG_PASSWORD)return new Response('Setup required',{status:503,headers});
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return new Response('Unauthorized',{status:401,headers});
if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
const {results}=await env.LOG_DB.prepare("SELECT body FROM template_parts WHERE module='mechanical' ORDER BY part").all();
if(!results.length)return new Response('기계실 양식 초기화 필요',{status:503,headers});
return new Response(results.map(r=>r.body).join('').replaceAll('i<4?v>100:v<p.v[i]', 'i<4?v>100:i>=6&&v<p.v[i]').replaceAll('n.min=i<4?0:p?.v[i]??0', 'n.min=i<6?0:p?.v[i]??0'),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}