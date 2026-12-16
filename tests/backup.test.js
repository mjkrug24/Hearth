import test from 'node:test';
import assert from 'node:assert/strict';
import {readBackup,restorePlan,restoreSummary} from '../backup.js';
import {kinds} from '../household-model.js';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('only Hearth backups are accepted',()=>{
 assert.throws(()=>readBackup('not json'),/not a Hearth backup/);
 assert.throws(()=>readBackup('{"app":"Other","format":1}'),/not a Hearth backup/);
 assert.equal(readBackup('{"app":"Hearth","format":1}').app,'Hearth');
});

test('restoring adds only what is missing and never changes what is here',()=>{
 const backup={app:'Hearth',format:1,
  household:{tasks:[{id:id(1),kind:'tasks',name:'Old copy'},{id:id(2),kind:'tasks',name:'Lost task',pending:true,pb_id:'x'},{id:'older-id',name:'Older task'},{id:7,name:'Number id'}],groceries:[{id:id(3),name:''}]},
  personal:{macroLogs:[{id:'a',date:'2026-09-01'},{id:'b',date:'2026-09-02'}],favorites:[1,'custom-x'],macroTargets:{protein:100,carbs:100,fat:50},
   workouts:{profile:{goal:'strength'},sessions:[{id:'s1',date:'2026-09-01'},{id:'s2',date:'2026-09-02'}],templates:[{id:'t1'}]}},
  calendar:{localEvents:[{id:'e1',title:'Dentist'},{id:'e2',title:'Here'},{id:'e3',title:'Google',googleEventId:'g'}]}};
 const current={household:{tasks:[{id:id(1),kind:'tasks',name:'Current copy'}]},
  personal:{macroLogs:[{id:'a',date:'2026-09-01'}],favorites:[1],macroTargets:{protein:150,carbs:200,fat:60},workouts:{profile:{goal:'general'},sessions:[{id:'s1',date:'2026-09-01'}],templates:[]}},
  calendar:{localEvents:[{id:'e2',title:'Here'}]}};
 assert.deepEqual(restorePlan(backup,current,kinds).household.map(change=>change.item.id),[id(2),'older-id']);
 const plan=restorePlan(backup,current,kinds,{sharedIds:true});
 assert.equal(plan.skipped,1);
 assert.deepEqual(plan.household,[{item:{id:id(2),kind:'tasks',name:'Lost task'}}]);
 assert.deepEqual(plan.personal.macroLogs.map(entry=>entry.id),['a','b']);
 assert.deepEqual(plan.personal.favorites,[1,'custom-x']);
 assert.equal(plan.personal.macroTargets,undefined);
 assert.equal(plan.personal.workouts.profile.goal,'general');
 assert.deepEqual(plan.personal.workouts.sessions.map(s=>s.id),['s1','s2']);
 assert.deepEqual(plan.events.map(event=>event.id),['e1']);
 assert.deepEqual(plan.counts,{items:1,foodLog:1,workouts:1,events:1,other:2});
 assert.equal(restoreSummary(plan),'1 list item or recipe, 1 food log entry, 1 workout, 1 calendar event and 2 other saved settings');
});

test('a backup with nothing new restores nothing',()=>{
 const same={household:{tasks:[{id:id(1),name:'Task'}]},personal:{favorites:[1]},calendar:{localEvents:[]}};
 const plan=restorePlan({app:'Hearth',format:1,...same},same,kinds);
 assert.equal(plan.empty,true);
 assert.equal(restoreSummary(plan),'');
});

test('restoring adds body weights that are missing by id',()=>{
 const plan=restorePlan({app:'Hearth',format:1,personal:{bodyWeights:[{id:'w1',date:'2026-09-01',weight:182},{id:'w2',date:'2026-09-08',weight:181}]}},{personal:{bodyWeights:[{id:'w1',date:'2026-09-01',weight:182}]}},kinds);
 assert.deepEqual(plan.personal.bodyWeights.map(entry=>entry.id),['w1','w2']);
});
