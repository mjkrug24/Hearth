// Durable, server/account-bound operations. A server receipt makes lost responses safe to retry.
export const versions=rows=>rows.map(({id,updated_at})=>({id,updated_at:updated_at||null})).sort((a,b)=>a.id.localeCompare(b.id));
const changeRows=(rows,changes)=>{const map=new Map(rows.map(i=>[i.id,i]));for(const c of changes)c.remove?map.delete(c.item.id):map.set(c.item.id,c.item);return [...map.values()];};
const rejected=error=>error.status>=400&&error.status<500&&![401,408,425,429].includes(error.status);
const queuedChanges=changes=>structuredClone(changes).map(change=>{
 const {pending,...item}=change.item;
 return {...change,item};
});
export class HouseholdStore {
 constructor(client,storage,onChange=()=>{}){
  this.client=client;
  this.storage=storage;
  this.onChange=onChange;
  this.server=client.getUrl();
  this.userId=client.user().id;
  this.key='hearth-sync-v2:'+encodeURIComponent(this.server)+':'+this.userId;
  this.data=JSON.parse(storage.getItem(this.key)||'null')||{items:[],events:[],queue:[],settings:{}};
  this.busy=false;
  this.active=true;
  this.operation=Promise.resolve();
  this.acknowledged=new Map();
 }
 get current(){return this.active&&this.client.getUrl()===this.server&&this.client.user()?.id===this.userId;}
 run(task){const next=this.operation.then(async()=>{if(!this.current)return;this.busy=true;try{return await task();}finally{this.busy=false;if(this.current)this.onChange();}});this.operation=next.catch(()=>{});return next;}
 async request(send){
  const controller=new AbortController();
  this.requestController=controller;
  const timeout=setTimeout(()=>controller.abort(Error('The sync request timed out.')),15000);
  try{return await send(controller.signal);}
  finally{clearTimeout(timeout);this.requestController=null;}
 }
 persist(){this.storage.setItem(this.key,JSON.stringify(this.data));this.onChange();}
 view(collection){let rows=this.data[collection]||[];for(const op of this.data.queue){if(op.status==='failed')break;if(op.collection===collection)rows=changeRows(rows,op.changes.map(c=>({...c,item:{...c.item,pending:true}})));}return rows;}
 get error(){return this.data.queue[0]?.error||this.data.settingsError||this.refreshError||'';}
 refresh(){return this.run(async()=>{
  try{
   const snapshot=await this.request(signal=>this.client.snapshot({signal}));
   if(!this.current)return;
   if(!snapshot?.household?.id||!Array.isArray(snapshot.items)||!Array.isArray(snapshot.events)){
    throw Error('The server did not return a complete household snapshot.');
   }
   const {household,items,events,members=[],settings={}}=snapshot;
   Object.assign(this.data,{household,items,events,members,settings});
   this.refreshError='';
   this.persist();
  }catch(error){if(this.current)this.refreshError=error.message;throw error;}
 });}
 enqueue(collection,changes,label,{delay=0,expected=null}={}){if(!this.current)throw Error('Sign in again.');if(!this.data.household)throw Error('Connect once before making offline household changes.');if(this.data.queue.some(o=>o.status==='failed'))throw Error('Open Sync details to discard the failed changes, then refresh and review.');if(expected&&JSON.stringify(versions(expected))!==JSON.stringify(versions(this.view(collection))))throw Error('Household changed. Refresh and review this operation again.');const op={operationId:crypto.randomUUID(),household:this.data.household.id,collection,changes:queuedChanges(changes),expected:expected||versions(this.view(collection)),label,status:'pending',notBefore:Date.now()+delay};this.data.queue.push(op);try{this.persist();}catch(e){this.data.queue.pop();throw e;}return op;}
 saveSettings(settings){if(!this.current)throw Error('Sign in again.');const previous=this.data.pendingSettings;this.data.pendingSettings=structuredClone(settings);try{this.persist();}catch(e){if(previous)this.data.pendingSettings=previous;else delete this.data.pendingSettings;throw e;}}
 canDiscard(op){return this.current&&!this.busy&&(!op.attempted||op.status==='failed');}
 dependents(id){
  const index=this.data.queue.findIndex(op=>op.operationId===id);
  if(index<0)return [];
  const collection=this.data.queue[index].collection;
  // A preview includes the version of every row in its collection.
  return this.data.queue.slice(index).filter(op=>op.collection===collection);
 }
 discard(id){
  const discarded=this.dependents(id),op=discarded[0];
  if(!op||this.busy)throw Error('Wait for the current sync to finish.');
  if(!this.canDiscard(op))throw Error('Retry this change to find out whether it reached the server.');
  const previous=this.data.queue;
  this.data.queue=previous.filter(row=>!discarded.includes(row));
  try{this.persist();}catch(error){this.data.queue=previous;throw error;}
  return discarded.length;
 }
 flush({operationId=null,settingsOnly=false}={}){return this.run(async()=>{
  while(this.current&&!settingsOnly&&this.data.queue.length){
   const op=this.data.queue[0];
   if(op.status==='failed'||op.notBefore>Date.now()||operationId&&operationId!==op.operationId)break;
   let result;
   const wasAttempted=op.attempted;
   op.attempted=true;
   this.sendingId=op.operationId;
   try{
    try{this.persist();}catch(error){op.attempted=wasAttempted;throw error;}
    try{
     result=await this.request(signal=>this.client.apply(op,{signal}));
     if(!Array.isArray(result?.items)||!Array.isArray(result?.removed))throw Error('The server did not confirm this change. Retry to check its status.');
    }catch(error){
     if(!this.current)return;
     op.error=error.message;
     op.status=rejected(error)?'failed':'pending';
     op.conflict=error.status===409;
     this.persist();
     break;
    }
   }finally{this.sendingId=null;}
   if(!this.current)return;
   this.data[op.collection]=changeRows(this.data[op.collection], [...result.removed.map(id=>({item:{id},remove:true})),...result.items.map(item=>({item}))]);
   this.data.queue.shift();
   // Replace only versions changed by our acknowledged operation; external changes still conflict.
   for(const next of this.data.queue.filter(o=>o.collection===op.collection)){for(const item of result.items){const v=next.expected.find(i=>i.id===item.id);if(v)v.updated_at=item.updated_at;}next.expected=next.expected.filter(i=>!result.removed.includes(i.id));}
   op.result=result;
   this.acknowledged.set(op.operationId,result);
   if(this.acknowledged.size>20)this.acknowledged.delete(this.acknowledged.keys().next().value);
   this.persist();
   if(operationId)break;
  }
  while(this.current&&!operationId&&this.data.pendingSettings){
   const pending=this.data.pendingSettings;
   this.savingSettings=true;
   this.onChange();
   try{
    await this.request(signal=>this.client.saveSettings(pending,{signal}));
    if(!this.current)return;
    this.data.settings=structuredClone(pending);
    if(this.data.pendingSettings===pending)delete this.data.pendingSettings;
    delete this.data.settingsError;
    this.persist();
   }catch(error){
    if(this.current){this.data.settingsError=error.message;this.persist();}
    break;
   }finally{this.savingSettings=false;}
  }
 });}
 close(){this.active=false;this.requestController?.abort();}
}
