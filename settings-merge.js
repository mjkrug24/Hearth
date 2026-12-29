const missing=Symbol('missing setting');
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const own=(value,key)=>value!==missing&&Object.hasOwn(value,key)?value[key]:missing;
const union=lists=>[...new Set(lists.flat())];

export function settingsEqual(first,second){
 if(first===second)return true;
 if(Array.isArray(first)&&Array.isArray(second)){
  return first.length===second.length&&first.every((value,index)=>settingsEqual(value,second[index]));
 }
 if(!plain(first)||!plain(second))return false;
 const keys=Object.keys(first);
 return keys.length===Object.keys(second).length&&keys.every(key=>Object.hasOwn(second,key)&&settingsEqual(first[key],second[key]));
}

const pointer=path=>'/'+path.map(part=>part.replaceAll('~','~0').replaceAll('/','~1')).join('/');
const objectPaths=new Set(['/workouts','/workouts/profile','/calendarColors','/workouts/profile/preferredExercises','/peopleTargets']);
const recordPaths=new Set(['/macroLogs','/bodyWeights','/peopleWeights','/workouts/sessions','/workouts/templates','/rememberedProducts','/walmartProducts','/stapleRules']);
const membershipPaths=new Set(['/favorites','/hiddenRecipes','/people','/hiddenCalendars','/workouts/profile/equipment','/workouts/profile/availableDays',
 '/workouts/profile/limitations','/workouts/profile/excludedExercises']);
const labels=new Map([
 ['/theme','Theme'],['/view','Calendar view'],['/spouse','Calendar sharing address'],['/people','People in your household'],['/calendarColors','Calendar colors'],
 ['/hiddenCalendars','Calendar visibility'],['/favorites','Favorite recipes'],['/hiddenRecipes','Deleted recipes'],['/macroTargets','Daily nutrition targets'],['/macroLogs','Food log'],['/bodyWeights','Body weight'],['/peopleTargets','Daily nutrition targets'],['/peopleWeights','Body weight'],
 ['/workouts','Workout settings'],['/workouts/profile','Workout setup'],['/workouts/sessions','Workout log'],['/workouts/templates','Saved workout'],
 ['/workouts/profile/focus','Workout focus'],['/workouts/profile/days','Training days per week'],['/workouts/profile/minutes','Workout duration'],
 ['/workouts/profile/notes','Workout limitation notes'],['/workouts/profile/availableDays','Available training days'],
 ['/workouts/profile/equipment','Workout equipment'],['/workouts/profile/limitations','Movement limitations'],
 ['/workouts/profile/excludedExercises','Excluded exercises'],['/workouts/profile/preferredExercises','Exercise preferences'],
 ['/rememberedProducts','Remembered package'],['/walmartProducts','Walmart product'],['/stapleRules','Pantry staple'],
]);

function conflictLabel(path,local,remote,base){
 const field=pointer(path);
 if(labels.has(field))return labels.get(field);
 const parent=pointer(path.slice(0,-1));
 if(recordPaths.has(parent)){
  const row=[local,remote,base].find(value=>value!==missing);
  const name=[row.name,row.date].find(value=>typeof value==='string'&&value);
  return name?`${labels.get(parent)}: ${name.slice(0,100)}`:labels.get(parent);
 }
 if(parent==='/calendarColors')return 'Color for '+path.at(-1);
 if(parent==='/workouts/profile/preferredExercises')return 'Preferred exercise for '+path.at(-1);
 return labels.get(parent)||path.at(-1);
}

function sameOrMissing(values,type){return values.every(value=>value===missing||type(value));}
const valuesArray=value=>value===missing?[]:value;
const scalarMembers=value=>Array.isArray(value)&&value.every(member=>typeof member==='string'||typeof member==='number');
const keyedRecords=value=>Array.isArray(value)&&value.every(record=>plain(record)&&typeof record.id==='string'&&record.id)&&
 new Set(value.map(record=>record.id)).size===value.length;

function resolvedValue(base,local,remote,resolve,onConflict){
 if(settingsEqual(local,base))return remote;
 if(settingsEqual(remote,base)||settingsEqual(local,remote))return local;
 onConflict();
 return resolve==='remote'?remote:local;
}

// Settings are JSON snapshots. Absent entries are deletions relative to the common base.
// A conflict needs an explicit choice only when both devices changed the same value differently.
export function mergeSettings(base,local,remote,{resolve}={}){
 const conflicts=[];
 const mergeValue=(values,path)=>{
  const [before,here,there]=values;
  const field=pointer(path);
  if(before===missing&&here===missing&&there===missing)return missing;
  if(objectPaths.has(field)&&sameOrMissing(values,plain))return mergeObject(values,path);
  if(recordPaths.has(field)&&sameOrMissing(values,keyedRecords)){
   const maps=values.map(value=>new Map(valuesArray(value).map(record=>[record.id,record])));
   const ids=union([Array.from(maps[2].keys()),Array.from(maps[1].keys()),Array.from(maps[0].keys())]);
   const merged=ids.map(id=>mergeLeaf(maps.map(map=>map.get(id)??missing),[...path,id])).filter(row=>row!==missing);
   return merged.length||keepContainer(values)?merged:missing;
  }
  if(membershipPaths.has(field)&&sameOrMissing(values,scalarMembers)){
   const sets=values.map(value=>new Set(valuesArray(value)));
   const members=union([[...sets[2]],[...sets[1]],[...sets[0]]]);
   const merged=members.filter(member=>{
    const [beforeMember,hereMember,thereMember]=sets.map(set=>set.has(member));
    return hereMember===beforeMember?thereMember:hereMember;
   });
   return merged.length||keepContainer(values)?merged:missing;
  }
  return mergeLeaf(values,path);
 };

 function keepContainer([before,here,there]){
  const existed=before!==missing,existsHere=here!==missing,existsThere=there!==missing;
  return existsHere===existed?existsThere:existsHere;
 }

 function mergeLeaf([before,here,there],path){
  return resolvedValue(before,here,there,resolve,()=>{
   conflicts.push({key:pointer(path),label:conflictLabel(path,here,there,before)});
  });
 }

 function mergeObject(values,path){
  const keys=union(values.map(value=>value===missing?[]:Object.keys(value)));
  const entries=keys.map(key=>[key,mergeValue(values.map(value=>own(value,key)),[...path,key])]).filter(([,value])=>value!==missing);
  return entries.length||keepContainer(values)?Object.fromEntries(entries):missing;
 }

 const values=[base,local,remote].map(value=>plain(value)?value:{});
 const settings=mergeObject(values,[]);
 conflicts.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 return {settings:structuredClone(settings),conflicts};
}
