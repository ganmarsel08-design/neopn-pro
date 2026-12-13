const bridge=parent.bridge;
const mem=new Map(),versions={},dirty=new Set(),signedBy={};
let syncing=false,exclusive=false,stale=false,orderTimer;
const markDirty=k=>{
 const m=/^neopn\.(?:bed|days|hist)\.(\d+)$/.exec(k);
 if(!m)return;
 dirty.add(Number(m[1]));bridge.status('Сохранение…',true);
 clearTimeout(orderTimer);orderTimer=setTimeout(runSync,120);
};
const wardStore={
 getItem:k=>mem.get(k)??null,
 setItem(k,v){if(mem.get(k)!==v){mem.set(k,String(v));markDirty(k)}},
 removeItem(k){if(mem.delete(k))markDirty(k)}
};
function putRow({id,rev,parts,signed}){
 versions[id]=rev;signedBy[id]=signed;
 ['bed','days','hist'].forEach((kind,i)=>{
  const k='neopn.'+kind+'.'+id;
  if(parts[i]===null)mem.delete(k);else mem.set(k,parts[i]);
 })
}
parent.seed.forEach(putRow);parent.seed=null;
for(const ev of ['keydown','input','pointerdown'])document.addEventListener(ev,bridge.touch,true);
