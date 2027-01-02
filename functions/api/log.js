const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
function calculateElectrical(data,base,C){
 const round=x=>Math.round(x*1e6)/1e6;
 const previous=d=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()-1);return t.toISOString().slice(0,10)};
 const cycle=d=>{const t=new Date(d+'T12:00:00Z');if(t.getUTCDate()<25)t.setUTCMonth(t.getUTCMonth()-1,1);return t.toISOString().slice(0,7)};
 const count=C.ratios.length;
 const numbers=a=>Array.isArray(a)&&a.length===count&&a.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
 const equal=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-6);
 let out={[base]:{v:C.seed,cum:C.cum}},last=out[base];
 for(const d of Object.keys(data).sort()){
  const r=data[d];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<=base||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d||!r||!numbers(r.v))throw Error(d+' 검침값 또는 날짜 오류');
  if(r.v.some((v,i)=>v<last.v[i]))throw Error(d+' 검침값이 이전 기록보다 작습니다.');
  const pd=previous(d),p=out[pd],paper=r.paper;
  if(paper!==undefined&&(!paper||paper.source!=='printed-log'||!numbers(paper.prev)||!numbers(paper.cum)))throw Error(d+' 인쇄본 복구값 형식 오류');
  if(paper&&(paper.prev.some((v,i)=>v>r.v[i])||(!p&&paper.prev.some((v,i)=>v<last.v[i]))||(p&&!equal(paper.prev,p.v))))throw Error(d+' 인쇄본 전일지침이 저장 기록과 맞지 않습니다.');
  const prev=p?.v||paper?.prev||Array(count).fill(null);
  const diff=r.v.map((v,i)=>prev[i]===null?null:round(v-prev[i]));
  const use=diff.map((v,i)=>v===null?null:round(v*C.ratios[i]));
  const cum=use.map((v,i)=>v===null?null:cycle(d)!==cycle(pd)?v:p?.cum?.[i]!=null?round(v+p.cum[i]):null);
  if(paper&&paper.cum.some((v,i)=>use[i]===null||v<use[i]||(cum[i]!==null&&Math.abs(v-cum[i])>=1e-6)))throw Error(d+' 인쇄본 누계가 계산값과 맞지 않습니다.');
  out[d]={...r,prev,diff,use,cum:paper?paper.cum:cum};
  last=out[d];
 }
 return out;
}
export async function onRequest({request,env}){
if(!env.LOG_DB||!env.LOG_PASSWORD)return reply({error:'서버 설정 필요'},503);
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return reply({error:'비밀번호 확인 필요'},401);
try{
const row=await env.LOG_DB.prepare('SELECT body,revision FROM logs WHERE id=1').first();
const conf=await env.LOG_DB.prepare("SELECT body FROM module_config WHERE module='electrical'").first();
if(!row||!conf)return reply({error:'DB 초기화 필요'},503);
const {base,C}=JSON.parse(conf.body);
if(request.method==='GET')return reply({data:JSON.parse(row.body),revision:row.revision});
if(request.method!=='PUT')return reply({error:'허용되지 않는 요청'},405);
const raw=await request.text();if(raw.length>1000000)return reply({error:'데이터 용량 초과'},413);
const {data,revision}=JSON.parse(raw);
if(!data||typeof data!=='object'||Array.isArray(data)||!Number.isInteger(revision))throw Error('잘못된 데이터');
const existing=JSON.parse(row.body);
if(Object.keys(existing).some(d=>!Object.hasOwn(data,d)))throw Error('기존 저장 기록 삭제 방지: 현재 기록을 포함한 백업만 복원할 수 있습니다.');
for(const d of Object.keys(data)){
 const r=data[d];if(!r||typeof r.confirmed!=='boolean'||!r.extra||typeof r.extra!=='object'||Array.isArray(r.extra))throw Error(d+' 기록 형식 오류');
 if(!r.confirmed)r.extra={};else if(C.extra.some(([id])=>typeof r.extra[id]!=='string'||!r.extra[id].trim()))throw Error(d+' 실측 확인값 누락');
}
calculateElectrical(data,base,C);
const result=await env.LOG_DB.prepare('UPDATE logs SET body=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(data),revision).run();
if(result.meta.changes!==1)return reply({error:'다른 직원이 수정했습니다. 새로고침 후 다시 입력하세요.'},409);
return reply({revision:revision+1});
}catch(e){return reply({error:e.message},400)}
}