/* Local-only A4 PDF output. No readings leave this browser. */
(function(){
  "use strict";
  const mm=96/25.4, paperWidth=210*mm, paperHeight=297*mm;
  const mobile=/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||
    (navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  let pending=null, busy=false;
  const button=()=>document.getElementById("log-print-button");
  function status(message){
    let el=document.getElementById("log-pdf-status");
    if(!el){
      el=document.createElement("div");el.id="log-pdf-status";el.setAttribute("role","status");
      el.style.cssText="flex-basis:100%;font:13px/1.5 system-ui;color:#174a59";
      document.getElementById("apartment-log-nav")?.append(el);
    }
    el.textContent=message;
  }
  function reset(){
    pending=null;const b=button();if(b)b.textContent="A4 인쇄";status("");
  }
  document.addEventListener("input",()=>{if(pending)reset()},true);
  document.addEventListener("change",()=>{if(pending)reset()},true);
  document.addEventListener("click",e=>{
    if(pending&&e.target.closest("#app button"))reset();
  },true);
  function visible(el,css){return css.display!=="none"&&css.visibility!=="hidden"&&css.visibility!=="collapse"&&css.opacity!=="0"}
  function transparent(color){return !color||color==="transparent"||color==="rgba(0, 0, 0, 0)"}
  function paintPage(ctx,page){
    const doc=page.ownerDocument, win=doc.defaultView, origin=page.getBoundingClientRect();
    const rect=e=>{const r=e.getBoundingClientRect();return {x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height}};
    const css=e=>win.getComputedStyle(e);
    function text(node,style){
      if(!node.data.trim())return;
      ctx.font=style.fontStyle+" "+style.fontWeight+" "+style.fontSize+" "+style.fontFamily;
      ctx.fillStyle=style.color;ctx.textBaseline="alphabetic";ctx.textAlign="left";
      const metrics=ctx.measureText("한Ag");
      const size=parseFloat(style.fontSize);
      const ascent=metrics.fontBoundingBoxAscent||size*.84,descent=metrics.fontBoundingBoxDescent||size*.16;
      const range=doc.createRange();let offset=0;
      const chars=typeof Intl.Segmenter==="function"?Array.from(new Intl.Segmenter("ko",{granularity:"grapheme"}).segment(node.data),s=>s.segment):Array.from(node.data);
      for(const ch of chars){
        range.setStart(node,offset);offset+=ch.length;range.setEnd(node,offset);
        if(!ch.trim())continue;
        const r=range.getBoundingClientRect();
        if(r.width<.01||r.height<.01)continue;
        const y=r.top-origin.top+(r.height-ascent-descent)/2+ascent;
        ctx.fillText(ch,r.left-origin.left,y);
      }
    }
    function paint(el){
      const s=css(el);if(!visible(el,s))return;
      const r=rect(el);
      if(r.w<=0||r.h<=0)return;
      ctx.save();
      if(s.overflowX==="hidden"||s.overflowY==="hidden"||el===page){
        ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
      }
      if(!transparent(s.backgroundColor)){ctx.fillStyle=s.backgroundColor;ctx.fillRect(r.x,r.y,r.w,r.h)}
      const edges=[["Top",r.x,r.y,r.x+r.w,r.y],["Right",r.x+r.w,r.y,r.x+r.w,r.y+r.h],["Bottom",r.x,r.y+r.h,r.x+r.w,r.y+r.h],["Left",r.x,r.y,r.x,r.y+r.h]];
      for(const [side,x1,y1,x2,y2] of edges){
        const width=parseFloat(s["border"+side+"Width"])||0;
        if(width&&s["border"+side+"Style"]!=="none"&&!transparent(s["border"+side+"Color"])){
          ctx.strokeStyle=s["border"+side+"Color"];ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
        }
      }
      if(el.tagName==="IMG"&&el.complete&&el.naturalWidth){ctx.drawImage(el,r.x,r.y,r.w,r.h)}
      else for(const child of el.childNodes){
        if(child.nodeType===1)paint(child);
        else if(child.nodeType===3)text(child,s);
      }
      ctx.restore();
    }
    paint(page);return origin;
  }
  function jpegPDF(canvas){
    const data=atob(canvas.toDataURL("image/jpeg",.98).split(",")[1]);
    const jpg=Uint8Array.from(data,c=>c.charCodeAt(0));
    const enc=new TextEncoder(),chunks=[],offsets=[0];let size=0;
    function add(value){const bytes=typeof value==="string"?enc.encode(value):value;chunks.push(bytes);size+=bytes.length}
    function obj(n,body){offsets[n]=size;add(n+" 0 obj\n"+body+"\nendobj\n")}
    add("%PDF-1.4\n% A4 journal\n");
    obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
    obj(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
    offsets[4]=size;
    add("4 0 obj\n<< /Type /XObject /Subtype /Image /Width "+canvas.width+" /Height "+canvas.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpg.length+" >>\nstream\n");
    add(jpg);add("\nendstream\nendobj\n");
    const commands="q\n595.2756 0 0 841.8898 0 0 cm\n/Im0 Do\nQ\n";
    obj(5,"<< /Length "+commands.length+" >>\nstream\n"+commands+"endstream");
    const xref=size;add("xref\n0 6\n0000000000 65535 f \n");
    for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
    add("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
    return new Blob(chunks,{type:"application/pdf"});
  }
  async function buildPDF(snapshot){
    // A full-size isolated print layout, not the scaled mobile preview.
    const frame=document.createElement("iframe");
    frame.setAttribute("aria-hidden","true");
    frame.style.cssText="position:fixed;left:-10000px;top:0;width:"+paperWidth+"px;height:"+paperHeight+"px;border:0;pointer-events:none;visibility:hidden";
    document.body.append(frame);
    let canvas;
    try{
      const d=frame.contentDocument;
      d.open();d.write("<!doctype html><html lang='ko'><head><meta charset='utf-8'></head><body></body></html>");d.close();
      d.body.className="show";
      for(const original of document.querySelectorAll("style")){
        if(original.id==="xi-screen-ui")continue;
        const style=d.createElement("style");const raw=original.textContent;
        if(original.media&&original.media!=="print"&&original.media!=="all")continue;
        style.textContent=raw.replace(/@media\s+print\b/g,"@media all").replace(/@media\s+screen\b/g,"@media not all");
        d.head.append(style);
      }
      const style=d.createElement("style");
      style.textContent="html,body{visibility:visible!important;width:210mm!important;height:297mm!important;margin:0!important;padding:0!important;background:white!important;overflow:hidden!important;transform:none!important;zoom:1!important;-webkit-text-size-adjust:none!important;text-size-adjust:none!important}body .page-wrap{display:block!important;position:absolute!important;left:5mm!important;top:5mm!important;width:200mm!important;height:286.8mm!important;overflow:visible!important;padding:0!important;margin:0!important;transform:none!important}body .page,body.show .page{visibility:visible!important;display:block!important;position:relative!important;width:200mm!important;min-width:200mm!important;max-width:200mm!important;height:286.8mm!important;min-height:286.8mm!important;max-height:286.8mm!important;margin:0!important;transform:none!important;scale:none!important;zoom:1!important;box-shadow:none!important;overflow:hidden!important}.page .draft-mark,.page .notice,.page .reference-mark{display:none!important}";
      d.head.append(style);
      const wrap=d.createElement("div");wrap.className="page-wrap";d.body.append(wrap);const page=d.importNode(snapshot,true);page.classList.remove("log-test-page");wrap.append(page);
      await Promise.all(Array.from(d.images,img=>img.decode?img.decode().catch(()=>{}):Promise.resolve()));
      if(d.fonts)await d.fonts.ready;
      canvas=document.createElement("canvas");canvas.width=2480;canvas.height=3508;
      const ctx=canvas.getContext("2d",{alpha:false});
      if(!ctx)throw Error("PDF 캔버스를 열 수 없습니다.");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.scale(canvas.width/paperWidth,canvas.height/paperHeight);ctx.translate(5*mm,5*mm);
      const r=paintPage(ctx,page);
      if(r.width<700||r.height<1000)throw Error("A4 양식 크기를 확인할 수 없습니다.");
      return jpegPDF(canvas);
    }finally{frame.remove();if(canvas){canvas.width=1;canvas.height=1}}
  }
  async function openPDF(){
    const p=pending;if(!p)return false;
    const file=new File([p.blob],p.name,{type:"application/pdf"});
    if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file]});reset();return true}
      catch(e){if(e.name==="AbortError")return true;/* Fall back to the PDF viewer. */}
    }
    const url=URL.createObjectURL(p.blob);
    const a=document.createElement("a");a.href=url;a.download=p.name;a.target="_blank";a.rel="noopener";document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),120000);reset();return true;
  }
  window.logA4Mobile=mobile;
  window.logA4Ready=()=>!!pending;
  window.logA4Open=openPDF;
  window.logA4Build=buildPDF;
  window.logA4Output=async function(page,kind){
    if(!mobile){window.print();return}
    if(busy)return;
    busy=true;const b=button();if(b)b.disabled=true;
    status("A4 PDF 만드는 중…");
    try{
      const blob=await buildPDF(page);
      pending={blob,name:"시설일지-"+kind+"-"+(document.getElementById("date")?.value||new Date().toISOString().slice(0,10))+".pdf"};
      if(b)b.textContent="PDF 열기 · 인쇄";
      status("PDF 준비 완료. 같은 버튼을 다시 눌러 공유 메뉴에서 프린트를 선택하세요.");
    }catch(e){reset();status("PDF 생성 실패: "+e.message);alert("PDF를 생성하지 못했습니다. 다시 시도해 주세요.")}
    finally{busy=false;if(b)b.disabled=false}
  };
})();
