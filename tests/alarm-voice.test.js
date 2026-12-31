import test from 'node:test';
import assert from 'node:assert/strict';
import {announcement,secondsLeft} from '../alarm-voice.js';

const away=(state,age)=>({id:0,name:'Away',state,...age==null?{}:{age}});

test('Countdowns say how long is really left, rounded down',()=>{
 assert.equal(announcement('armed',away('pending',0)),'Warning. You have 30 seconds to disarm the alarm.');
 assert.equal(announcement('armed',away('pending',4)),'Warning. You have 25 seconds to disarm the alarm.');
 assert.equal(announcement('armed',away('pending',28)),'Warning. Disarm the alarm now.');
 assert.equal(announcement('disarmed',away('arming',1)),'Away alarm is turning on. You have 55 seconds to leave.');
 assert.equal(secondsLeft(away('pending',500)),0);
});
test('Changes are announced once, and opening Hearth is quiet unless something is happening',()=>{
 assert.equal(announcement('arming',away('armed')),'Away alarm is now on.');assert.equal(announcement('armed',away('disarmed')),'Away alarm is off.');
 assert.equal(announcement('pending',away('pending',6)),'');
 for(const state of ['armed','disarmed'])assert.equal(announcement(undefined,away(state)),'');
 assert.match(announcement(undefined,away('triggered')),/has been triggered/);assert.match(announcement(undefined,away('pending',2)),/25 seconds/);
});
