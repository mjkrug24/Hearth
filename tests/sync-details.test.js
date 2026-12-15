import test from 'node:test';
import assert from 'node:assert/strict';
import {settingsConflictValue,syncDetailsMarkup} from '../sync-details.js';

test('settings conflicts describe values in plain words',()=>{
 const settings={theme:'dark',days:[],macroLogs:[{id:'a/b',name:'Oats',date:'2026-12-15',servings:2,macros:{protein:10,carbs:50,fat:5,calories:285}}],
  workouts:[{id:'w1',date:'2026-12-14',entries:[{sets:[{reps:10,load:25,effort:7},{reps:30,unit:'seconds'}]}]}]};
 assert.equal(settingsConflictValue(settings,'/theme'),'dark');
 assert.equal(settingsConflictValue(settings,'/days'),'None');
 assert.equal(settingsConflictValue(settings,'/missing'),'Removed or unset');
 assert.equal(settingsConflictValue(settings,'/macroLogs/a~1b'),'Oats · 2026-12-15 · 2 serving(s) · 10 g protein · 50 g carbs · 5 g fat · 285 kcal');
 assert.equal(settingsConflictValue(settings,'/workouts/w1'),'2026-12-14 · 10 reps 25 lb effort 7/10, 30 sec');
});

test('sync details count pending work and escape user text',()=>{
 const relevant=[{id:'1',status:'failed',action:'update',error:'<b>Busy</b>',item:{title:'<script>x</script>'}}];
 const store={data:{queue:[{operationId:'op1',label:'Milk & eggs',status:'pending',attempted:true}],pendingSettings:{theme:'dark'},settings:{},settingsConflicts:[]},
  sendingId:null,savingSettings:false,dependents:()=>['op1'],canDiscard:()=>true};
 const {html,pending}=syncDetailsMarkup({relevant,other:1,store,state:{shared:true},online:false});
 assert.equal(pending,3);
 assert.match(html,/Network offline/);
 assert.match(html,/&lt;script&gt;x&lt;\/script&gt;/);
 assert.doesNotMatch(html,/<script>|<b>Busy/);
 assert.match(html,/Milk &amp; eggs/);
 assert.match(html,/data-retry-operation="op1"/);
 assert.match(html,/Sign in to the account that owns other queued changes/);
 assert.match(syncDetailsMarkup({relevant:[],other:0,store:null,state:{},online:true}).html,/No pending changes/);
});
