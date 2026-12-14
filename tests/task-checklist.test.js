import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceChore} from '../household-model.js';
import {makeTaskChecklist,normalizeTaskChecklist,taskChecklist} from '../task-checklist.js';

const steps=[{id:'wipe',label:'Wipe counters',done:true},{id:'sweep',label:'Sweep floor',done:false}];

test('Editing and reordering recurring chore steps retains progress for the same labels',()=>{
 const edited=makeTaskChecklist('Sweep floor\n Wipe Counters \n  \nTake out trash',steps);
 assert.deepEqual(edited.slice(0,2),[steps[1],{...steps[0],label:'Wipe Counters'}]);
 assert.equal(edited[2].done,false);
 assert.ok(edited[2].id);
 assert.deepEqual(makeTaskChecklist('',steps),[]);
 assert.deepEqual(taskChecklist({checklist:{broken:true}}),[]);
 assert.throws(()=>normalizeTaskChecklist([steps[0],steps[0]]),/each step/);
 assert.throws(()=>makeTaskChecklist(Array.from({length:17},(_,i)=>String(i)).join('\n')),/16/);
});

test('Each recurring occurrence starts unchecked and credits the last member who completed it',async()=>{
 const task={id:'kitchen',kind:'tasks',name:'Kitchen reset',due:'2026-12-14',repeat:'weekly',assignedTo:'someone@example.test',
  rotation:['someone@example.test','other@example.test'],checklist:steps,lastCompletedBy:'other@example.test'};
 const [done,next]=(await advanceChore(task,false,'actual@example.test')).map(change=>change.item);
 assert.deepEqual(done.checklist,steps.map(step=>({...step,done:true})));
 assert.deepEqual(next.checklist,steps.map(step=>({...step,done:false})));
 assert.equal(next.lastCompletedBy,'actual@example.test');
 assert.equal(next.due,'2026-12-21');
 assert.equal(next.assignedTo,'other@example.test');
 const [skipped,afterSkip]=(await advanceChore({...next,checklist:steps},true,'another@example.test')).map(change=>change.item);
 assert.deepEqual(skipped.checklist,steps);
 assert.deepEqual(afterSkip.checklist,next.checklist);
 assert.equal(afterSkip.lastCompletedBy,'actual@example.test');
 assert.equal(afterSkip.due,'2026-12-28');
});
