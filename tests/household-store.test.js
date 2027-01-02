import test from 'node:test';
import assert from 'node:assert/strict';
import {HouseholdStore} from '../household-store.js';
import {parseQuickAdd,suggestQuickType} from '../quick-add.js';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};};
const client=(id='a')=>({getUrl:()=> 'https://test.example',user:()=>({id}),snapshot:async()=>({household:{id:'home'},items:[],events:[],settings:{}}),saveSettings:async()=>{}});
test('Lost response reuses its operation ID across reload and commits once',async()=>{const memory=storage(),pb=client(),receipts=new Map();let calls=0;pb.apply=async op=>{calls++;if(!receipts.has(op.operationId))receipts.set(op.operationId,{items:op.changes.map(c=>({...c.item,updated_at:'v1'})),removed:[]});if(calls===1)throw Error('Connection dropped');return receipts.get(op.operationId);};const first=new HouseholdStore(pb,memory);await first.refresh();const op=first.enqueue('items',[{item:{id:'rice',name:'Rice',amount:3}}],'Add rice');await first.flush();assert.equal(first.data.queue[0].operationId,op.operationId);const reload=new HouseholdStore(pb,memory);await reload.flush();assert.equal(receipts.size,1);assert.equal(reload.data.queue.length,0);assert.equal(reload.view('items').length,1);});
test('Accounts and server URLs have separate caches; empty remote lists replace old data',async()=>{const memory=storage(),a=client(),store=new HouseholdStore(a,memory);await store.refresh();store.data.items=[{id:'private'}];store.persist();const b=new HouseholdStore(client('b'),memory);assert.deepEqual(b.view('items'),[]);await store.refresh();assert.deepEqual(store.view('items'),[]);});
test('Stale operations stop the queue and stay reviewable',async()=>{const pb=client(),store=new HouseholdStore(pb,storage());await store.refresh();store.enqueue('items',[{item:{id:'a'}}],'A');store.enqueue('items',[{item:{id:'b'}}],'B');pb.apply=async()=>{throw Object.assign(Error('Refresh and review'),{status:409});};await store.flush();assert.equal(store.data.queue.length,2);assert.equal(store.data.queue[0].status,'failed');assert.deepEqual(store.view('items'),[]);store.discard(store.data.queue[0].operationId);assert.equal(store.data.queue.length,0);});
test('Dependent queued previews rebase only versions acknowledged by this device',async()=>{const pb=client(),store=new HouseholdStore(pb,storage());await store.refresh();store.enqueue('items',[{item:{id:'a',amount:2}}],'A');store.enqueue('items',[{item:{id:'a',amount:1}}],'B');let n=0;pb.apply=async op=>{n++;assert.deepEqual(op.expected,n===1?[]:[{id:'a',updated_at:'v1'}]);return {items:op.changes.map(c=>({...c.item,updated_at:'v'+n})),removed:[]};};await store.flush();assert.equal(store.view('items')[0].amount,1);assert.equal(n,2);});
test('Quick Add parses quantities and local dates without silently assuming PM',()=>{const now=new Date(2026,8,16,12);assert.deepEqual(parseQuickAdd('Milk, 2 cartons','groceries',now),{name:'Milk',amount:2,unit:'cartons'});assert.equal(parseQuickAdd('Recycling tomorrow','tasks',now).due,'2026-09-17');assert.deepEqual(parseQuickAdd('Dinner Friday at 7 pm','event',now),{name:'Dinner',due:'2026-09-18',time:'19:00'});assert.equal(parseQuickAdd('Dinner Friday at 7','event',now).time,'07:00');});

const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
test('refresh waits for a settings write and preserves its acknowledged values',async()=>{
 const pb=client(),store=new HouseholdStore(pb,storage()),started=deferred(),release=deferred();let remote={},snapshots=0;
 pb.saveSettings=async settings=>{started.resolve();await release.promise;remote=structuredClone(settings);};
 pb.snapshot=async()=>{snapshots++;return {household:{id:'home'},items:[],events:[],settings:remote};};
 await store.refresh();snapshots=0;
 store.saveSettings({macroLogs:[{id:'lunch'}],workouts:{sessions:[{id:'training'}]}});
 const saved=store.flush();await started.promise;const refreshed=store.refresh();
 assert.equal(snapshots,0);release.resolve();await Promise.all([saved,refreshed]);
 assert.equal(snapshots,1);assert.deepEqual(store.data.settings,remote);assert.equal(store.data.pendingSettings,undefined);
 assert.equal(store.data.settings.macroLogs[0].id,'lunch');
});
test('settings changed during an in-flight save are also persisted before flush completes',async()=>{
 const pb=client(),store=new HouseholdStore(pb,storage()),started=deferred(),release=deferred(),writes=[];
 pb.saveSettings=async settings=>{writes.push(structuredClone(settings));if(writes.length===1){started.resolve();await release.promise;}};
 store.saveSettings({macroLogs:[{id:'breakfast'}]});const first=store.flush();await started.promise;
 store.saveSettings({macroLogs:[{id:'breakfast'},{id:'lunch'}]});const second=store.flush();release.resolve();await Promise.all([first,second]);
 assert.equal(writes.length,2);assert.equal(store.data.settings.macroLogs.length,2);assert.equal(store.data.pendingSettings,undefined);
});
test('failed personal settings stay queued and a successful retry clears the error',async()=>{
 const pb=client(),store=new HouseholdStore(pb,storage());pb.saveSettings=async()=>{throw Error('Offline');};
 store.saveSettings({macroLogs:[]});await store.flush();assert.equal(store.error,'Offline');assert.deepEqual(store.data.pendingSettings,{macroLogs:[]});
 pb.saveSettings=async()=>{};await store.flush();assert.equal(store.error,'');assert.deepEqual(store.data.settings,{macroLogs:[]});assert.equal(store.data.pendingSettings,undefined);
});
test('a closed account does not apply or announce an outstanding settings response',async()=>{
 const pb=client(),started=deferred(),release=deferred();let notifications=0;const store=new HouseholdStore(pb,storage(),()=>notifications++);
 pb.saveSettings=async()=>{started.resolve();await release.promise;};store.saveSettings({macroLogs:[{id:'private'}]});const pending=store.flush();await started.promise;
 store.close();const before=notifications;release.resolve();await pending;
 assert.equal(notifications,before);assert.deepEqual(store.data.settings,{});assert.throws(()=>store.saveSettings({}),/Sign in/);
});

test('retrying an unconfirmed change uses its original receipt and leaves later work queued',async()=>{
 const pb=client(),memory=storage(),store=new HouseholdStore(pb,memory),receipts=new Map();
 await store.refresh();
 const edit=store.enqueue('items',[{item:{id:'one'}}],'First change');
 let settingsWrites=0;
 pb.saveSettings=async()=>{settingsWrites++;};
 pb.apply=async op=>{
  if(receipts.has(op.operationId))return receipts.get(op.operationId);
  receipts.set(op.operationId,{items:[{id:'one',updated_at:'first'}],removed:[]});
  throw Object.assign(Error('Request timed out'),{status:408});
 };
 await store.flush();
 const restored=new HouseholdStore(pb,memory);
 restored.enqueue('items',[{item:{id:'two'}}],'Second change');
 restored.saveSettings({workouts:{sessions:[]}});
 assert.throws(()=>restored.discard(edit.operationId),/Retry this change/);
 await restored.flush({operationId:edit.operationId});
 assert.equal(restored.data.queue[0].label,'Second change');
 assert.deepEqual(restored.acknowledged.get(edit.operationId),receipts.get(edit.operationId));
 assert.equal(receipts.size,1);
 assert.equal(settingsWrites,0);
});

test('reviewing a conflicted household edit leaves independent calendar changes queued',async()=>{
 const pb=client(),store=new HouseholdStore(pb,storage());
 await store.refresh();
 const first=store.enqueue('items',[{item:{id:'first'}}],'First change');
 store.enqueue('events',[{item:{id:'appointment'}}],'Calendar change');
 store.enqueue('items',[{item:{id:'dependent'}}],'Dependent change');
 pb.apply=async()=>{throw Object.assign(Error('Household changed'),{status:409});};
 await store.flush();
 assert.equal(first.conflict,true);
 assert.equal(store.discard(first.operationId),2);
 assert.equal(store.error,'');
 assert.deepEqual(store.data.queue.map(op=>op.label),['Calendar change']);
 pb.apply=async op=>({items:op.changes.map(change=>change.item),removed:[]});
 await store.flush();
 assert.deepEqual(store.view('events'),[{id:'appointment'}]);
});

test('a stalled sync request is cancelled and the change stays available to retry',async t=>{
 const pb=client(),store=new HouseholdStore(pb,storage()),started=deferred();
 await store.refresh();
 const op=store.enqueue('items',[{item:{id:'rice'}}],'Add rice');
 t.mock.timers.enable({apis:['setTimeout']});
 pb.apply=(_operation,{signal})=>new Promise((resolve,reject)=>{
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  started.resolve();
 });
 const pending=store.flush();
 await started.promise;
 t.mock.timers.tick(15000);
 await pending;
 assert.equal(store.busy,false);
 assert.equal(store.data.queue[0].operationId,op.operationId);
 assert.equal(op.status,'pending');
 assert.match(op.error,/timed out/);
});

test('a store bound to a different sign-in cannot send private changes with the new credentials',async()=>{
 const pb=client(),memory=storage(),store=new HouseholdStore(pb,memory),started=deferred(),release=deferred();
 await store.refresh();
 const first=store.enqueue('items',[{item:{id:'first'}}],'First change');
 store.enqueue('items',[{item:{id:'second'}}],'Next change');
 store.saveSettings({macroLogs:[{id:'private'}]});
 let writes=0;
 pb.apply=async()=>{writes++;started.resolve();await release.promise;return {items:[{id:'first'}],removed:[]};};
 pb.saveSettings=async()=>{writes++;};
 const pending=store.flush();
 await started.promise;
 pb.user=()=>({id:'b'});
 release.resolve();
 await pending;
 await store.flush();
 assert.equal(writes,1);
 assert.equal(store.data.queue[0].operationId,first.operationId);
 assert.equal(new HouseholdStore(pb,memory).data.pendingSettings,undefined);
});

test('an incomplete snapshot keeps local data and the queue available for another refresh',async()=>{
 const pb=client(),store=new HouseholdStore(pb,storage());
 await store.refresh();
 const edit=store.enqueue('items',[{item:{id:'rice'}}],'Add rice');
 pb.snapshot=async()=>({items:[],queue:[]});
 await assert.rejects(store.refresh(),/complete household snapshot/);
 assert.equal(store.data.household.id,'home');
 assert.equal(store.data.queue[0].operationId,edit.operationId);
 assert.equal(store.view('items')[0].id,'rice');
});

test('a lost personal save acknowledgement does not recreate food removed on another device',async()=>{
 const pb=client(),memory=storage(),receipts=new Set(),attempts=[];
 let remote={settings:{macroLogs:[]},settingsVersion:'initial'};
 pb.snapshot=async()=>({household:{id:'home'},items:[],events:[],...structuredClone(remote)});
 pb.saveSettings=async payload=>{
  attempts.push(payload.operationId);
  if(receipts.has(payload.operationId))return structuredClone(remote);
  if(payload.expectedVersion!==remote.settingsVersion)throw Object.assign(Error('Personal settings changed'),{status:409});
  receipts.add(payload.operationId);
  remote={settings:payload.settings,settingsVersion:'log was added'};
  throw Error('Response dropped');
 };
 const first=new HouseholdStore(pb,memory);await first.refresh();
 first.saveSettings({macroLogs:[{id:'snack'}]});await first.flush();
 assert.equal(first.data.settingsAttempt.operationId,attempts[0]);
 assert.equal(remote.settings.macroLogs.length,1);
 remote={settings:{macroLogs:[]},settingsVersion:'another device removed snack'};
 const restored=new HouseholdStore(pb,memory);await restored.flush();
 assert.deepEqual(attempts,[attempts[0],attempts[0]]);
 assert.deepEqual(restored.data.settings,remote.settings);
 assert.equal(restored.data.pendingSettings,undefined);
 assert.equal(restored.data.settingsAttempt,undefined);
});

test('resolving a personal conflict keeps independent settings and reviews a newer conflicting revision',async()=>{
 const pb=client(),memory=storage();
 let remote={settingsVersion:'initial',settings:{macroLogs:[{id:'lunch',servings:1}]}};
 pb.snapshot=async()=>({household:{id:'home'},items:[],events:[],...structuredClone(remote)});
 pb.saveSettings=async payload=>{
  if(payload.expectedVersion!==remote.settingsVersion)throw Object.assign(Error('Personal settings changed'),{status:409});
  remote={settings:payload.settings,settingsVersion:'saved'};return structuredClone(remote);
 };
 const store=new HouseholdStore(pb,memory);await store.refresh();
 store.saveSettings({macroLogs:[{id:'lunch',servings:2}],theme:'dark'});
 remote={settingsVersion:'first edit',settings:{macroLogs:[{id:'lunch',servings:3}]}};
 await store.flush();
 assert.equal(store.data.settingsConflicts.length,1);
 remote={settingsVersion:'second edit',settings:{macroLogs:[{id:'lunch',servings:4}]}};
 await store.resolveSettings('local');
 assert.equal(store.data.settingsConflicts.length,1);
 assert.equal(remote.settings.macroLogs[0].servings,4);
 await store.resolveSettings('local');
 assert.equal(store.data.settingsConflicts,undefined);
 assert.deepEqual(remote.settings,{macroLogs:[{id:'lunch',servings:2}],theme:'dark'});
});

test('Quick Add reads grocery amounts before or after the name, and leaves numbers that are part of it',()=>{
 const g=text=>parseQuickAdd(text,'groceries');
 assert.deepEqual(g('2 cartons of milk'),{name:'milk',amount:2,unit:'cartons'});
 assert.deepEqual(g('6 eggs'),{name:'eggs',amount:6,unit:'each'});
 assert.deepEqual(g('a gallon of milk'),{name:'milk',amount:1,unit:'gallon'});
 assert.deepEqual(g('an apple'),{name:'apple',amount:1,unit:'each'});
 assert.deepEqual(g('three bags of spinach'),{name:'spinach',amount:3,unit:'bags'});
 assert.deepEqual(g('1.5 lb salmon'),{name:'salmon',amount:1.5,unit:'lb'});
 assert.deepEqual(g('chicken thighs 2 lb'),{name:'chicken thighs',amount:2,unit:'lb'});
 assert.deepEqual(g('eggs x12'),{name:'eggs',amount:12,unit:'each'});
 for(const name of ['2% milk','7up','V8 juice','Three cheese pasta sauce','olive oil'])assert.deepEqual(g(name),{name,amount:1,unit:'each'});
});

test('Quick Add events take a time with am/pm even without "at", and noon',()=>{
 const now=new Date(2026,8,16,12),e=text=>parseQuickAdd(text,'event',now);
 assert.deepEqual(e('dentist friday 3pm'),{name:'dentist',due:'2026-09-18',time:'15:00'});
 assert.deepEqual(e('standup 9:30am'),{name:'standup',due:'',time:'09:30'});
 assert.deepEqual(e('Lunch with Sam noon tomorrow'),{name:'Lunch with Sam',due:'2026-09-17',time:'12:00'});
 assert.deepEqual(e('Room 101 meeting tomorrow'),{name:'Room 101 meeting',due:'2026-09-17',time:''});
 assert.equal(e('Dinner at 7').time,'07:00');
});

test('Quick Add suggests Calendar for a time and Tasks for a day or chore verb, and nothing for groceries',()=>{
 for(const text of ['Dentist Friday 3pm','Standup at 9','Lunch with Sam noon','call mom tomorrow at 5pm'])assert.equal(suggestQuickType(text),'event',text);
 for(const text of ['Recycling tomorrow','Pay rent','book flights','Return library books','text Sam'])assert.equal(suggestQuickType(text),'tasks',text);
 for(const text of ['2 cartons of milk','chicken thighs 2 lb','sparkling water','bananas','7up',''])assert.equal(suggestQuickType(text),'',text);
});

// A server that, like the real one, refuses any change made against an older copy of the household.
function strictServer(rows){
 const server={rows:structuredClone(rows),applied:[],edit(id,change){const row=server.rows.find(row=>row.id===id);if(row)Object.assign(row,change,{updated_at:'x'+(++server.n)});else server.rows.push({id,...change,updated_at:'x'+(++server.n)});},n:0};
 const list=rows=>JSON.stringify(rows.map(row=>[row.id,row.updated_at||null]).sort());
 server.client={...client(),snapshot:async()=>({household:{id:'home'},items:structuredClone(server.rows),events:[],settings:{}}),
  apply:async op=>{
   server.beforeApply?.();
   if(list(op.expected)!==list(server.rows))throw Object.assign(Error('Your household changed. Refresh and review these changes.'),{status:409});
   const items=[],removed=[];
   for(const {item,remove} of op.changes){server.rows=server.rows.filter(row=>row.id!==item.id);if(remove)removed.push(item.id);else{const saved={...item,updated_at:'s'+(++server.n)};server.rows.push(saved);items.push(saved);}}
   server.applied.push(op.label);return {items,removed};
  }};
 return server;
}
test('a change is saved when someone else changed something unrelated in the meantime',async()=>{
 const server=strictServer([{id:'trash',name:'Trash',updated_at:'1'},{id:'rice',name:'Rice',amount:2,updated_at:'1'}]),store=new HouseholdStore(server.client,storage());
 await store.refresh();
 server.edit('trash',{done:true});server.edit('fish',{name:'Feed the fish'});
 store.enqueue('items',[{item:{id:'sauce',name:'Worcestershire sauce'}}],'Add sauce');
 store.enqueue('items',[{item:{id:'sauce',name:'Worcestershire sauce',amount:8}}],'Measure sauce');
 store.enqueue('items',[{item:{id:'rice'},remove:true}],'Remove rice');
 await store.flush();
 assert.deepEqual(server.applied,['Add sauce','Measure sauce','Remove rice']);assert.equal(store.data.queue.length,0);assert.equal(store.error,'');
 assert.deepEqual(store.view('items').map(row=>row.id).sort(),['fish','sauce','trash']);assert.equal(store.view('items').find(row=>row.id==='trash').done,true);
});
test('changes to the same thing still stop for review, and nobody\'s edit is overwritten',async()=>{
 for(const [meanwhile,change] of [
  [server=>server.edit('rice',{amount:1}),{item:{id:'rice',name:'Rice',amount:5}}],
  [server=>{server.rows=server.rows.filter(row=>row.id!=='rice');},{item:{id:'rice',name:'Rice',amount:5}}],
  [server=>server.edit('rice',{amount:1}),{item:{id:'rice'},remove:true}],
  [server=>server.edit('new',{name:'Theirs'}),{item:{id:'new',name:'Mine'}}]
 ]){
  const server=strictServer([{id:'rice',name:'Rice',amount:2,updated_at:'1'}]),store=new HouseholdStore(server.client,storage());
  await store.refresh();meanwhile(server);const before=structuredClone(server.rows);
  const op=store.enqueue('items',[change],'Edit');await store.flush();
  assert.equal(op.status,'failed');assert.equal(op.conflict,true);assert.deepEqual(server.rows,before);assert.deepEqual(server.applied,[]);
 }
});
test('a household that never stops changing gives up after a few tries, and losing the connection keeps the change',async()=>{
 const server=strictServer([{id:'rice',updated_at:'1'}]),store=new HouseholdStore(server.client,storage());await store.refresh();
 let tries=0;server.beforeApply=()=>{tries++;server.edit('busy',{n:tries});};
 const op=store.enqueue('items',[{item:{id:'a'}}],'A');await store.flush();assert.equal(tries,5);assert.equal(op.status,'failed');
 const other=strictServer([{id:'rice',updated_at:'1'}]),offline=new HouseholdStore(other.client,storage());await offline.refresh();other.edit('x',{});
 const snapshot=other.client.snapshot;other.client.snapshot=async()=>{throw Error('Failed to fetch');};
 const kept=offline.enqueue('items',[{item:{id:'a'}}],'A');await offline.flush();assert.equal(kept.status,'pending');
 other.client.snapshot=snapshot;await offline.flush();assert.deepEqual(other.applied,['A']);assert.equal(offline.data.queue.length,0);
});
