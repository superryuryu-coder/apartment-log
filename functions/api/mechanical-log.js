const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const previous=d=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()-1);return t.toISOString().slice(0,10)};
export async function onRequest({request,env}){
if(!env.LOG_DB||!env.LOG_PASSWORD)return reply({error:'서버 설정 필요'},503);
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return reply({error:'비밀번호 확인 필요'},401);
try{
const conf=await env.LOG_DB.prepare("SELECT body FROM module_config WHERE module='mechanical'").first();
if(!conf)return reply({error:'기계실 DB 초기화 필요'},503);
const C=JSON.parse(conf.body),row=await env.LOG_DB.prepare('SELECT body,revision FROM mechanical_logs WHERE id=1').first();
if(!row)return reply({error:'기계실 DB 초기화 필요'},503);
if(request.method==='GET')return reply({data:JSON.parse(row.body),revision:row.revision});
if(request.method!=='PUT')return reply({error:'허용되지 않는 요청'},405);
const raw=await request.text();if(raw.length>750000)return reply({error:'데이터 용량 초과'},413);
const {data,revision}=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data)||!Number.isInteger(revision))throw Error('잘못된 데이터');
let p=C.seed,pd=C.base;const clean={};
for(const d of Object.keys(data).sort()){
const r=data[d];if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<=C.base||previous(d)!==pd||!r||typeof r.confirmed!=='boolean')throw Error('날짜 또는 기록 오류');
if(!Array.isArray(r.v)||r.v.length!==8||r.v.some((v,i)=>typeof v!=='number'||!Number.isFinite(v)||v<0||(i<4?v>100:i>=6&&v<p[i])))throw Error('검침값 오류');
if(!Array.isArray(r.notes)||r.notes.length!==6||r.notes.some(x=>typeof x!=='string'||x.length>150)||['worker','weather','tank'].some(k=>typeof r[k]!=='string'||r[k].length>80))throw Error('기록 형식 오류');
let extra={};if(r.confirmed){if(!r.extra||typeof r.extra!=='object')throw Error('실측 확인값 누락');for(const [id,example] of Object.entries(C.extra)){const v=r.extra[id];if(typeof v!=='string'||!v.trim()||v.length>40)throw Error('실측 확인값 누락');if(example==='O'&&!['O','×','X'].includes(v))throw Error('점검 상태 오류');if(example!=='O'&&(!Number.isFinite(Number(v))||Number(v)<0))throw Error('실측값 오류');extra[id]=v}}
clean[d]={v:r.v,worker:r.worker,weather:r.weather,tank:r.tank,notes:r.notes,confirmed:r.confirmed,extra};p=r.v;pd=d;
}
const result=await env.LOG_DB.prepare('UPDATE mechanical_logs SET body=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(clean),revision).run();
if(result.meta.changes!==1)return reply({error:'다른 직원이 수정했습니다. 새로고침 후 다시 입력하세요.'},409);
return reply({revision:revision+1});
}catch(e){return reply({error:e.message},400)}
}