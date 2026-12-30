// Standalone demo only. Ledger storage is local. Only explicit photo scans use the server.
const DemoStore = (() => {
  const key = "billnest.local-demo.v1";
  const shopLogo="data:image/png;base64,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";
  function blank(name) {
    return {settings:{name,address:"",city:"",mobile:"",gstin:"",cash:0,bank:0,threshold:5000,
      sale:1,saleReturn:1,purchase:1,purchaseReturn:1},items:[],parties:[],entries:[],receipts:[],bills:[]};
  }
  function sample() {
    const db=blank("Demo Stationery");
    Object.assign(db.settings,{logo:shopLogo,address:"1 Sample Street",city:"Chennai",mobile:"0000000000",gstin:"33DEMOX0000X0ZX"});
    Ledger.change(db,{action:"save",table:"parties",data:{name:"Sample Customer",mobile:"",type:"Customer",opening:0,category:""}});
    for(const [name,code,sell,qty] of [["Notebook","ITM001",6000,25],["Blue Pen","ITM002",1500,50],["File Folder","ITM003",3000,20]])
      Ledger.change(db,{action:"save",table:"items",data:{name,code,sell,unit:"PCS",opening:qty*1000,buy:0,free:false,gst:0}});
    return [{id:"home",revision:0,db}];
  }
  function write(rows) {
    try { localStorage.setItem(key,JSON.stringify(rows)); }
    catch { throw Error("Unable to save the demo. Check browser storage permissions and available space."); }
  }
  function run(id,revision,cmd) {
    const saved=localStorage.getItem(key);
    const rows=saved===null ? sample() : JSON.parse(saved);
    const home=rows.find(r=>r.id==="home")?.db.settings;
    if(home?.name==="Demo Stationery"&&home.logo===undefined)home.logo=shopLogo;
    if(saved===null) write(rows);
    const list=()=>rows.map(r=>({id:r.id,name:r.db.settings.name,revision:r.revision}));
    const row=rows.find(r=>r.id===id);
    if(!row&&!cmd)return {unavailable:true,businesses:list()};
    const conflict=()=>{throw Error("Demo records changed. Refresh and try again.")};
    if(cmd && ((!row && !(id==="home"&&!rows.length&&cmd.action==="newBusiness"))||revision!==(row?.revision??0)))conflict();
    let result=null;
    if(cmd){
      if(cmd.action==="newBusiness"){
        const name=cmd.name.trim();
        if(!name||name.length>10000)throw Error("Enter a business name.");
        const created=crypto.randomUUID(),db=blank(name);
        if(cmd.logo)db.settings.logo=Ledger.validatedLogo(cmd.logo);
        rows.push({id:created,db,revision:0});write(rows);return {created};
      }
      if(cmd.action==="deleteBusiness"){
        const b=rows.find(x=>x.id===cmd.target);
        if(!b||cmd.confirm!==true||b.revision!==cmd.targetRevision||b.db.settings.name!==cmd.name)conflict();
        write(rows.filter(x=>x!==b));return {deleted:b.id};
      }
      if(cmd.action==="restore"&&cmd.data?.businessId!==id)throw Error("Select a backup for this demo business.");
      if(cmd.action==="syncBusiness"){
        const src=rows.find(x=>x.id===cmd.source);
        if(!src||src===row)throw Error("Choose another business.");
        cmd={...cmd,sourceData:src.db};
      }
      const changed=Ledger.change(row.db,cmd);
      row.db=changed.db;result=changed.result;row.revision++;
      write(rows);
    }
    return {db:row.db,revision:row.revision,result,businesses:list(),hosted:false,username:"Billnest demo"};
  }
  function lock(fn){return globalThis.navigator?.locks ? navigator.locks.request(key,async()=>fn()) : fn()}
  return {request:async (id,rev,cmd)=>lock(()=>run(id,rev,cmd)), reset:async()=>lock(()=>write(sample()))};
})();
