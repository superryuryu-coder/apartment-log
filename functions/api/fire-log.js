const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequest({request,env}){
 if(!env.LOG_DB||!env.LOG_PASSWORD)return reply({error:'서버 설정 필요'},503);
 if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return reply({error:'비밀번호 확인 필요'},401);
 const day=new URL(request.url).searchParams.get('day')||'';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)return reply({error:'날짜 오류'},400);
 if(!['GET','PUT'].includes(request.method))return reply({error:'허용되지 않는 요청'},405);
 try{
  const db=env.LOG_DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS fire_logs(day TEXT PRIMARY KEY,body TEXT NOT NULL,revision INTEGER NOT NULL)').run();
  if(request.method==='GET'){
   const row=await db.prepare('SELECT body,revision FROM fire_logs WHERE day=?').bind(day).first();
   return reply({record:row?JSON.parse(row.body):null,revision:row?row.revision:0});
  }
  const raw=await request.text();if(raw.length>16000)return reply({error:'용량 초과'},413);
  let payload;try{payload=JSON.parse(raw)}catch(_){return reply({error:'잘못된 입력'},400)}
  const {record:r,revision}=payload||{};
  const limits={worker:30,weather:30,issue:300,action:300};
  if(!Number.isInteger(revision)||revision<0||!r||typeof r!=='object'||Object.entries(limits).some(([k,max])=>typeof r[k]!=='string'||r[k].length>max)||!Array.isArray(r.checks)||r.checks.length!==15||r.checks.some(v=>!['','○','△','X'].includes(v)))return reply({error:'기록 형식 오류'},400);
  const clean={worker:r.worker,weather:r.weather,issue:r.issue,action:r.action,checks:r.checks};
  const body=JSON.stringify(clean);
  const result=revision===0?await db.prepare('INSERT INTO fire_logs(day,body,revision) VALUES(?,?,1) ON CONFLICT(day) DO NOTHING').bind(day,body).run():await db.prepare('UPDATE fire_logs SET body=?,revision=revision+1 WHERE day=? AND revision=?').bind(body,day,revision).run();
  if(result.meta.changes!==1)return reply({error:'다른 직원이 수정했습니다. 현재 입력을 별도로 보관한 후 새로고침하세요.'},409);
  return reply({revision:revision+1});
 }catch(e){return reply({error:'방화관리일지 저장 또는 조회 실패'},500)}
}
