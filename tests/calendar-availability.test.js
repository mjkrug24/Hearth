import test from 'node:test';
import assert from 'node:assert/strict';
import {dinnerAvailability,nextWorkoutTime} from '../calendar-availability.js';
import {draftMeals} from '../meal-draft.js';

const day='2026-12-16';
const now=new Date(day+'T14:00');
const timed=(time,end,details={})=>({date:day,endDate:day,time,end,...details});
const recipe=(id,minutes)=>({id,name:id,minutes,servings:1,portions:[{name:'Rice',unit:'cup',amount:1}]});

test('Dinner availability uses the longest continuous opening and excludes free calendar entries',()=>{
 const events=[timed('16:00','17:15'),timed('17:10','18:00'),timed('18:30','19:30'),
  timed('18:00','18:30',{transparency:'transparent'}),{...timed('00:00','00:00'),endDate:'2026-12-17',allDay:true,eventType:'birthday'}];
 assert.equal(dinnerAvailability(events,[day],now).get(day),30);
 assert.equal(dinnerAvailability([...events,{date:day,endDate:'2026-12-17',allDay:true}],[day],now).get(day),0);
 assert.equal(dinnerAvailability([],[day],new Date(day+'T19:35:20')).get(day),24);
});

test('Workout time starts in the next suitable slot and rounds up on busy days',()=>{
 const events=[timed('14:00','14:23'),timed('14:55','15:03')];
 assert.deepEqual(nextWorkoutTime(events,day,35,now),{time:'15:05',end:'15:40'});
 assert.equal(nextWorkoutTime([timed('14:00','20:45')],day,35,now),null);
 assert.equal(nextWorkoutTime([], '2026-12-15',35,now),null);
 assert.deepEqual(nextWorkoutTime([], '2026-12-17',35,now),{time:'06:00',end:'06:35'});
});

test('Calendar cooking limits apply to dinner on busy dates and leave lunch and other dates flexible',()=>{
 const recipes=[recipe('Quick dinner',15),recipe('Slow dinner',35)];
 const rows=draftMeals({startDate:day,recipes,maxMinutes:45,slots:['lunch','dinner'],dinnerMinutes:new Map([[day,20]])});
 assert.deepEqual(rows[0].options.map(option=>option.name).sort(),['Quick dinner','Slow dinner']);
 assert.deepEqual(rows[1].options.map(option=>option.name),['Quick dinner']);
 assert.equal(rows[1].calendarMinutes,20);
 assert.ok(rows[3].options.some(option=>option.name==='Slow dinner'));
});
