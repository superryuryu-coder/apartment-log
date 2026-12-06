const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const round=x=>Math.round(x*1e6)/1e6;
const prevDate=d=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()-1);return t.toISOString().slice(0,10)};
const cycle=d=>{const t=new Date(d+'T12:00:00Z');if(t.getUTCDate()<25)t.setUTCMonth(t.getUTCMonth()-1,1);return t.toISOString().slice(0,7)};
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
let p={v:C.seed,cum:C.cum},pd=base;
for(const d of Object.keys(data).sort()){
const r=data[d];
if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<=base||prevDate(d)!==pd||!r||typeof r.confirmed!=='boolean'||!r.extra||typeof r.extra!=='object')throw Error('날짜 또는 기록 형식 오류');
if(!Array.isArray(r.v)||r.v.length!==C.ratios.length||r.v.some((v,i)=>typeof v!=='number'||!Number.isFinite(v)||v<p.v[i]))throw Error('검침값 오류');
if(!r.confirmed)r.extra={};else if(C.extra.some(([id])=>typeof r.extra[id]!=='string'||!r.extra[id].trim()))throw Error('실측 확인값 누락');
const use=r.v.map((v,i)=>round(round(v-p.v[i])*C.ratios[i]));p={v:r.v,cum:use.map((v,i)=>round(v+(cycle(d)===cycle(pd)?p.cum[i]:0)))};pd=d;
}
const result=await env.LOG_DB.prepare('UPDATE logs SET body=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(data),revision).run();
if(result.meta.changes!==1)return reply({error:'다른 직원이 수정했습니다. 새로고침 후 다시 입력하세요.'},409);
return reply({revision:revision+1});
}catch(e){return reply({error:e.message},400)}
}