import {isDateKey} from './calendar-model.js';
// A small, inspectable exercise library. Restrictions describe movements to avoid,
// not diagnoses or claims that an exercise is safe for a particular injury.
export const EQUIPMENT = [
  {id:'bodyweight', label:'Bodyweight'},
  {id:'bands', label:'Resistance bands'},
  {id:'dumbbells', label:'Dumbbells'},
  {id:'kettlebell', label:'Kettlebell'},
  {id:'bench', label:'Bench'},
  {id:'barbell', label:'Barbell and rack'},
  {id:'machines', label:'Weight machines'},
  {id:'cable', label:'Cable machine'},
];

export const LIMITATIONS = [
  {id:'knee', label:'Knee loading'},
  {id:'hip', label:'Hip loading'},
  {id:'back', label:'Low back loading'},
  {id:'shoulder', label:'Shoulder loading'},
  {id:'wrist', label:'Wrist loading'},
  {id:'ankle', label:'Ankle loading'},
  {id:'overhead', label:'Overhead movement'},
  {id:'squat', label:'Squats and lunges'},
  {id:'hinge', label:'Hip hinges and deadlifts'},
  {id:'push', label:'Pushing and pressing'},
  {id:'pull', label:'Pulling and rowing'},
  {id:'core', label:'Core or floor work'},
];

// Reps and cues are starting points. Users record the reps and any effort rating for each completed set.
export const EXERCISES = [
  {id:'chair-squat',name:'Chair squat',pattern:'squat',requires:['bodyweight'],avoid:['knee','hip','ankle'],reps:'8–12',cue:'Sit back toward a chair and stand with control.'},
  {id:'band-squat',name:'Band squat',pattern:'squat',requires:['bands'],avoid:['knee','hip','ankle'],reps:'8–12',cue:'Keep the movement within a comfortable range.'},
  {id:'goblet-squat',name:'Goblet squat',pattern:'squat',requires:['dumbbells'],avoid:['knee','hip','back','ankle'],reps:'8–12',cue:'Use a light weight you can control.'},
  {id:'kettlebell-squat',name:'Kettlebell squat',pattern:'squat',requires:['kettlebell'],avoid:['knee','hip','back','ankle'],reps:'8–12',cue:'Keep your feet planted and move comfortably.'},
  {id:'barbell-squat',name:'Barbell squat',pattern:'squat',requires:['barbell'],avoid:['knee','hip','back','ankle'],reps:'8–12',cue:'Use a load and depth you can control.'},
  {id:'leg-press',name:'Leg press',pattern:'squat',requires:['machines'],avoid:['knee','hip','back','ankle'],reps:'8–12',cue:'Move through a comfortable range; do not lock your knees.'},
  {id:'glute-bridge',name:'Glute bridge',pattern:'hinge',requires:['bodyweight'],avoid:['hip','back'],reps:'10–15',cue:'Lift your hips gently without arching your back.'},
  {id:'band-hip-hinge',name:'Band hip hinge',pattern:'hinge',requires:['bands'],avoid:['hip','back'],reps:'8–12',cue:'Move from the hips and keep the load light.'},
  {id:'dumbbell-hip-hinge',name:'Dumbbell hip hinge',pattern:'hinge',requires:['dumbbells'],avoid:['hip','back','knee'],reps:'8–12',cue:'Keep the weights close and move from the hips.'},
  {id:'kettlebell-deadlift',name:'Kettlebell deadlift',pattern:'hinge',requires:['kettlebell'],avoid:['hip','back','knee'],reps:'8–12',cue:'Start light and keep the bell close.'},
  {id:'barbell-deadlift',name:'Barbell deadlift',pattern:'hinge',requires:['barbell'],avoid:['hip','back','knee'],reps:'8–12',cue:'Use a load you can control through every rep.'},
  {id:'hamstring-curl',name:'Seated hamstring curl',pattern:'hinge',requires:['machines'],avoid:['knee','hip'],reps:'8–12',cue:'Move slowly without forcing the range.'},
  {id:'wall-pushup',name:'Wall push-up',pattern:'push',requires:['bodyweight'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Keep the body straight and move toward the wall.'},
  {id:'bench-pushup',name:'Incline push-up',pattern:'push',requires:['bodyweight','bench'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Use a stable bench and keep your body aligned.'},
  {id:'band-chest-press',name:'Band chest press',pattern:'push',requires:['bands'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Press forward without forcing shoulder range.'},
  {id:'dumbbell-floor-press',name:'Dumbbell floor press',pattern:'push',requires:['dumbbells'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Keep elbows in a comfortable position.'},
  {id:'dumbbell-shoulder-press',name:'Dumbbell shoulder press',pattern:'push',requires:['dumbbells'],avoid:['shoulder','wrist','overhead'],reps:'8–12',cue:'Press only through a comfortable range.'},
  {id:'barbell-bench-press',name:'Barbell bench press',pattern:'push',requires:['barbell','bench'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Use a spotter or safety arms when appropriate.'},
  {id:'chest-press-machine',name:'Chest press machine',pattern:'push',requires:['machines'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Adjust the seat and use a comfortable range.'},
  {id:'cable-chest-press',name:'Cable chest press',pattern:'push',requires:['cable'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Keep a stable stance and move smoothly.'},
  {id:'prone-w-raise',name:'Prone W raise',pattern:'pull',requires:['bodyweight'],avoid:['shoulder','back'],reps:'10–15',cue:'Lift your arms gently into a W; avoid straining your neck.'},
  {id:'band-row',name:'Seated band row',pattern:'pull',requires:['bands'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Pull toward your ribs; keep shoulders relaxed.'},
  {id:'dumbbell-row',name:'Supported dumbbell row',pattern:'pull',requires:['dumbbells','bench'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Support your body on the bench and pull smoothly.'},
  {id:'kettlebell-row',name:'Supported kettlebell row',pattern:'pull',requires:['kettlebell','bench'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Keep the free hand supported on the bench.'},
  {id:'barbell-row',name:'Barbell row',pattern:'pull',requires:['barbell'],avoid:['shoulder','wrist','back'],reps:'8–12',cue:'Use a light load and stable torso.'},
  {id:'seated-row-machine',name:'Seated row machine',pattern:'pull',requires:['machines'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Pull toward your ribs without jerking.'},
  {id:'cable-row',name:'Seated cable row',pattern:'pull',requires:['cable'],avoid:['shoulder','wrist'],reps:'8–12',cue:'Keep the torso still as you pull.'},
  {id:'dead-bug',name:'Dead bug',pattern:'core',requires:['bodyweight'],avoid:['back','hip'],reps:'8–12 / side',cue:'Keep your lower back comfortable against the floor.'},
  {id:'side-plank',name:'Side plank',pattern:'core',measure:'seconds',requires:['bodyweight'],avoid:['shoulder','wrist','back'],reps:'20–30 sec / side',cue:'Use your forearm and hold only while comfortable.'},
  {id:'bird-dog',name:'Bird dog',pattern:'core',requires:['bodyweight'],avoid:['wrist','shoulder','back','knee'],reps:'8–12 / side',cue:'Move one arm and opposite leg slowly.'},
  {id:'pallof-press-band',name:'Band Pallof press',pattern:'core',requires:['bands'],avoid:['shoulder','wrist','back'],reps:'8–12 / side',cue:'Press away from your chest without twisting.'},
  {id:'pallof-press-cable',name:'Cable Pallof press',pattern:'core',requires:['cable'],avoid:['shoulder','wrist','back'],reps:'8–12 / side',cue:'Keep the resistance light and torso steady.'},
];

const equipmentIds=new Set(EQUIPMENT.map(x=>x.id));
const limitationIds=new Set(LIMITATIONS.map(x=>x.id));
const patternIds=new Set(['squat','hinge','push','pull','core']);
const exerciseById=new Map(EXERCISES.map(x=>[x.id,x]));
export const getExercise=id=>exerciseById.get(id);
export function exerciseKey(entry){
 if(entry.exerciseId!=='custom')return entry.exerciseId;
 const name=String(entry.name||'').trim().toLowerCase().slice(0,80);
 return `custom:${entry.measure==='seconds'?'seconds':'reps'}:${name}`;
}
export function exerciseName(entry){
 return getExercise(entry.exerciseId)?.name||entry.name;
}
const dayNumber=value=>{const [year,month,day]=String(value).split('-').map(Number);return Math.floor(Date.UTC(year,month-1,day)/86400000);};
export const dayKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const addDay=(value,days)=>{const date=new Date(`${value}T12:00:00`);date.setDate(date.getDate()+days);return dayKey(date);};
const daysBetween=(a,b)=>dayNumber(b)-dayNumber(a);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function normalizeProfile(value={}){
 const profile=value&&typeof value==='object'?value:{};
 const equipment=Array.isArray(profile.equipment)?profile.equipment.filter(x=>equipmentIds.has(x)):[];
 const limitations=Array.isArray(profile.limitations)?profile.limitations.filter(x=>limitationIds.has(x)):[];
 const availableDays=Array.isArray(profile.availableDays)?profile.availableDays.filter(x=>Number.isInteger(x)&&x>=0&&x<=6):[0,1,2,3,4,5,6];
 const preferredExercises=Object.fromEntries(Object.entries(profile.preferredExercises||{}).filter(([pattern,id])=>EXERCISES.some(exercise=>exercise.pattern===pattern&&exercise.id===id)));
 const excludedExercises=Array.isArray(profile.excludedExercises)?profile.excludedExercises.filter(id=>typeof id==='string'&&(getExercise(id)||/^custom:(reps|seconds):.{1,80}$/u.test(id))):[];
 return {focus:['full','upper','lower','core'].includes(profile.focus)?profile.focus:'full',preferredExercises,excludedExercises:[...new Set(excludedExercises)],equipment:[...new Set(['bodyweight',...equipment])],limitations:[...new Set(limitations)],notes:String(profile.notes||'').slice(0,500),days:clamp(Math.round(Number(profile.days)||3),2,4),minutes:[20,35,50].includes(Number(profile.minutes))?Number(profile.minutes):35,availableDays:[...new Set(availableDays)].sort()};
}

export function inferredLimitations(notes=''){
 const value=String(notes).toLowerCase();
 const patterns={knee:/\b(knee|kneecap|acl|meniscus)\b/,hip:/\b(hip|groin)\b/,back:/\b(back|spine|spinal|sciatic|lumbar)\b/,shoulder:/\b(shoulder|rotator cuff)\b/,wrist:/\b(wrist|carpal tunnel)\b/,ankle:/\b(ankle|achilles)\b/,overhead:/\b(overhead|above (my |the )?head)\b/,squat:/\b(squat|squats|lunge|lunges)\b/,hinge:/\b(hinge|hinges|deadlift|deadlifts)\b/,push:/\b(push|pushing|pushup|pushups|press|pressing)\b/,pull:/\b(pull|pulling|row|rowing)\b/,core:/\b(plank|planks|crunch|crunches|situp|situps|core)\b/};
 return Object.keys(patterns).filter(key=>patterns[key].test(value));
}

export function effectiveLimitations(profile){const p=normalizeProfile(profile);return [...new Set([...p.limitations,...inferredLimitations(p.notes)])];}

const blankEffort=value=>value==null||typeof value==='string'&&!value.trim();
function setEffort(set){
 const value=set?.effort;
 if(typeof value!=='number'&&typeof value!=='string')return null;
 const effort=Number(value);
 return Number.isFinite(effort)&&effort>=1&&effort<=10?effort:null;
}

export function isCompletedWorkoutSet(set){
 return setEffort(set)!==null||set?.completed===true&&blankEffort(set.effort);
}

export function averageSetEffort(sets){
 let count=0,total=0;
 for(const set of sets){
  const effort=setEffort(set);
  if(effort===null)continue;
  count++;total+=effort;
 }
 return count?total/count:null;
}

function normalizeWorkoutEntry(entry){
 if(!entry||!Array.isArray(entry.sets))return null;
 const exercise=getExercise(entry.exerciseId),custom=entry.exerciseId==='custom',name=String(entry.name||'').trim();
 if(!exercise&&!(custom&&name))return null;
 const timed=(exercise?.measure||entry.measure)==='seconds';
 const sets=entry.sets.flatMap(set=>{
  if(!isCompletedWorkoutSet(set))return [];
  const reps=Number(set.reps),effort=setEffort(set),load=Number(set.load);
  if(!Number.isInteger(reps)||reps<1)return [];
  return [{reps:Math.min(reps,timed?3600:200),...(timed?{unit:'seconds'}:{}),...(effort!==null?{effort}:{}),
   load:Number.isFinite(load)&&load>=0?Math.min(load,10000):0,...(set.completed===true?{completed:true}:{})}];
 });
 if(!sets.length)return null;
 return {exerciseId:entry.exerciseId,...(custom?{name:name.slice(0,80),pattern:patternIds.has(entry.pattern)?entry.pattern:'core',...(timed?{measure:'seconds'}:{})}:{}),sets};
}

export function normalizeSessions(value=[],limit=200){
 if(!Array.isArray(value))return [];
 return value.filter(s=>s&&typeof s==='object'&&isDateKey(s.date)&&Array.isArray(s.entries)).map(s=>({
  id:String(s.id||''),date:s.date,recordedAt:String(s.recordedAt||''),
  entries:s.entries.map(normalizeWorkoutEntry).filter(Boolean),
 })).filter(s=>s.entries.length).sort((a,b)=>b.date.localeCompare(a.date)||b.recordedAt.localeCompare(a.recordedAt)).slice(0,limit);
}

export function eligibleExercises(profile){const p=normalizeProfile(profile),limitations=effectiveLimitations(p);return EXERCISES.filter(e=>!p.excludedExercises.includes(e.id)&&e.requires.every(x=>p.equipment.includes(x))&&!limitations.includes(e.pattern)&&!e.avoid.some(x=>limitations.includes(x)));}
export function sessionSets(session){return session.entries.flatMap(e=>e.sets.map(set=>({...set,pattern:getExercise(e.exerciseId)?.pattern||e.pattern,exerciseId:e.exerciseId})));}
export function averageEffort(sessions,after,before){return averageSetEffort(normalizeSessions(sessions).filter(s=>s.date>=after&&s.date<=before).flatMap(sessionSets))??0;}

function setsByExerciseDay(sessions,id){
 const days=new Map();
 for(const session of sessions){
  const sets=session.entries.filter(entry=>exerciseKey(entry)===id).flatMap(entry=>entry.sets);
  if(!sets.length)continue;
  days.set(session.date,[...(days.get(session.date)||[]),...sets]);
 }
 return [...days].map(([date,sets])=>({date,sets}));
}

export function exerciseHistory(sessions,id){
 return setsByExerciseDay(sessions,id).map(({date,sets})=>({
  date,
  count:sets.length,
  reps:Math.max(...sets.map(set=>set.reps)),
  load:Math.max(...sets.map(set=>set.load)),
  effort:averageSetEffort(sets),
 }));
}

// Adjustable defaults for generated workouts, based on two comparable training days.
function progressionTarget(exercise,sessions,date){
 if(exercise.measure==='seconds'||exercise.requires.includes('bands'))return null;
 const days=setsByExerciseDay(sessions.filter(session=>session.date<=date),exercise.id).slice(0,2);
 if(days.length<2||days.some(day=>daysBetween(day.date,date)>28||day.sets.length<2))return null;
 const sets=days.flatMap(day=>day.sets),load=sets[0].load;
 const bodyweight=exercise.requires.every(id=>['bodyweight','bench'].includes(id));
 if((!bodyweight&&load<=0)||!sets.every(set=>set.load===load&&typeof set.effort==='number'&&set.effort<=6))return null;
 const [min,max]=exercise.reps.match(/\d+/g).map(Number);
 const completed=Math.min(...sets.map(set=>set.reps));
 if(completed<min)return null;
 if(completed<max){
  return {reps:completed+1,load,reason:`Two comparable days felt manageable. Try ${completed+1} reps per set at the same weight.`};
 }
 if(!bodyweight&&load>=25&&load+2.5<=10000){
  return {reps:min,load:load+2.5,reason:`You reached ${max} reps on two manageable days. If available, try ${load+2.5} lb for ${min} reps.`};
 }
 return null;
}

function patternStats(sessions,date){
 const stats=Object.fromEntries([...patternIds].map(pattern=>[pattern,{load:0,recentEffort:0,recentRatings:0}]));
 for(const s of sessions){
  const age=daysBetween(s.date,date);if(age>7)continue;
  for(const set of sessionSets(s)){
   const row=stats[set.pattern];if(!row)continue;
   const effort=set.effort;
   row.load+=(0.5+(effort===undefined?0:effort/10))*Math.max(0.2,1-age/8);
   if(age<=3&&effort!==undefined){row.recentEffort+=effort;row.recentRatings++;}
  }
 }
 return stats;
}

export function recommendWorkout(profile,sessions,date){
 const p=normalizeProfile(profile),options=eligibleExercises(p);
 const actual=normalizeSessions(sessions).filter(session=>session.date<=date);
 const stats=patternStats(actual,date),eligibleById=new Map(options.map(exercise=>[exercise.id,exercise])),recentByPattern=new Map();
 for(const session of actual)for(const entry of session.entries){
  const exercise=eligibleById.get(entry.exerciseId);
  if(exercise&&!recentByPattern.has(exercise.pattern))recentByPattern.set(exercise.pattern,exercise);
 }
 const focusPatterns={full:['squat','hinge','push','pull','core'],upper:['push','pull','core'],lower:['squat','hinge','core'],core:['core']}[p.focus];
 const patterns=[...new Set(options.map(x=>x.pattern))].filter(pattern=>focusPatterns.includes(pattern));
 const rotation=dayNumber(date)%5;
 patterns.sort((a,b)=>stats[a].load-stats[b].load||((['squat','hinge','push','pull','core'].indexOf(a)-rotation+5)%5)-((['squat','hinge','push','pull','core'].indexOf(b)-rotation+5)%5));
 const count=p.minutes===20?3:p.minutes===35?4:5;
 const chosen=patterns.slice(0,count).map(pattern=>{
  const list=options.filter(x=>x.pattern===pattern);
  const exercise=list.find(item=>item.id===p.preferredExercises[pattern])||recentByPattern.get(pattern)||list.find(item=>item.requires.some(id=>id!=='bodyweight'))||list[0];
  const recent=stats[pattern],recentAverage=recent.recentRatings?recent.recentEffort/recent.recentRatings:0;
  const progression=recentAverage<8.5?progressionTarget(exercise,actual,date):null;
  if(progression){
   const sideSuffix=exercise.reps.includes('/ side')?' / side':'';
   const weightLabel=progression.load?` at ${progression.load} lb`:'';
   return {exercise,sets:2,reps:`${progression.reps}${sideSuffix}${weightLabel}`,targetEffort:'6–7',reason:progression.reason,progression};
  }
  const baseSets=p.minutes===50?3:2,sets=recentAverage>=8.5?1:recentAverage&&recentAverage<=6&&p.minutes===35?3:baseSets;
  return {exercise,sets,reps:exercise.reps,targetEffort:recentAverage>=8.5?'5–6':'6–7',reason:sets<baseSets?'Lighter volume after hard sets':sets>baseSets?'One extra set after easier effort':''};
 });
 const lastAverage=averageEffort(sessions,addDay(date,-3),date);
 return {date,exercises:chosen,light:lastAverage>=8.5,missing:focusPatterns.filter(pattern=>!patterns.includes(pattern))};
}

export function recommendShortWorkout(profile,sessions,date,full=recommendWorkout(profile,sessions,date)){
 const standard=normalizeProfile(profile);
 if(!full.exercises.length)return null;
 if(standard.minutes>20)return {minutes:20,workout:recommendWorkout({...standard,minutes:20},sessions,date)};
 const fullSets=full.exercises.reduce((sum,item)=>sum+item.sets,0);
 if(fullSets<=1)return null;
 const exercises=full.exercises.slice(0,Math.min(2,fullSets-1)).map(item=>({...item,sets:1,reason:item.progression?.reason||''}));
 return {minutes:10,workout:{...full,exercises}};
}

export function recommendSchedule(profile,sessions,startDate){
 const p=normalizeProfile(profile),actual=normalizeSessions(sessions).filter(s=>s.date<=startDate),planned=[],days=[];
 for(let offset=0;offset<7;offset++){
  const date=addDay(startDate,offset),weekday=new Date(`${date}T12:00:00`).getDay(),done=actual.filter(s=>s.date===date);
  if(done.length){days.push({date,type:'done',sessions:done});continue;}
  if(!p.availableDays.includes(weekday)){days.push({date,type:'unavailable'});continue;}
  const recent=actual.filter(s=>s.date<date&&s.date>=addDay(date,-6));
  const recentPlanned=planned.filter(d=>d<date&&d>=addDay(date,-6));
  if(new Set(recent.map(s=>s.date)).size+recentPlanned.length>=p.days){days.push({date,type:'recovery',reason:'Your recent training days meet this week’s target.'});continue;}
  const last=[...actual.map(s=>s.date),...planned].filter(d=>d<date).sort().at(-1);
  const hard=last&&actual.some(s=>s.date===last)&&averageEffort(actual,last,last)>=8.5;
  const gap=p.days===2?3:2;
  if(last&&daysBetween(last,date)<gap+(hard?1:0)){
   days.push({date,type:'recovery',reason:hard?'Extra recovery after a hard session.':'Rest between strength sessions.',...(hard?{extendedRecovery:true}:{})});continue;
  }
  const workout=recommendWorkout(p,actual,date);
  if(!workout.exercises.length){days.push({date,type:'limited',reason:'No exercises match the current movement exclusions and equipment.'});continue;}
  planned.push(date);days.push({date,type:'planned',workout});
 }
 return days;
}

// Prefills contain targets, and never carry forward completion or effort.
export function plannedSets(exerciseId,count,sessions,date,templateSets=null,{name='',measure='reps',progression=null}={}){
 const exercise=getExercise(exerciseId),timed=(exercise?.measure||measure)==='seconds';
 const id=exerciseKey({exerciseId,name,measure});
 const previous=normalizeSessions(sessions).filter(session=>session.date<=date).flatMap(session=>session.entries).find(entry=>exerciseKey(entry)===id);
 const defaultReps=Number.parseInt(exercise?.reps,10)||(timed?20:8);
 return Array.from({length:Math.min(20,Math.max(1,count))},(_,index)=>{
  const preset=templateSets?.[index],prior=previous?.sets[index]||previous?.sets.at(-1);
  const plannedLoad=preset?.load===''?undefined:preset?.load;
  return {reps:preset?.reps??progression?.reps??prior?.reps??defaultReps,load:plannedLoad??progression?.load??prior?.load??(exercise?.requires.every(id=>['bodyweight','bench'].includes(id))?0:''),effort:''};
 });
}
