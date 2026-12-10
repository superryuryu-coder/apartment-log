const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequest({request,env}){
 if(!env.LOG_DB||!env.LOG_PASSWORD)return reply({error:'서버 설정 필요'},503);
 if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return reply({error:'비밀번호 확인 필요'},401);
 const u=new URL(request.url),module=u.searchParams.get('module'),day=u.searchParams.get('day');
 if(!['electrical','mechanical'].includes(module)||!/^\d{4}-\d{2}-\d{2}$/.test(day||'')||Number.isNaN(Date.parse(day)))return reply({error:'일지 또는 날짜 오류'},400);
 if(!['GET','PUT','DELETE'].includes(request.method))return reply({error:'허용되지 않는 요청'},405);
 try{
  const db=env.LOG_DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS log_draft_fields (module TEXT NOT NULL, day TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(module,day,field))').run();
  if(request.method==='GET'){
   const {results}=await db.prepare('SELECT field,value FROM log_draft_fields WHERE module=? AND day=?').bind(module,day).all();
   return reply({fields:Object.fromEntries(results.map(r=>[r.field,r.value]))});
  }
  const raw=await request.text();if(raw.length>64000)return reply({error:'임시저장 용량 초과'},413);
  const {fields}=JSON.parse(raw);
  if(!fields||typeof fields!=='object'||Array.isArray(fields))return reply({error:'입력 형식 오류'},400);
  const entries=Object.entries(fields);
  const valid=module==='electrical'?/^(m(?:[0-9]|1[0-3])|ec\d+_\d+|worker|weather|note)$/:/^(v[0-7]|em\d+_\d+_\d+|worker|weather|tank|note[0-5])$/;
  if(entries.length>200||entries.some(([k,v])=>!valid.test(k)||typeof v!=='string'||v.length>2000))return reply({error:'임시저장 항목 오류'},400);
  if(entries.length){
   const payload=JSON.stringify(fields);
   if(request.method==='PUT')await db.prepare("INSERT INTO log_draft_fields(module,day,field,value) SELECT ?,?,key,value FROM json_each(?) WHERE 1 ON CONFLICT(module,day,field) DO UPDATE SET value=excluded.value").bind(module,day,payload).run();
   else await db.prepare("DELETE FROM log_draft_fields WHERE module=? AND day=? AND EXISTS (SELECT 1 FROM json_each(?) j WHERE j.key=log_draft_fields.field AND j.value=log_draft_fields.value)").bind(module,day,payload).run();
  }
  return reply({ok:true});
 }catch(e){return reply({error:'임시저장 처리 실패'},500)}
}