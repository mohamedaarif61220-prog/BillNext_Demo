"use strict";
function signatureFields(){
  if(hosted && !connectionOwner)return "";
  return `<section class="panel editor"><h2>Signature</h2>
    <div class="signatureForm">
      <input type="file" hidden id="sigFile" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf">
      <button type="button" id="sigPick"></button>
      <div><p>Shown on invoice previews, printed bills and shared PDFs, including reprints.</p>
      <div class="hint">JPG, PNG, WebP or PDF (first page) · Up to 5 MB</div>
      <button type="button" class="text-link" id="sigClear">Remove signature</button></div>
    </div><div id="sigInfo" role="status"></div></section>`;
}
function bindSignature(){
  const pick=$("#sigPick");
  if(!pick)return;
  const file=$("#sigFile"),clear=$("#sigClear"),info=$("#sigInfo");
  function update(){
    const sig=db.settings.signature;
    pick.innerHTML=sig?`<img src="${esc(sig)}" alt="Saved signature">Change signature`:"+ Add Signature";
    clear.hidden=!sig;
  }
  update();
  pick.onclick=()=>file.click();
  async function persist(data){
    if(busy)return;
    busy=true;
    try{
      accept(await api({action:"signature",data}));
      closeModal();
      update();
      toast(data?"Signature saved":"Signature removed");
    }finally{busy=false;}
  }
  clear.onclick=()=>modal("Remove signature?","<p>New invoices and reprints will no longer display this signature.</p>",()=>persist(""),"Remove");
  file.onchange=async()=>{
    const f=file.files[0];
    file.value="";
    if(!f)return;
    pick.disabled=clear.disabled=true;
    info.textContent="Preparing preview…";
    try{
      if(f.size>5242880)throw Error("Choose a file up to 5 MB.");
      const source=document.createElement("canvas"),ctx=source.getContext("2d");
      if(f.type==="application/pdf"||/\.pdf$/i.test(f.name)){
        const pdf=await import("/pdf.min.mjs");
        pdf.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
        const task=pdf.getDocument({data:await f.arrayBuffer(),isEvalSupported:false,useWasm:false});
        try{
          const doc=await task.promise,page=await doc.getPage(1);
          const base=page.getViewport({scale:1});
          const viewport=page.getViewport({scale:Math.min(4,2100/Math.max(base.width,base.height))});
          source.width=Math.ceil(viewport.width);source.height=Math.ceil(viewport.height);
          await page.render({canvasContext:ctx,viewport}).promise;
        }finally{await task.destroy();}
      }else{
        if(!["image/png","image/jpeg","image/webp"].includes(f.type))throw Error("Choose a photo or PDF.");
        const img=await createImageBitmap(f);
        const scale=Math.min(1,2100/Math.max(img.width,img.height));
        source.width=Math.max(1,Math.round(img.width*scale));source.height=Math.max(1,Math.round(img.height*scale));
        ctx.drawImage(img,0,0,source.width,source.height);img.close();
      }
      info.textContent="";
      if(pick.isConnected)cropSignature(source,persist);
    }catch(e){info.textContent=f.size>5242880?"Choose a file up to 5 MB.":"Could not read this file. Try a clear photo or an unlocked PDF.";}
    finally{pick.disabled=clear.disabled=false;}
  };
}
function cropSignature(source,persist){
  let box=null,start=null;
  modal("Select your signature",`<p>Drag around the signature. Only the preview below will be saved for ${esc(db.settings.name)}.</p>
    <canvas id="sigSource" aria-label="Drag to select a rectangle"></canvas>
    <button type="button" class="text-link" id="sigAll">Use whole image</button>
    <canvas id="sigPreview" hidden></canvas>`,async()=>{
      if(!box||start)throw Error("Select a signature area.");
      for(const width of [640,480,360,260,180]){
        draw(width);
        const url=preview.toDataURL("image/png");
        if(url.length<=80000)return persist(url);
      }
      throw Error("Select a smaller area.");
    },"Save signature");
  const canvas=$("#sigSource"),preview=$("#sigPreview"),submit=$("#modform [type=submit]");
  submit.disabled=true;
  canvas.width=source.width;canvas.height=source.height;
  const ctx=canvas.getContext("2d");
  ctx.drawImage(source,0,0);
  function draw(limit=640){
    const {x,y,w,h}=box,scale=Math.min(1,limit/w,limit*0.55/h);
    preview.width=Math.max(1,Math.round(w*scale));preview.height=Math.max(1,Math.round(h*scale));
    preview.getContext("2d").drawImage(source,x,y,w,h,0,0,preview.width,preview.height);
    preview.hidden=false;
  }
  function point(e){
    const r=canvas.getBoundingClientRect();
    return [Math.max(0,Math.min(canvas.width,(e.clientX-r.left)*canvas.width/r.width)),
      Math.max(0,Math.min(canvas.height,(e.clientY-r.top)*canvas.height/r.height))];
  }
  function move(e){
    if(!start)return;
    const [a,b]=start,[u,v]=point(e);
    const x=Math.min(a,u),y=Math.min(b,v),w=Math.abs(a-u),h=Math.abs(b-v);
    ctx.drawImage(source,0,0);ctx.fillStyle="rgba(20,25,60,.48)";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.clearRect(x,y,w,h);
    box=null;
    if(w>=4&&h>=4){ctx.drawImage(source,x,y,w,h,x,y,w,h);box={x,y,w,h};}
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start=point(e);submit.disabled=true;preview.hidden=true;};
  canvas.onpointermove=move;
  canvas.onpointerup=e=>{move(e);start=null;if(box){draw();submit.disabled=false;}};
  canvas.onpointercancel=()=>{start=box=null;submit.disabled=true;};
  $("#sigAll").onclick=()=>{box={x:0,y:0,w:canvas.width,h:canvas.height};ctx.drawImage(source,0,0);draw();submit.disabled=false;};
}
