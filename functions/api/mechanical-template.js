export async function onRequest({request,env}){
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
if(!env.LOG_DB||!env.LOG_PASSWORD)return new Response('Setup required',{status:503,headers});
if(request.headers.get('X-Log-Password')!==env.LOG_PASSWORD)return new Response('Unauthorized',{status:401,headers});
if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
const {results}=await env.LOG_DB.prepare("SELECT body FROM template_parts WHERE module='mechanical' ORDER BY part").all();
if(!results.length)return new Response('기계실 양식 초기화 필요',{status:503,headers});
// Start the new water-use accumulation period on the 14th, including that day's usage.
// Preserve actual meter readings and the previous-day reading on every date.
// One-time new accumulation start on 2026-12-15, as requested.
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
 .replace(totalExpression,'round(v+((d===\'2026-12-15\'||Number(d.slice(8,10))===14)?0:p.cum[i]))')
 .replace(displayExpression,'round(use+((d===\'2026-12-15\'||Number(d.slice(8,10))===14)?0:p.cum[i-6]))')
 .replace(/누계:\s*매월\s*\d+일\s*초기화/g,'시수 누계: 매월 14일 당일 사용량부터 새로 누적 · 전일/금일 지침 및 일사용량 유지');
const recoverySource="\nfunction installPreviousRecovery(){\n const btn=document.createElement('button');btn.type='button';btn.id='recover-previous-mechanical';btn.textContent='누락된 전일 기록 확인 / 복구';\n $('msg').before(btn);\n const nextDay=d=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+1);return t.toISOString().slice(0,10)};\n btn.onclick=async()=>{\n  if(busy||!ready){msg('서버 연결 완료 후 다시 시도하세요.');return}\n  const target=$('date').value; if(!target||target<=C.base)return;\n  busy=true;btn.disabled=true;$('date').disabled=true;\n  try{\n   const latest=await api('GET'),next={...latest.data},recovered=[],missing=[];\n   const refreshPrevious=()=>{\n    const p=calculate(records)[prev(target)];\n    if(!p)return false;\n    names.forEach((_,i)=>{const el=$('v'+i);const label=el?.closest('label')?.querySelector('small');if(label)label.textContent='전일 '+p.v[i];if(el)el.min=i<6?0:p.v[i]});\n    showCalc();return true;\n   };\n   for(let day=nextDay(C.base);day<target;day=nextDay(day)){\n    if(Object.hasOwn(next,day))continue;\n    const response=await fetch('/api/draft?module=mechanical&day='+encodeURIComponent(day),{headers:{'X-Log-Password':sessionStorage.getItem('log-password')||''},cache:'no-store'});\n    if(!response.ok)throw Error(day+' 임시저장 조회 실패');\n    const fields=(await response.json()).fields||{};\n    const keys=names.map((_,i)=>'v'+i);\n    const absent=keys.filter((k,i)=>typeof fields[k]!=='string'||!fields[k].trim()||!Number.isFinite(Number(fields[k]))||Number(fields[k])<0||(i<4&&Number(fields[k])>100));\n    if(absent.length){missing.push(day+' ('+absent.length+'개 검침값 없음)');continue}\n    const v=keys.map(k=>Number(fields[k]));\n    next[day]={v,worker:fields.worker||'',weather:fields.weather||'',tank:fields.tank||'',notes:Array.from({length:6},(_,i)=>fields['note'+i]||''),confirmed:false,extra:{}};\n    recovered.push({day,v});\n   }\n   if(missing.length){msg('복구 보류: '+missing.join(', ')+' · 해당 날짜의 실제 검침값을 원본에서 확인해 입력 후 저장하세요. 기존 데이터는 변경하지 않았습니다.');return}\n   if(!recovered.length){records=latest.data;revision=latest.revision;msg(refreshPrevious()?'전일 기록 확인 완료. 현재 입력값을 유지했습니다.':'전일 기록을 찾을 수 없습니다.');return}\n   calculate(next);\n   const detail=recovered.map(r=>r.day+'\\n'+names.map((name,i)=>name+': '+r.v[i]).join('\\n')).join('\\n\\n');\n   if(!confirm('서버에 임시저장된 다음 검침값이 실제 측정값과 일치하는지 확인하세요. 확인하면 누락된 날짜의 검침 기록만 저장합니다. 기타 설비 점검은 미확인 상태로 유지됩니다.\\n\\n'+detail)){msg('복구 취소 · 기존 데이터 유지');return}\n   const result=await api('PUT',{data:next,revision:latest.revision});\n   records=next;revision=result.revision;refreshPrevious();\n   msg('검침 기록 복구 완료: '+recovered.map(r=>r.day).join(', ')+' · 현재 입력값은 유지했습니다. 인쇄를 다시 시도하세요.');\n  }catch(e){msg('전일 기록 복구 실패: '+e.message+' · 기존 입력값을 유지했습니다.')}\n  finally{busy=false;btn.disabled=false;$('date').disabled=false}\n };\n}\ninstallPreviousRecovery();\n";
const recoveryAnchor=" $('date').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());connect();".trim();
const withRecovery=adjusted.includes(recoveryAnchor)?adjusted.replace(recoveryAnchor,()=>recoverySource+'\n'+recoveryAnchor):adjusted;
const previewRecordSource="function mechanicalPreviewRecord(d,dr){\n const prior=prev(d);\n if(prior===C.base||Object.hasOwn(records,prior))return calculate({...records,[d]:dr})[d];\n // An unsaved/missing prior-day record must never be interpreted as a zero reading.\n if(d<=C.base||!Array.isArray(dr.v)||dr.v.length!==8||dr.v.some((v,i)=>!Number.isFinite(v)||v<0||(i<4&&v>100)))throw Error('금일 검침값 오류');\n return {...dr,previous:Array(8).fill('미확인'),use:['미확인','미확인'],cum:['미확인','미확인'],missingPrevious:true};\n}\nfunction mechanicalPrintGap(r,d){\n let mark=document.getElementById('mechanical-print-gap');\n if(!mark){\n  mark=document.createElement('div');mark.id='mechanical-print-gap';mark.className='reference-mark';\n  mark.style.cssText='position:absolute;left:7mm;right:56mm;bottom:4mm;font-size:7pt;color:#333;line-height:1.15';\n  document.querySelector('.page').append(mark);\n }\n mark.hidden=!r.missingPrevious;\n mark.textContent=r.missingPrevious?'전일('+prev(d)+') 검침 미확인 · 일사용량 및 누계 산출 불가':'';\n if(r.missingPrevious)msg('전일 기록 없음 · 금일 실측값만 출력합니다. 시수 전일지침·일사용량·누계는 미확인으로 표시합니다.');\n}\n";
const previewAnchor='function preview(){';
const calculationAnchor='r=calculate({...records,[d]:dr})[d];';
const finalAnchor="document.body.classList.add('show');resize();return true";
const oldPrint="$('print').onclick=async()=>{if(await save()&&preview())window.print()}";
const newPrint="$('print').onclick=async()=>{const d=$('date').value;if(prev(d)!==C.base&&!Object.hasOwn(records,prev(d))){if(window.logPrint)window.logPrint();else if(preview())window.print();return}if(await save()&&preview()){if(window.logPrint)window.logPrint();else window.print()}}";
let printable=withRecovery;
if([previewAnchor,calculationAnchor,finalAnchor,oldPrint].every(a=>printable.includes(a))){
 printable=printable.replace(previewAnchor,()=>previewRecordSource+previewAnchor)
  .replace(calculationAnchor,'r=mechanicalPreviewRecord(d,dr);')
  .replace(finalAnchor,()=> 'mechanicalPrintGap(r,d);'+finalAnchor)
  .replace(oldPrint,()=>newPrint);
}else console.error('Mechanical preview fallback anchors missing');
return new Response(printable,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}