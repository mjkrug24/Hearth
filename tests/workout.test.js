import test from 'node:test';
import assert from 'node:assert/strict';
import {averageEffort,eligibleExercises,exerciseHistory,isCompletedWorkoutSet,normalizeSessions,recommendSchedule,recommendWorkout,recommendShortWorkout,plannedSets} from '../workout-model.js';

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

test('separate workout logs on one day count as one training day',()=>{
 const profile={days:2},single=[session('2026-12-02',6)],split=[...single,session('2026-12-02',6,'wall-pushup')];
 assert.equal(recommendSchedule(profile,single,'2026-12-03').find(day=>day.type==='planned').date,'2026-12-05');
 assert.equal(recommendSchedule(profile,split,'2026-12-03').find(day=>day.type==='planned').date,'2026-12-05');
});
test('future logs do not count as completed or change the current schedule',()=>{
 const empty=recommendSchedule({days:3},[],'2026-12-02'),future=recommendSchedule({days:3},[session('2026-12-04',10)],'2026-12-02');
 assert.deepEqual(future,empty);
});
test('invalid dates and empty sets are ignored, and timed holds retain seconds',()=>{
 const invalid=session('2026-02-30',7),timed=session('2026-12-02',7,'side-plank');timed.entries[0].sets=[null,{reps:240,effort:7,load:0}];
 const result=normalizeSessions([invalid,timed]);assert.equal(result.length,1);assert.deepEqual(result[0].entries[0].sets,[{reps:240,unit:'seconds',effort:7,load:0}]);
});

test('explicitly completed unrated sets survive normalization while unmarked prefills do not',()=>{
 const workout=session('2026-12-02',7,'side-plank');
 workout.entries[0].sets=[{reps:20,load:0,effort:''},{reps:35,load:0,completed:true,effort:null},
  {reps:30,load:0,effort:7},{reps:15,load:0,completed:true,effort:'12'},{reps:0,load:0,completed:true}];
 const normalized=normalizeSessions([workout]);
 assert.deepEqual(normalized[0].entries[0].sets,[{reps:35,unit:'seconds',load:0,completed:true},{reps:30,unit:'seconds',effort:7,load:0}]);
 assert.deepEqual(normalizeSessions(normalized),normalized);
 assert.equal(isCompletedWorkoutSet({effort:'7'}),true);
 assert.equal(isCompletedWorkoutSet({completed:true,effort:''}),true);
 assert.equal(isCompletedWorkoutSet({completed:true,effort:0}),false);
 assert.equal(isCompletedWorkoutSet({effort:''}),false);
});

test('unrated completed sets count toward training and volume without changing effort averages',()=>{
 const unrated=session('2026-12-02',7),firstSet=unrated.entries[0].sets[0];
 unrated.entries[0].sets=[{reps:11,load:15,completed:true},{reps:12,load:20,completed:true}];
 const profile={days:3,focus:'lower',minutes:35};
 const next=sessions=>recommendSchedule(profile,sessions,'2026-12-03').find(day=>day.type==='planned')?.date;
 const workout=sessions=>recommendWorkout(profile,sessions,'2026-12-03').exercises.find(item=>item.exercise.pattern==='squat');
 assert.equal(recommendSchedule(profile,[unrated],unrated.date)[0].type,'done');
 assert.equal(next([unrated]),'2026-12-04');
 assert.equal(workout([unrated]).sets,2);
 assert.deepEqual(exerciseHistory(normalizeSessions([unrated]),'chair-squat'),[{date:unrated.date,count:2,reps:12,load:20,effort:null}]);

 const hard={...unrated,entries:[{...unrated.entries[0],sets:[...unrated.entries[0].sets,{...firstSet,effort:9}]}]};
 assert.equal(averageEffort([hard],unrated.date,unrated.date),9);
 assert.equal(next([hard]),'2026-12-05');
 assert.equal(workout([hard]).sets,1);
 assert.deepEqual(exerciseHistory(normalizeSessions([hard]),'chair-squat'),[{date:unrated.date,count:3,reps:12,load:20,effort:9}]);
 assert.deepEqual(plannedSets('chair-squat',1,[unrated],'2026-12-03'),[{reps:11,load:15,effort:''}]);
});

test('workout focus and preferred alternatives retain equipment and injury filtering',()=>{
 const profile={equipment:['dumbbells','bands'],focus:'upper',preferredExercises:{push:'dumbbell-floor-press',pull:'barbell-row'}};
 const workout=recommendWorkout(profile,[],'2026-09-15');assert.ok(workout.exercises.every(item=>['push','pull','core'].includes(item.exercise.pattern)));
 assert.equal(workout.exercises.find(item=>item.exercise.pattern==='push').exercise.id,'dumbbell-floor-press');assert.ok(!workout.exercises.some(item=>item.exercise.id==='barbell-row'));
 const excluded=recommendWorkout({...profile,limitations:['shoulder']},[],'2026-09-15');assert.ok(!excluded.exercises.some(item=>item.exercise.id==='dumbbell-floor-press'));
});

test('short workouts trim sets without changing the saved profile or movement filters',()=>{
 const date='2026-12-16',profile=Object.freeze({equipment:['dumbbells'],minutes:50,limitations:['push']});
 const standard=recommendWorkout(profile,[],date);
 const short=recommendShortWorkout(profile,[],date,standard);
 assert.equal(short.minutes,20);
 assert.ok(short.workout.exercises.length<standard.exercises.length);
 assert.ok(short.workout.exercises.every(({exercise})=>exercise.pattern!=='push'&&exercise.requires.every(id=>['bodyweight','dumbbells'].includes(id))));
 assert.equal(profile.minutes,50);
 const quick=recommendShortWorkout({...profile,minutes:20},[],date);
 assert.equal(quick.minutes,10);
 assert.equal(quick.workout.exercises.length,2);
 assert.ok(quick.workout.exercises.every(({sets})=>sets===1));
 const core={equipment:['bodyweight'],minutes:20,focus:'core'};
 const quickCore=recommendShortWorkout({...core,minutes:35},[],date);
 assert.equal(quickCore.minutes,20);
 assert.deepEqual(quickCore.workout,recommendWorkout(core,[],date));
 const hardCore=[session('2026-12-15',9,'dead-bug')];
 assert.equal(recommendShortWorkout({...core,minutes:35},hardCore,date).minutes,20);
 assert.equal(recommendShortWorkout(core,hardCore,date),null);
});

test('workout prefills use saved plans or previous reps and loads, never previous effort',()=>{
 const logs=[{id:'last',date:'2026-12-01',entries:[{exerciseId:'band-row',sets:[{reps:12,effort:8,load:25},{reps:10,effort:9,load:30}]}]}];
 assert.deepEqual(plannedSets('band-row',3,logs,'2026-12-02'),[{reps:12,load:25,effort:''},{reps:10,load:30,effort:''},{reps:10,load:30,effort:''}]);
 assert.deepEqual(plannedSets('band-row',1,logs,'2026-12-02',[{reps:8,load:15}]),[{reps:8,load:15,effort:''}]);
 assert.deepEqual(plannedSets('band-row',1,logs,'2026-12-02',[{reps:8,load:''}]),[{reps:8,load:25,effort:''}]);
 assert.deepEqual(plannedSets('band-row',1,logs,'2026-12-02',[{reps:8,load:0}]),[{reps:8,load:0,effort:''}]);
 assert.deepEqual(plannedSets('band-row',1,logs,'2026-11-30'),[{reps:8,load:'',effort:''}]);
 assert.deepEqual(plannedSets('side-plank',1,[],'2026-12-02'),[{reps:20,load:0,effort:''}]);
});

test('custom timed workouts retain seconds longer than a rep limit through normalization',()=>{
 const entry={exerciseId:'custom',name:'Wall hold',pattern:'squat',measure:'seconds',sets:[{reps:300,effort:7,load:0}]};
 const normalized=normalizeSessions([{id:'hold',date:'2026-12-02',entries:[entry]}])[0];
 assert.equal(normalized.entries[0].measure,'seconds');assert.equal(normalized.entries[0].sets[0].reps,300);assert.equal(normalized.entries[0].sets[0].unit,'seconds');
});

test('generated targets progress after two comparable workout days with manageable effort',()=>{
 const profile={equipment:['dumbbells'],focus:'upper',preferredExercises:{push:'dumbbell-floor-press'}};
 const day='2026-12-04',exerciseId='dumbbell-floor-press';
 const logged=(date,reps,load,effort=6)=>({id:date,date,entries:[{exerciseId,sets:[{reps,load,effort},{reps,load,effort}]}]});
 const target=(a,b)=>recommendWorkout(profile,[a,b],day).exercises.find(item=>item.exercise.id===exerciseId);
 const previous=logged('2026-11-26',10,25),latest=logged('2026-12-01',10,25);
 const repTarget=target(previous,latest).progression;
 assert.equal(repTarget.reps,11);
 assert.equal(repTarget.load,25);
 const weightTarget=target(logged('2026-11-26',12,25),logged('2026-12-01',12,25)).progression;
 assert.equal(weightTarget.reps,8);
 assert.equal(weightTarget.load,27.5);
 assert.equal(target(previous,logged('2026-12-01',10,27.5)).progression,undefined);
 assert.equal(target(previous,logged('2026-12-01',10,25,9)).progression,undefined);
 const incomplete=logged('2026-12-01',10,25);incomplete.entries[0].sets[1]={reps:10,load:25,completed:true};
 assert.equal(target(previous,incomplete).progression,undefined);
 assert.equal(target(latest,latest).progression,undefined);
 assert.equal(target(logged('2026-11-26',12,0),logged('2026-12-01',12,0)).progression,undefined);
 assert.deepEqual(plannedSets(exerciseId,1,[previous,latest],day,null,{progression:repTarget}),[{reps:11,load:25,effort:''}]);
 assert.deepEqual(plannedSets(exerciseId,1,[previous,latest],day,[{reps:8,load:20}],{progression:repTarget}),[{reps:8,load:20,effort:''}]);
});

test('recommendations repeat the latest eligible movement and retain comparable progress',()=>{
 const profile={equipment:['dumbbells','bench'],focus:'upper'};
 const latest='dumbbell-shoulder-press',alternate='dumbbell-floor-press';
 const sessions=[session('2026-12-01',6,alternate),...
  ['2026-12-02','2026-12-04'].map(date=>({id:date,date,entries:[{exerciseId:latest,sets:[{reps:10,effort:6,load:20},{reps:10,effort:6,load:20}]}]}))];
 const push=overrides=>recommendWorkout({...profile,...overrides},sessions,'2026-12-05').exercises.find(item=>item.exercise.pattern==='push');
 assert.equal(push().exercise.id,latest);
 assert.equal(push().progression.reps,11);
 assert.equal(push({preferredExercises:{push:'bench-pushup'}}).exercise.id,'bench-pushup');
 assert.equal(push({limitations:['overhead']}).exercise.id,alternate);
 assert.equal(push({excludedExercises:[latest]}).exercise.id,alternate);
 assert.equal(push({equipment:[]}).exercise.id,'wall-pushup');
});

test('an exact exercise exclusion takes priority over a saved preference',()=>{
 const profile={equipment:['dumbbells'],excludedExercises:['dumbbell-floor-press'],preferredExercises:{push:'dumbbell-floor-press'}};
 const suggestion=recommendWorkout({...profile,focus:'upper'},[],'2026-12-04').exercises.find(item=>item.exercise.pattern==='push');
 assert.ok(suggestion);
 assert.notEqual(suggestion.exercise.id,'dumbbell-floor-press');
 assert.ok(eligibleExercises(profile).every(exercise=>exercise.id!=='dumbbell-floor-press'));
});
