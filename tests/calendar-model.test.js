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

test('shiftEnd keeps an event the same length when its start moves',async()=>{
 const {shiftEnd}=await import('../calendar-model.js');
 const end={endDate:'2026-09-18',end:'11:00'};
 // Later start time: a 10–11 event becomes 14–15.
 assert.deepEqual(shiftEnd({date:'2026-09-18',time:'10:00'},{date:'2026-09-18',time:'14:00'},end),{endDate:'2026-09-18',end:'15:00'});
 // New date: the end date moves too.
 assert.deepEqual(shiftEnd({date:'2026-09-18',time:'10:00'},{date:'2026-09-20',time:'10:00'},end),{endDate:'2026-09-20',end:'11:00'});
 // Past midnight: 23:30 start with a 90 minute event ends at 01:00 the next day.
 assert.deepEqual(shiftEnd({date:'2026-09-18',time:'10:00'},{date:'2026-09-18',time:'23:30'},{endDate:'2026-09-18',end:'11:30'}),{endDate:'2026-09-19',end:'01:00'});
 // Earlier start that crosses back over midnight.
 assert.deepEqual(shiftEnd({date:'2026-09-19',time:'00:30'},{date:'2026-09-18',time:'23:00'},{endDate:'2026-09-19',end:'01:00'}),{endDate:'2026-09-18',end:'23:30'});
 // Across the daylight-saving change the clock time still moves by whole hours.
 assert.deepEqual(shiftEnd({date:'2026-10-31',time:'09:00'},{date:'2026-11-02',time:'09:00'},{endDate:'2026-10-31',end:'10:00'}),{endDate:'2026-11-02',end:'10:00'});
 // An all-day event has no end clock time: only the end date moves.
 assert.deepEqual(shiftEnd({date:'2026-09-18',time:'10:00'},{date:'2026-09-21',time:'10:00'},{endDate:'2026-09-19',end:''}),{endDate:'2026-09-22',end:''});
 // Incomplete input leaves the end alone.
 assert.equal(shiftEnd(null,{date:'2026-09-18',time:'10:00'},end),null);
 assert.equal(shiftEnd({date:'2026-09-18',time:'10:00'},{date:'',time:'10:00'},end),null);
});

test('dateRange shortens a range in one month and names the year only across years',async()=>{
 const {dateRange}=await import('../calendar-model.js');
 const plain=s=>s.replace(/\s+/g,' ');
 assert.equal(plain(dateRange(new Date(2026,8,14),new Date(2026,8,20),'en-US')),'Sep 14 – 20');
 assert.equal(plain(dateRange(new Date(2026,8,28),new Date(2026,9,4),'en-US')),'Sep 28 – Oct 4');
 assert.equal(plain(dateRange(new Date(2026,11,28),new Date(2027,0,3),'en-US')),'Dec 28, 2026 – Jan 3, 2027');
});
