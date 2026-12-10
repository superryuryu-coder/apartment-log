window.installLogDraft=function(module){
 const $=id=>document.getElementById(id), key='log-draft-pending-v1-'+module;
 const allowed=module==='electrical'?/^(m(?:[0-9]|1[0-3])|ec\d+_\d+|worker|weather|note)$/:/^(v[0-7]|em\d+_\d+_\d+|worker|weather|tank|note[0-5])$/;
 let pending={};try{pending=JSON.parse(sessionStorage.getItem(key)||'{}')||{}}catch(_){}
 let timer,inflight=null,sequence=0,applying=false,touched=new Set();
 const day=()=>$('date').value, valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d);
 const status=document.createElement('div');status.id='log-draft-status';status.setAttribute('role','status');status.style.cssText='font:600 13px system-ui;color:#25624e;margin:8px 0;line-height:1.5';status.textContent='자동 임시저장 사용 중';
 $('msg').before(status);
 const style=document.createElement('style');style.textContent='@media print{#log-draft-status{display:none!important}}';document.head.append(style);
 const say=t=>{status.textContent=t};
 function persist(){try{sessionStorage.setItem(key,JSON.stringify(pending))}catch(_){}}
 function has(){return Object.keys(pending).some(d=>Object.keys(pending[d]||{}).length)}
 async function request(method,d,fields){
  const password=sessionStorage.getItem('log-password');if(!password)throw Error('로그인 필요');
  const r=await fetch('/api/draft?module='+module+'&day='+encodeURIComponent(d),{method,headers:{'X-Log-Password':password,'Content-Type':'application/json'},body:fields===undefined?undefined:JSON.stringify({fields}),cache:'no-store',keepalive:fields!==undefined});
  if(!r.ok)throw Error('서버 임시저장 실패 ('+r.status+')');return r.json();
 }
 function schedule(ms=600){clearTimeout(timer);timer=setTimeout(()=>flush(),ms)}
 function queue(d,id,value){if(!valid(d)||!allowed.test(id))return;touched.add(id);(pending[d]??={})[id]=value;persist();say('자동 임시저장 중…');schedule()}
 function flush(){
  clearTimeout(timer);
  if(inflight)return inflight;
  if(!has())return Promise.resolve(true);
  inflight=(async()=>{
   try{
    while(has()){
     const d=Object.keys(pending).find(k=>Object.keys(pending[k]||{}).length), fields={...pending[d]};
     await request('PUT',d,fields);
     for(const [k,v] of Object.entries(fields))if(pending[d]?.[k]===v)delete pending[d][k];
     if(!Object.keys(pending[d]||{}).length)delete pending[d];persist();
    }
    say('자동 임시저장 완료 · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}));return true;
   }catch(e){say('서버 임시저장 실패 · 현재 탭에서 보관 중, 재시도합니다');schedule(4000);return false}
  })().finally(()=>{inflight=null});
  return inflight;
 }
 function apply(fields,skip){
  applying=true;
  try{for(const [id,value] of Object.entries(fields||{})){
   if(!allowed.test(id)||skip?.has(id))continue;
   const el=$(id);if(el&&el.value!==value){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))}
  }}finally{applying=false}
 }
 function restore(){
  const d=day(),n=++sequence;touched=new Set();if(!valid(d))return;
  const local={...pending[d]};apply(local);for(const k of Object.keys(local))touched.add(k);
  request('GET',d).then(r=>{
   if(n!==sequence||day()!==d)return;
   apply(r.fields,touched);apply(pending[d]);
   if(has())schedule(0);else say(Object.keys(r.fields||{}).length?'작성 중인 임시저장 기록 불러옴':'자동 임시저장 사용 중');
  }).catch(()=>{if(n===sequence)say('임시저장 기록 불러오기 실패 · 연결 확인');if(has())schedule(4000)});
 }
 function input(e){const el=e.target;if(!applying&&el?.id&&allowed.test(el.id)&&!el.disabled)queue(day(),el.id,el.value)}
 document.addEventListener('input',input);
 document.addEventListener('change',e=>{if(e.target.id==='date'){flush();return}input(e);if(allowed.test(e.target.id||''))flush()});
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('button');if(!b||!['ok','allok'].includes(b.id))return;
  const d=day(),before=snapshot();
  setTimeout(()=>{if(day()!==d)return;for(const [id,value] of Object.entries(snapshot()))if(before[id]!==value)queue(d,id,value)},0);
 },true);
 function snapshot(){return Object.fromEntries([...document.querySelectorAll('input[id],textarea[id],select[id]')].filter(el=>allowed.test(el.id)&&!el.disabled).map(el=>[el.id,el.value]))}
 async function finish(d,fields,confirmed){
  if(!confirmed)fields=Object.fromEntries(Object.entries(fields).filter(([id])=>!id.startsWith('e')||id===''));
  try{await request('DELETE',d,fields)}catch(_){say('최종 저장 완료 · 임시저장 정리 실패')}
 }
 addEventListener('online',()=>{if(has())flush()});
 addEventListener('pagehide',()=>{if(has())flush()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&has())flush()});
 addEventListener('beforeunload',e=>{if(has()){e.preventDefault();e.returnValue=''}});
 if(has())schedule(0);
 return {restore,flush,snapshot,finish,say,has};
};