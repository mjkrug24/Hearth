import {mergeSettings,settingsEqual} from './settings-merge.js';

// Durable, server/account-bound operations. A server receipt makes lost responses safe to retry.
export const versions=rows=>rows.map(({id,updated_at})=>({id,updated_at:updated_at||null})).sort((a,b)=>a.id.localeCompare(b.id));
const changeRows=(rows,changes)=>{const map=new Map(rows.map(i=>[i.id,i]));for(const c of changes)c.remove?map.delete(c.item.id):map.set(c.item.id,c.item);return [...map.values()];};
const rejected=error=>error.status>=400&&error.status<500&&![401,408,425,429].includes(error.status);
const queuedChanges=changes=>structuredClone(changes).map(change=>{
 const {pending,...item}=change.item;
 return {...change,item};
});
const checkSnapshot=snapshot=>{
 if(!snapshot?.household?.id||!Array.isArray(snapshot.items)||!Array.isArray(snapshot.events)){
  throw Error('The server did not return a complete household snapshot.');
 }
 return snapshot;
};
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
  this.settingsChecked=Object.hasOwn(this.data,'settingsVersion');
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
 receiveSettings(snapshot){
  const versioned=Object.hasOwn(snapshot,'settingsVersion');
  if(!versioned&&Object.hasOwn(this.data,'settingsVersion')){
   throw Error('Personal sync requires the updated Hearth server hooks.');
  }
  if(versioned&&snapshot.settingsVersion!==null&&typeof snapshot.settingsVersion!=='string'){
   throw Error('The server returned an invalid personal settings version.');
  }
  if(this.data.pendingSettings&&!this.data.settingsBase)this.data.settingsBase=this.data.settings||{};
  this.data.settings=snapshot.settings||{};
  if(versioned)this.data.settingsVersion=snapshot.settingsVersion;
  this.settingsChecked=true;
  if(this.data.settingsConflicts?.length)this.updateSettingsConflicts();
 }
 refresh(){return this.run(async()=>{
  try{
   const snapshot=await this.request(signal=>this.client.snapshot({signal}));
   if(!this.current)return;
   const {household,items,events,members=[]}=checkSnapshot(snapshot);
   this.receiveSettings(snapshot);
   Object.assign(this.data,{household,items,events,members});
   this.refreshError='';
   this.persist();
  }catch(error){if(this.current)this.refreshError=error.message;throw error;}
 });}
 enqueue(collection,changes,label,{delay=0,expected=null}={}){if(!this.current)throw Error('Sign in again.');if(!this.data.household)throw Error('Connect once before making offline household changes.');if(this.data.queue.some(o=>o.status==='failed'))throw Error('Open Sync details to discard the failed changes, then refresh and review.');if(expected&&JSON.stringify(versions(expected))!==JSON.stringify(versions(this.view(collection))))throw Error('Household changed. Refresh and review this operation again.');const op={operationId:crypto.randomUUID(),household:this.data.household.id,collection,changes:queuedChanges(changes),expected:expected||versions(this.view(collection)),label,status:'pending',notBefore:Date.now()+delay};this.data.queue.push(op);try{this.persist();}catch(e){this.data.queue.pop();throw e;}return op;}
 saveSettings(edits){
  if(!this.current)throw Error('Sign in again.');
  const {pendingSettings:previous,settingsBase:base,settingsAttempt:attempt}=this.data;
  this.data.settingsBase=base||this.data.settings||{};
  this.data.pendingSettings={...(previous||this.data.settings),...structuredClone(edits)};
  if(attempt&&!attempt.pending)this.data.settingsAttempt={...attempt,pending:previous};
  try{this.persist();}catch(error){
   if(attempt)this.data.settingsAttempt=attempt;
   if(previous)this.data.pendingSettings=previous;else delete this.data.pendingSettings;
   if(base)this.data.settingsBase=base;else delete this.data.settingsBase;
   throw error;
  }
 }
 mergePending(resolve){
  const {settingsBase,pendingSettings,settings}=this.data;
  return mergeSettings(settingsBase||settings,pendingSettings,settings,{resolve});
 }
 updateSettingsConflicts(){
  const {conflicts}=this.mergePending();
  this.data.settingsConflicts=conflicts;
  if(conflicts.length)this.data.settingsError='Review conflicting personal changes in Sync details.';
  else delete this.data.settingsError;
  return conflicts;
 }
 resolveSettings(choice){
  const viewed=this.data.settings,viewedPending=this.data.pendingSettings;
  return this.run(async()=>{
  if(!['local','remote'].includes(choice)||!this.data.pendingSettings||!this.data.settingsConflicts?.length)return;
  if(!settingsEqual(viewed,this.data.settings)||viewedPending!==this.data.pendingSettings){
   throw Error('These personal changes were updated. Review the latest versions in Sync details.');
  }
  const previous=this.data.pendingSettings,base=this.data.settingsBase,conflicts=this.data.settingsConflicts,error=this.data.settingsError;
  this.data.pendingSettings=this.mergePending(choice).settings;
  this.data.settingsBase=this.data.settings;
  delete this.data.settingsConflicts;
  delete this.data.settingsError;
  try{this.persist();}catch(caught){
   Object.assign(this.data,{pendingSettings:previous,settingsBase:base,settingsConflicts:conflicts,settingsError:error});
   throw caught;
  }
  await this.flushSettings();
  });
 }
 async flushSettings(){
  let retries=0;
  const reload=async()=>{
   const snapshot=await this.request(signal=>this.client.snapshot({signal}));
   if(this.current)this.receiveSettings(checkSnapshot(snapshot));
  };
  while(this.current&&this.data.pendingSettings){
   this.savingSettings=true;
   this.onChange();
   try{
    if(!this.settingsChecked)await reload();
    if(!this.current)return;
    const versioned=Object.hasOwn(this.data,'settingsVersion');
    const pending=this.data.settingsAttempt?.pending||this.data.pendingSettings;
    let attempt=this.data.settingsAttempt,settings;
    if(attempt)settings=attempt.settings||pending;
    else{
     const merged=this.mergePending();
     settings=merged.settings;
     if(merged.conflicts.length){this.updateSettingsConflicts();this.persist();break;}
     if(settingsEqual(settings,this.data.settings)){
      this.finishSettingsSave(pending);break;
     }
     if(versioned){
      attempt={operationId:crypto.randomUUID(),expectedVersion:this.data.settingsVersion};
      if(!settingsEqual(settings,pending))attempt.settings=settings;
      this.data.settingsAttempt=attempt;
     }
    }
    if(attempt)this.persist();
    const payload=versioned?{protocol:1,expectedVersion:attempt.expectedVersion,operationId:attempt.operationId,settings}:settings;
    let result;
    try{result=await this.request(signal=>this.client.saveSettings(payload,{signal}));}
    catch(error){
     if(versioned&&error.status===409){
      delete this.data.settingsAttempt;
      this.persist();
      if(retries++<3){await reload();continue;}
     }
     if([400,413,422].includes(error.status))delete this.data.settingsAttempt;
     throw error;
    }
    if(!this.current)return;
    if(versioned){
     if(typeof result?.settingsVersion!=='string'||!result.settings||typeof result.settings!=='object'){
      throw Error('The server did not confirm the personal changes. Retry sync to check their status.');
     }
     this.receiveSettings(result);
    }else this.data.settings=settings;
    this.finishSettingsSave(pending);
    retries=0;
   }catch(error){
    if(this.current){this.data.settingsError=error.message;this.persist();}
    break;
   }finally{this.savingSettings=false;}
  }
 }
 finishSettingsSave(pending){
  if(settingsEqual(this.data.pendingSettings,pending)){delete this.data.pendingSettings;delete this.data.settingsBase;}
  else this.data.settingsBase=pending;
  delete this.data.settingsAttempt;
  delete this.data.settingsError;
  delete this.data.settingsConflicts;
  this.persist();
 }
 // The server refuses a change made against an older copy of the household, whatever moved. When nobody else touched the
 // rows this change is about, it still means the same thing, so it is set against the latest copy and can be sent again.
 async catchUp(op){
  const snapshot=await this.request(signal=>this.client.snapshot({signal}));
  if(!this.current)return false;
  const {household,items,events,members=[]}=checkSnapshot(snapshot);
  if(household.id!==op.household)return false;
  this.receiveSettings(snapshot);
  Object.assign(this.data,{household,items,events,members});
  const version=(rows,id)=>{const row=rows.find(row=>row.id===id);return row?row.updated_at||'':null;};
  const latest=versions(this.data[op.collection]);
  if(op.changes.some(({item})=>version(latest,item.id)!==version(op.expected,item.id)))return false;
  op.expected=latest;
  return true;
 }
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
  const catchUps=new Map();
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
     // Others can keep changing things meanwhile, so try a few times before asking anyone to look.
     if(error.status===409&&(catchUps.get(op.operationId)||0)<4){
      catchUps.set(op.operationId,(catchUps.get(op.operationId)||0)+1);
      let again=false;
      try{again=await this.catchUp(op);}catch(caught){error=caught;}
      if(!this.current)return;
      if(again){this.persist();continue;}
     }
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
  if(!operationId)await this.flushSettings();
 });}
 close(){this.active=false;this.requestController?.abort();}
}
