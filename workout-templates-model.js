import {getExercise,eligibleExercises,effectiveLimitations,exerciseKey,normalizeProfile} from './workout-model.js';

export const TEMPLATE_LIMITS={workouts:100,exercises:30,sets:20};
const patterns=new Set(['squat','hinge','push','pull','core']);
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const clipped=(value,size)=>String(value??'').trim().slice(0,size);

// Templates contain a prescription, never completed sets or inferred effort.
export function normalizeTemplates(value=[],limit=TEMPLATE_LIMITS.workouts){
 if(!Array.isArray(value))return [];
 const seen=new Set();
 return value.filter(plain).flatMap(template=>{
  const id=clipped(template.id,100),name=clipped(template.name,80);
  if(!id||!name||seen.has(id)||!Array.isArray(template.entries))return [];
  seen.add(id);
  const entries=template.entries.filter(plain).slice(0,TEMPLATE_LIMITS.exercises).flatMap(entry=>{
   const exerciseId=clipped(entry.exerciseId,100),exercise=getExercise(exerciseId),custom=exerciseId==='custom';
   if(!exerciseId||custom&&!clipped(entry.name,80)||!Array.isArray(entry.sets))return [];
   const timed=exercise?.measure==='seconds'||custom&&entry.measure==='seconds';
   const sets=entry.sets.filter(plain).slice(0,TEMPLATE_LIMITS.sets).flatMap(set=>{
    const reps=Number(set.reps),load=set.load===''||set.load==null?'':Number(set.load);
    if(!Number.isInteger(reps)||reps<1||reps>(timed?3600:200)||load!==''&&(!Number.isFinite(load)||load<0||load>10000))return [];
    return [{reps,load}];
   });
   if(!sets.length)return [];
   // Keep unknown exercise IDs visible so a future library change cannot
   // silently turn an unavailable workout into a different workout.
   return [{exerciseId,...(!exercise?{name:clipped(entry.name,80)||'Unavailable exercise',pattern:patterns.has(entry.pattern)?entry.pattern:'core'}:{}),...(custom&&timed?{measure:'seconds'}:{}),sets}];
  });
  if(!entries.length)return [];
  return [{id,name,notes:clipped(template.notes,1000),entries}];
 }).slice(0,limit);
}

export function templateIssues(template,profile){
 const eligible=new Set(eligibleExercises(profile).map(exercise=>exercise.id)),limitations=effectiveLimitations(profile);
 const excluded=new Set(normalizeProfile(profile).excludedExercises);
 return (template?.entries||[]).flatMap(entry=>{
  if(excluded.has(exerciseKey(entry)))return [`${getExercise(entry.exerciseId)?.name||entry.name} is excluded in your setup. Edit this workout to replace it.`];
  if(entry.exerciseId==='custom')return limitations.includes(entry.pattern)?[`${entry.name}: ${entry.pattern} movements are excluded in your setup.`]:[];
  const exercise=getExercise(entry.exerciseId);
  return !exercise?[`${entry.name||'Exercise'} is unavailable. Edit this workout to replace it.`]:!eligible.has(exercise.id)?[`${exercise.name} does not match your equipment or movement limitations.`]:[];
 });
}
