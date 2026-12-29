import test from 'node:test';
import assert from 'node:assert/strict';
import {entriesOf,forPerson,nameList,nutritionPeople,targetsOf,withTargets} from '../nutrition-people.js';
import {mergeSettings} from '../settings-merge.js';
import {restorePlan} from '../backup.js';

test('the account owner comes first and is not listed twice',()=>{
 assert.deepEqual(nutritionPeople({myName:'Mike',people:['Emilee','mike']}),[{id:'',label:'Mike'},{id:'Emilee',label:'Emilee'}]);
 assert.deepEqual(nutritionPeople({}),[{id:'',label:'Me'}]);
});
test('entries without a person belong to the owner',()=>{
 const logs=[{id:'a'},{id:'b',person:'Emilee'},{id:'c',person:''}];
 assert.deepEqual(entriesOf(logs,'').map(row=>row.id),['a','c']);
 assert.deepEqual(entriesOf(logs,'emilee').map(row=>row.id),['b']);
 assert.deepEqual(forPerson(logs[1],''),{id:'b'});
 assert.deepEqual(forPerson(logs[0],'Emilee'),{id:'a',person:'Emilee'});
 assert.equal(nameList(['Mike','Emilee','Ellie']),'Mike, Emilee and Ellie');
});
test('targets are kept per person whatever the capitals',()=>{
 const record=withTargets(withTargets({},'Emilee',{protein:1}),'emilee',{protein:2});
 assert.deepEqual(record,{emilee:{protein:2}});assert.deepEqual(targetsOf(record,'Emilee'),{protein:2});assert.equal(targetsOf(null,'Emilee'),null);
});
test('two devices changing different people’s targets and weights both win',()=>{
 const base={peopleTargets:{A:{protein:1},B:{protein:1}},peopleWeights:[]};
 const merged=mergeSettings(base,{peopleTargets:{A:{protein:2},B:{protein:1}},peopleWeights:[{id:'1',person:'A'}]},{peopleTargets:{A:{protein:1},B:{protein:3}},peopleWeights:[{id:'2',person:'B'}]});
 assert.deepEqual(merged.conflicts,[]);assert.deepEqual(merged.settings.peopleTargets,{A:{protein:2},B:{protein:3}});assert.equal(merged.settings.peopleWeights.length,2);
});
test('a backup restores other people’s targets and weights',()=>{
 const plan=restorePlan({personal:{peopleTargets:{A:{protein:1},B:{protein:9}},peopleWeights:[{id:'1',person:'B'}]}},{personal:{peopleTargets:{A:{protein:5}},peopleWeights:[]}},[]);
 assert.deepEqual(plan.personal.peopleTargets,{A:{protein:5},B:{protein:9}});assert.equal(plan.personal.peopleWeights.length,1);
});
