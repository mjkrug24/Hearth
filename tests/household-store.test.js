import test from 'node:test';
import assert from 'node:assert/strict';
import {HouseholdStore,versions} from '../household-store.js';
import {parseQuickAdd} from '../quick-add.js';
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
