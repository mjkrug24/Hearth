import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanPeople,taskColumn,taskColumns,taskOwner} from '../task-people.js';

const me='mike@example.com',labels=columns=>columns.map(column=>column.label);
test('Columns are you, other people, then the household',()=>{
 assert.deepEqual(labels(taskColumns({members:['device'],me:'device'})),['Me','Household']);
 const columns=taskColumns({members:[me],me,myName:'Mike',people:['Emilee']});
 assert.deepEqual(columns,[{id:me,label:'Mike'},{id:'person:Emilee',label:'Emilee'},{id:'',label:'Household'}]);
 assert.deepEqual(labels(taskColumns({members:[me],me,myName:'Mike',people:['mike','Emilee']})),['mike','Emilee','Household']);
});
test('A name joins its person’s account later, keeping the tasks already given to it',()=>{
 const email='emilee.k@example.com',tasks=[{person:'Emilee'},{assignedTo:email},{assignedTo:me},{},{assignedTo:'left@example.com'}];
 const columns=taskColumns({members:[email,me],me,myName:'Mike',people:['Emilee'],tasks});
 assert.deepEqual(labels(columns),['Mike','Emilee','Household']);
 assert.deepEqual(tasks.map(task=>taskColumn(task,columns).label),['Emilee','Emilee','Mike','Household','Household']);
 // Another device without the saved name still shows the person from the open tasks.
 assert.deepEqual(labels(taskColumns({members:[me],me,tasks})),['Me','Emilee','Household']);
 assert.deepEqual(labels(taskColumns({members:[me],me,tasks:[{person:'Old',done:true}]})),['Me','Household']);
});
test('Choosing a column sets one kind of owner and names are tidied',()=>{
 assert.deepEqual(taskOwner('person:Emilee'),{assignedTo:'',person:'Emilee',rotation:[]});
 assert.deepEqual(taskOwner(me),{assignedTo:me,person:''});assert.deepEqual(taskOwner(''),{assignedTo:'',person:''});
 assert.deepEqual(cleanPeople(' Emilee ,  emilee, Ellie  Krug,,'),['Emilee','Ellie Krug']);assert.deepEqual(cleanPeople([1,null,'A']),['A']);assert.deepEqual(cleanPeople(undefined),[]);
});
