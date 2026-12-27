// Standalone demo only. No production credentials, cloud requests or account access.
const DemoStore = (() => {
  const key = "billnest.local-demo.v1";
  function blank(name) {
    return {settings:{name,address:"",city:"",mobile:"",gstin:"",cash:0,bank:0,threshold:5000,
      sale:1,saleReturn:1,purchase:1,purchaseReturn:1},items:[],parties:[],entries:[],receipts:[],bills:[]};
  }
  function sample() {
    const db=blank("Demo Stationery");
    Object.assign(db.settings,{address:"1 Sample Street",city:"Chennai",mobile:"0000000000",gstin:"33DEMOX0000X0ZX"});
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
