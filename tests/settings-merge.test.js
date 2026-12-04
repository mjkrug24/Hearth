import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSettings,settingsEqual} from '../settings-merge.js';

const food=(id,servings=1)=>({id,name:id,date:'2026-12-04',servings});
const session=(id,date='2026-12-04')=>({id,date,entries:[]});
const template=(id,name=id)=>({id,name,entries:[]});

test('independent additions from phone and desktop preserve food logs and workout rows',()=>{
 const base={theme:'light',macroLogs:[food('breakfast')],workouts:{sessions:[session('warm-up')]}};
 const phone={...base,macroLogs:[...base.macroLogs,food('lunch')],workouts:{...base.workouts,sessions:[session('phone'),...base.workouts.sessions]}};
 const desktop={...base,macroLogs:[...base.macroLogs,food('dinner')],workouts:{...base.workouts,templates:[template('legs')]}};
 const merged=mergeSettings(base,phone,desktop);
 assert.deepEqual(merged,{settings:{theme:'light',macroLogs:[food('breakfast'),food('dinner'),food('lunch')],
  workouts:{sessions:[session('warm-up'),session('phone')],templates:[template('legs')]}},conflicts:[]});
 merged.settings.workouts.templates[0].name='new name';
 assert.equal(desktop.workouts.templates[0].name,'legs');
});

test('unrelated edits and deletions merge instead of keeping a stale row',()=>{
 const base={macroLogs:[food('coffee'),food('sandwich')],workouts:{templates:[template('legs'),template('upper')]}};
 const phone={macroLogs:[food('sandwich')],workouts:{templates:[template('legs','Legs at home'),template('upper')]}};
 const desktop={macroLogs:[food('coffee'),food('sandwich',2)],workouts:{templates:[template('legs')]}};
 assert.deepEqual(mergeSettings(base,phone,desktop),{
  settings:{macroLogs:[food('sandwich',2)],workouts:{templates:[template('legs','Legs at home')]}},conflicts:[],
 });
});

test('conflicts identify the whole changed record including a delete versus edit',()=>{
 const base={macroLogs:[food('tea'),food('toast')],workouts:{sessions:[session('evening')],profile:{minutes:20}}};
 const phone={macroLogs:[food('toast',2)],workouts:{sessions:[session('evening','2026-12-03')],profile:{minutes:35}}};
 const desktop={theme:'dark',macroLogs:[food('tea',2),food('toast',3),food('coffee')],workouts:{sessions:[],profile:{minutes:50}}};
 const mine=mergeSettings(base,phone,desktop);
 const other=mergeSettings(base,phone,desktop,{resolve:'remote'});
 assert.deepEqual(mine.conflicts,[{key:'/macroLogs/tea',label:'Food log: tea'},{key:'/macroLogs/toast',label:'Food log: toast'},
  {key:'/workouts/profile/minutes',label:'Workout duration'},{key:'/workouts/sessions/evening',label:'Workout log: 2026-12-03'}]);
 assert.deepEqual(other.conflicts,mine.conflicts);
 assert.deepEqual(mine.settings,{theme:'dark',macroLogs:[food('toast',2),food('coffee')],
  workouts:{sessions:[session('evening','2026-12-03')],profile:{minutes:35}}});
 assert.deepEqual(other.settings,desktop);
});

test('profile fields and keyed preferences merge while unordered memberships track removals',()=>{
 const base={favorites:['oats','beans'],calendarColors:{home:3},workouts:{profile:{days:3,minutes:20,equipment:['bodyweight','bands'],
  availableDays:[1,2],limitations:['overhead'],preferredExercises:{push:'wall-push-up'},excludedExercises:[]}}};
 const phone={favorites:['beans','pasta'],calendarColors:{home:3,personal:1},workouts:{profile:{...base.workouts.profile,
  days:4,equipment:['bodyweight'],availableDays:[2,1],preferredExercises:{push:'wall-push-up',pull:'row'}}}};
 const desktop={favorites:['oats','beans','soup'],calendarColors:{home:4},workouts:{profile:{...base.workouts.profile,
  minutes:35,equipment:['bands','bodyweight','dumbbells'],availableDays:[1,2,3],limitations:[],excludedExercises:['wall-push-up']}}};
 assert.deepEqual(mergeSettings(base,phone,desktop),{settings:{favorites:['beans','soup','pasta'],calendarColors:{home:4,personal:1},
  workouts:{profile:{days:4,minutes:35,equipment:['bodyweight','dumbbells'],availableDays:[1,2,3],limitations:[],
   preferredExercises:{push:'wall-push-up',pull:'row'},excludedExercises:['wall-push-up']}}},conflicts:[]});
});

test('missing containers and explicit null have distinct semantics',()=>{
 assert.deepEqual(mergeSettings({}, {workouts:{profile:{days:3}},macroTargets:null}, {workouts:{templates:[template('stairs')]}}),
  {settings:{workouts:{profile:{days:3},templates:[template('stairs')]},macroTargets:null},conflicts:[]});
 const target={protein:110,carbs:210,fat:60};
 const base={macroTargets:target,macroLogs:[food('tea')]};
 assert.deepEqual(mergeSettings(base,{macroTargets:null,macroLogs:[]},base),{settings:{macroTargets:null,macroLogs:[]},conflicts:[]});
 assert.deepEqual(mergeSettings(base,{},base),{settings:{},conflicts:[]});
});

test('reordering records and nested keys does not conflict with an edit',()=>{
 const base={macroLogs:[{id:'coffee',name:'coffee',servings:1},food('tea')]};
 const phone={macroLogs:[food('tea'),{servings:1,name:'coffee',id:'coffee'}]};
 const desktop={macroLogs:[food('coffee',2),food('tea')]};
 assert.deepEqual(mergeSettings(base,phone,desktop),{settings:desktop,conflicts:[]});
 assert.equal(settingsEqual({one:1,two:2},{two:2,one:1}),true);
 assert.equal(settingsEqual({one:null},{}),false);
});

test('conflict keys escape calendar IDs and malformed legacy lists stay intact',()=>{
 const id='personal/one~two';
 const base={calendarColors:{[id]:1},macroLogs:[{name:'Legacy'}]};
 const phone={calendarColors:{[id]:2},macroLogs:[{name:'Legacy'},food('added')]};
 const desktop={calendarColors:{[id]:3},macroLogs:[{name:'Legacy'}]};
 const merged=mergeSettings(base,phone,desktop);
 assert.deepEqual(merged.settings,phone);
 assert.equal(merged.conflicts[0].key,'/calendarColors/personal~1one~0two');
});
