export async function onRequest({request,env}){
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
if(!env.LOG_DB||!env.LOG_PASSWORD)return new Response('Setup required',{status:503,headers});
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return new Response('Unauthorized',{status:401,headers});
if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
const {results}=await env.LOG_DB.prepare("SELECT body FROM template_parts WHERE module='mechanical' ORDER BY part").all();
if(!results.length)return new Response('기계실 양식 초기화 필요',{status:503,headers});
return new Response(results.map(r=>r.body).join('').replace(/<\/html\s*>/i,"<style id=\"log-navigation-style\">#log-navigation{display:block;width:100%;margin:0 0 12px;padding:12px;border:1px solid #174a88;border-radius:8px;background:#fff;color:#174a88;font:600 15px system-ui;cursor:pointer;box-sizing:border-box}@media print{#log-navigation{display:none!important}}</style><script>(function(){function add(){var app=document.getElementById('app')||document.body; if(!app||document.getElementById('log-navigation'))return;var b=document.createElement('button');b.id='log-navigation';b.type='button';b.textContent='← 일지 선택하기';b.addEventListener('click',function(){if(confirm('일지 선택 화면으로 돌아갈까요? 저장하지 않은 입력값은 사라질 수 있습니다.'))location.replace('/?menu=1');});app.prepend(b);}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',add);else add();})();</script></html>"),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}