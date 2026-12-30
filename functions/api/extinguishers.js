const heads={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:heads});
const fields=['position','appearance','seal','pressure'];
const answers=['','양호','불량','해당 없음'];
const string=(v,n)=>typeof v==='string'&&v.length<=n;
const quarter=v=>typeof v==='string'&&/^20\d{2}-Q[1-4]$/.test(v);
const day=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const month=v=>v===''||typeof v==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(v);
const code=v=>v===''||typeof v==='string'&&/^[A-Z]{4}[0-9]{4,5}$/.test(v);
const periodFor=d=>d.slice(0,4)+'-Q'+Math.ceil(Number(d.slice(5,7))/3);
function result(p){return fields.some(k=>p[k]==='불량')?'조치 필요':fields.every(k=>p[k])?'정상':'미확인'}
async function setup(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS extinguisher_inventory (id INTEGER PRIMARY KEY, zone TEXT NOT NULL, kind TEXT NOT NULL, floor TEXT NOT NULL, location TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', manufactured TEXT NOT NULL DEFAULT '')"),
 db.prepare("CREATE TABLE IF NOT EXISTS extinguisher_checks (period TEXT NOT NULL, id INTEGER NOT NULL REFERENCES extinguisher_inventory(id), code TEXT NOT NULL, manufactured TEXT NOT NULL, inspected TEXT NOT NULL, inspector TEXT NOT NULL, position TEXT NOT NULL, appearance TEXT NOT NULL, seal TEXT NOT NULL, pressure TEXT NOT NULL, result TEXT NOT NULL, notes TEXT NOT NULL, completed TEXT NOT NULL, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(period,id))"),
 db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS extinguisher_code_unique ON extinguisher_inventory(code) WHERE code <> ''")]);
}
export async function onRequest({request,env}){
 if(!env.LOG_DB||!env.LOG_PASSWORD)return response({error:'서버 설정이 필요합니다.'},503);
 if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return response({error:'로그인이 필요합니다.'},401);
 const db=env.LOG_DB,url=new URL(request.url),p=url.searchParams.get('period');
 try{
  await setup(db);
  if(request.method==='GET'){
   if(!quarter(p))return response({error:'점검 분기를 확인해 주세요.'},400);
   const {results}=await db.prepare("SELECT i.id,i.zone,i.kind,i.floor,i.location,CASE WHEN c.id IS NULL THEN i.code ELSE c.code END AS code,CASE WHEN c.id IS NULL THEN i.manufactured ELSE c.manufactured END AS manufactured,c.inspected,c.inspector,c.position,c.appearance,c.seal,c.pressure,c.result,c.notes,c.completed,c.updated FROM extinguisher_inventory i LEFT JOIN extinguisher_checks c ON c.id=i.id AND c.period=? ORDER BY i.id").bind(p).all();
   return response({rows:results,period:p});
  }
  if(request.method!=='POST'&&request.method!=='PUT')return response({error:'허용되지 않은 요청입니다.'},405);
  if(Number(request.headers.get('content-length')||0)>400000)return response({error:'파일 용량이 너무 큽니다.'},413);
  let body;try{const raw=await request.text();if(raw.length>400000)return response({error:'파일 용량이 너무 큽니다.'},413);body=JSON.parse(raw)}catch{return response({error:'입력 형식을 확인해 주세요.'},400)}
  if(request.method==='POST'){
   // The inventory is a private one-time import, never committed to the public repository.
   const all=body?.rows;
   if(!Array.isArray(all)||all.length!==636||new Set(all.map(r=>r.id)).size!==636||all.some(r=>!Number.isInteger(r.id)||r.id<1||r.id>636||!['zone','kind','floor','location'].every(k=>string(r[k],250)&&r[k].trim())))return response({error:'소화기 636개가 포함된 원본 목록을 선택하세요.'},400);
   const existing=await db.prepare('SELECT COUNT(*) AS count FROM extinguisher_inventory').first();
   if(existing.count!==0)return response({error:'이미 목록이 등록되었습니다. 기존 기록은 덮어쓰지 않습니다.'},409);
   const batches=[];
   for(let i=0;i<all.length;i+=18){const chunk=all.slice(i,i+18);batches.push(db.prepare('INSERT INTO extinguisher_inventory (id,zone,kind,floor,location) VALUES '+chunk.map(()=>'(?,?,?,?,?)').join(',')).bind(...chunk.flatMap(r=>[r.id,r.zone,r.kind,r.floor,r.location])))}
   await db.batch(batches);
   return response({count:all.length},201);
  }
  if(!quarter(p)||!body||!Number.isInteger(body.id)||body.id<1||body.id>636||!code(body.code)||!month(body.manufactured)||!day(body.inspected)||periodFor(body.inspected)!==p||!string(body.inspector,80)||!body.inspector.trim()||!fields.every(k=>answers.includes(body[k]))||!string(body.notes,1200)||!(body.completed===''||day(body.completed)&&body.completed>=body.inspected))return response({error:'입력 형식, 점검일, 점검자 또는 조치 완료일을 확인해 주세요.'},400);
  const existing=await db.prepare('SELECT id FROM extinguisher_inventory WHERE id=?').bind(body.id).first();
  if(!existing)return response({error:'등록되지 않은 소화기입니다.'},404);
  if(body.code&&await db.prepare('SELECT id FROM extinguisher_inventory WHERE code=? AND id<>?').bind(body.code,body.id).first())return response({error:'이미 다른 소화기에 등록된 식별번호입니다.'},409);
  const status=result(body);
  // A record contains its own snapshot, while identifiers carry forward to future rounds.
  await db.batch([
    db.prepare('UPDATE extinguisher_inventory SET code=?,manufactured=? WHERE id=?').bind(body.code,body.manufactured,body.id),
    db.prepare('INSERT INTO extinguisher_checks(period,id,code,manufactured,inspected,inspector,position,appearance,seal,pressure,result,notes,completed) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(period,id) DO UPDATE SET code=excluded.code,manufactured=excluded.manufactured,inspected=excluded.inspected,inspector=excluded.inspector,position=excluded.position,appearance=excluded.appearance,seal=excluded.seal,pressure=excluded.pressure,result=excluded.result,notes=excluded.notes,completed=excluded.completed,updated=CURRENT_TIMESTAMP').bind(p,body.id,body.code,body.manufactured,body.inspected,body.inspector,body.position,body.appearance,body.seal,body.pressure,status,body.notes,body.completed)
  ]);
  return response({result:status,updated:new Date().toISOString()});
 }catch(e){console.error('extinguisher endpoint error',e?.message);return response({error:'서버 저장 또는 조회에 실패했습니다. 잠시 후 다시 시도해 주세요.'},500)}
}
