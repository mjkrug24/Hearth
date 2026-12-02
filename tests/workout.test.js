import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleExercises,normalizeSessions,recommendSchedule,recommendWorkout} from '../workout-model.js';

const session=(date,effort,exerciseId='chair-squat')=>({id:`${date}-${effort}`,date,entries:[{exerciseId,sets:[{reps:10,effort,load:0}]}]});

test('equipment and written movement restrictions exclude affected recommendations',()=>{
 const options=eligibleExercises({equipment:['bodyweight','dumbbells'],notes:'Avoid squats and pushing; shoulder pain'});
 assert.ok(options.length>0);
 assert.ok(options.every(exercise=>exercise.pattern!=='squat'&&exercise.pattern!=='push'&&!exercise.avoid.includes('shoulder')));
 assert.ok(options.every(exercise=>exercise.requires.every(item=>['bodyweight','dumbbells'].includes(item))));
});

test('a missed plan is replanned, but an actual hard session changes the next date',()=>{
 const profile={days:3,availableDays:[0,1,2,3,4,5,6]};
 const first=recommendSchedule(profile,[],'2026-12-02');
 assert.equal(first[0].type,'planned');
 // The user did not train on the first planned day; it is not treated as completed.
 assert.equal(recommendSchedule(profile,[],'2026-12-03')[0].type,'planned');
 const moderate=recommendSchedule(profile,[session('2026-12-02',6)],'2026-12-03');
 const hard=recommendSchedule(profile,[session('2026-12-02',9)],'2026-12-03');
 assert.equal(moderate.find(day=>day.type==='planned')?.date,'2026-12-04');
 assert.equal(hard.find(day=>day.type==='planned')?.date,'2026-12-05');
});

test('per-set effort changes the next prescription for that movement',()=>{
 const profile={days:3,minutes:35,limitations:['squat','hinge','pull','core']};
 const easy=recommendWorkout(profile,[session('2026-12-02',5,'wall-pushup')],'2026-12-04');
 const hard=recommendWorkout(profile,[session('2026-12-02',9,'wall-pushup')],'2026-12-04');
 assert.equal(easy.exercises[0].exercise.pattern,'push');
 assert.equal(easy.exercises[0].sets,3);
 assert.equal(hard.exercises[0].sets,1);
});

test('custom completed movements count toward schedule and history stays bounded',()=>{
 const custom={id:'custom-1',date:'2026-12-02',entries:[{exerciseId:'custom',name:'Stair step-ups',pattern:'squat',sets:[{reps:8,effort:7,load:0}]}]};
 assert.equal(recommendSchedule({days:2},[custom],'2026-12-02')[0].type,'done');
 const many=Array.from({length:220},(_,index)=>({...session('2026-12-02',7),id:String(index)}));
 assert.equal(normalizeSessions(many).length,200);
});
