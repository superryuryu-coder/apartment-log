export async function onRequest({request,env}){
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
if(!env.LOG_DB||!env.LOG_PASSWORD)return new Response('Setup required',{status:503,headers});
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return new Response('Unauthorized',{status:401,headers});
if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
const {results}=await env.LOG_DB.prepare("SELECT body FROM template_parts WHERE module='mechanical' ORDER BY part").all();
if(!results.length)return new Response('기계실 양식 초기화 필요',{status:503,headers});
// Start the new water-use accumulation period on the 14th, including that day's usage.
// Preserve actual meter readings and the previous-day reading on every date.
const html=results.map(r=>r.body).join('')
 .replaceAll('i<4?v>100:v<p.v[i]', 'i<4?v>100:i>=6&&v<p.v[i]')
 .replaceAll('n.min=i<4?0:p?.v[i]??0', 'n.min=i<6?0:p?.v[i]??0');
const totalExpression='round(v+(cycle(d)===cycle(prev(d))?p.cum[i]:0))';
const displayExpression='round(use+(cycle(d)===cycle(prev(d))?p.cum[i-6]:0))';
if(!html.includes(totalExpression)||!html.includes(displayExpression)){
 console.error('Mechanical water-total template anchors missing');
 return new Response('기계실 누계 계산 양식 확인 필요',{status:503,headers});
}
const adjusted=html
 .replace(totalExpression,'round(v+(Number(d.slice(8,10))===14?0:p.cum[i]))')
 .replace(displayExpression,'round(use+(Number(d.slice(8,10))===14?0:p.cum[i-6]))')
 .replace(/누계:\s*매월\s*\d+일\s*초기화/g,'시수 누계: 매월 14일 당일 사용량부터 새로 누적 · 전일/금일 지침 및 일사용량 유지');
return new Response(adjusted,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}