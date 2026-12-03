import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTemplates,templateIssues} from '../workout-templates-model.js';

const workout=(entries)=>({id:'one',name:'Home workout',notes:'Warm up first',entries});
const movement=(exerciseId='chair-squat',sets=[{reps:10,load:0}])=>({exerciseId,sets});

test('workout templates preserve prescriptions without counting them as completed sets',()=>{
 const source=workout([movement('goblet-squat',[{reps:'12',load:'25',effort:8}]),{exerciseId:'custom',name:'Calf hold',pattern:'hinge',measure:'seconds',sets:[{reps:240,load:''}]}]);
 const [result]=normalizeTemplates([source]);
 assert.deepEqual(result.entries[0].sets,[{reps:12,load:25}]);
 assert.deepEqual(result.entries[1],{exerciseId:'custom',name:'Calf hold',pattern:'hinge',measure:'seconds',sets:[{reps:240,load:''}]});
 assert.equal(source.entries[0].sets[0].effort,8);
});

test('template normalization rejects invalid sets, duplicate ids, and empty workouts',()=>{
 const source=workout([movement('chair-squat',[null,{reps:0},{reps:201},{reps:10,load:-1},{reps:10,load:'bad'},{reps:10,load:''}])]);
 const result=normalizeTemplates([null,source,source,{id:'empty',name:'Empty',entries:[]}]);
 assert.equal(result.length,1);assert.deepEqual(result[0].entries[0].sets,[{reps:10,load:''}]);
 assert.deepEqual(normalizeTemplates({}),[]);
});

test('templates flag equipment and restriction changes and preserve unknown exercises for review',()=>{
 const [result]=normalizeTemplates([workout([movement('goblet-squat'),movement('removed-exercise'),{...movement('custom'),name:'My push',pattern:'push'}])]);
 assert.equal(result.entries.length,3);
 assert.equal(templateIssues(result,{equipment:['dumbbells']}).length,1);
 const issues=templateIssues(result,{limitations:['push']});assert.equal(issues.length,3);
 assert.match(issues[0],/equipment or movement limitations/);assert.match(issues[1],/unavailable/);assert.match(issues[2],/excluded/);
});

test('templates and their entries and sets stay bounded',()=>{
 const entries=Array.from({length:35},()=>movement('chair-squat',Array.from({length:25},()=>({reps:10,load:''}))));
 const result=normalizeTemplates(Array.from({length:105},(_,index)=>({...workout(entries),id:String(index)})));
 assert.equal(result.length,100);assert.equal(result[0].entries.length,30);assert.equal(result[0].entries[0].sets.length,20);
});
