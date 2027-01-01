import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completedByName,taskColumns} from '../task-people.js';

const me='mike@example.test';
test('The last person to finish a chore is shown by name',()=>{
 const columns=taskColumns({members:[me],me,myName:'Mike',people:['Emilee']});
 assert.equal(completedByName(me,{person:''},columns,[me]),'Mike');
 // Emilee has no account of her own, so her chores are finished from Mike's.
 assert.equal(completedByName(me,{person:'Emilee'},columns,[me]),'Emilee');
 // Without a name on the account, the caller falls back to saying "Me".
 assert.equal(completedByName(me,{},taskColumns({members:[me],me}),[me]),'');
});
test('With two accounts, each is named for what they did themselves',()=>{
 const emilee='emilee@example.test',members=[me,emilee],columns=taskColumns({members,me,myName:'Mike',people:['Emilee']});
 assert.equal(completedByName(emilee,{},columns,members),'Emilee');
 assert.equal(completedByName(me,{person:'Emilee'},columns,members),'Mike');
 assert.equal(completedByName('gone@example.test',{},columns,members),'');
});
