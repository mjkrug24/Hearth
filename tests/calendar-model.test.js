import test from 'node:test';
import assert from 'node:assert/strict';
import {eventsByDay,occursOn,addDays,parseDay,dateKey} from '../calendar-model.js';

const events=[
 {id:'a',date:'2026-09-14',time:'09:00',end:'10:00'},
 {id:'b',date:'2026-09-14',endDate:'2026-09-17',allDay:true},
 {id:'c',date:'2026-09-15',endDate:'2026-09-16',time:'22:00',end:'02:00'},
 {id:'d',date:'2026-09-15',endDate:'2026-09-16',time:'23:00',end:'00:00'},
 {id:'e',date:'2026-08-01',endDate:'2026-12-01',allDay:true},
 {id:'f',date:'2025-01-01',time:'09:00',end:'10:00'},
 {id:'g',date:'not a date',time:'09:00',end:'10:00'},
];

test('eventsByDay matches checking every event on every day',()=>{
 const first='2026-09-10',last='2026-09-20',byDay=eventsByDay(events,first,last);
 for(let d=parseDay(first);dateKey(d)<=last;d=addDays(d,1)){
  const key=dateKey(d);
  assert.deepEqual((byDay.get(key)||[]).map(e=>e.id),events.filter(e=>e.date!=='not a date'&&occursOn(e,key)).map(e=>e.id),key);
 }
});

test('eventsByDay keeps to the requested days',()=>{
 const byDay=eventsByDay(events,'2026-09-15','2026-09-15');
 assert.deepEqual([...byDay.keys()],['2026-09-15']);
 assert.deepEqual(byDay.get('2026-09-15').map(e=>e.id),['b','c','d','e']);
});
