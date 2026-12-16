import test from 'node:test';
import assert from 'node:assert/strict';
import {exerciseTrendHTML} from '../workout-progress.js';

const day=(date,load,reps=10,count=2)=>({date,load,reps,count,effort:7});

test('the exercise trend charts the heaviest weight per day, oldest first, labelling the latest',()=>{
 const history=[day('2026-09-14',47.5),day('2026-09-10',45),day('2026-09-07',42.5)];
 const html=exerciseTrendHTML(history,{timed:false,weighted:true});
 assert.match(html,/Last 3 training days/);
 assert.match(html,/Heaviest weight, lb/);
 const labels=[...html.matchAll(/aria-label="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(labels.length,3);
 assert.match(labels[0],/Sep 7: 42\.5 lb, 2 sets/);
 assert.match(labels[2],/Sep 14: 47\.5 lb, 2 sets/);
 assert.equal((html.match(/class="column-chart-value"/g)||[]).length,1);
 assert.match(html,/class="column-chart-value"[^>]*>47\.5</);
});

test('bodyweight and timed exercises chart reps or seconds, and one day is not a trend',()=>{
 assert.match(exerciseTrendHTML([day('2026-09-14',0,12),day('2026-09-10',0,1)],{timed:false,weighted:false}),/Most reps in a set[\s\S]*1 rep, 2 sets/);
 assert.match(exerciseTrendHTML([day('2026-09-14',0,45),day('2026-09-10',0,40)],{timed:true,weighted:false}),/Longest hold, seconds[\s\S]*45 sec/);
 assert.equal(exerciseTrendHTML([day('2026-09-14',40)],{timed:false,weighted:true}),'');
 assert.equal((exerciseTrendHTML(Array.from({length:12},(_,i)=>day(`2026-09-${String(20-i).padStart(2,'0')}`,40+i)),{timed:false,weighted:true}).match(/role="img"/g)||[]).length,8);
});
