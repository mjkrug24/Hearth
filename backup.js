import {dateKey} from './calendar-model.js';

// A backup is a JSON file of what this account sees in Hearth: household lists and
// recipes, personal food and workout data, and local calendar events. Sign-in tokens,
// sync queues and caches are never read, so the file holds nothing that unlocks an account.
export function buildBackup({household,personal,calendar,exportedAt=new Date()}){
 return {app:'Hearth',format:1,exportedAt:exportedAt.toISOString(),household,personal,calendar};
}

export const backupFileName=(date=new Date())=>`hearth-backup-${dateKey(date)}.json`;

export function downloadJSON(name,data){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const link=Object.assign(document.createElement('a'),{href:url,download:name});
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

const notBackup='This file is not a Hearth backup.';
export function readBackup(text){
 let data;
 try{data=JSON.parse(text);}catch{throw Error(notBackup);}
 if(data?.app!=='Hearth'||data.format!==1)throw Error(notBackup);
 return data;
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const list=value=>Array.isArray(value)?value:[];
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const hasId=entry=>entry&&typeof entry==='object'&&(typeof entry.id==='string'&&entry.id||Number.isInteger(entry.id));
// Entries in the backup whose id is not already here, each id once.
function missing(incoming,existing){
 const ids=new Set(list(existing).filter(hasId).map(entry=>entry.id));
 return list(incoming).filter(entry=>hasId(entry)&&!ids.has(entry.id)&&ids.add(entry.id));
}
const missingValues=(incoming,existing)=>{const have=new Set(list(existing));return [...new Set(list(incoming))].filter(value=>(typeof value==='string'||Number.isInteger(value))&&!have.has(value));};

// Restoring only adds what is missing: anything already here, even an older or newer copy
// of the same item, is left exactly as it is, and nothing is removed. A shared household only
// accepts item ids in UUID form, so with sharedIds other ids are skipped and counted.
export function restorePlan(backup,current,kinds,{sharedIds=false}={}){
 const household=[],counts={items:0,foodLog:0,workouts:0,events:0,other:0};let skipped=0;
 for(const kind of kinds)for(const raw of missing(backup.household?.[kind],current.household?.[kind])){
  if(typeof raw.id!=='string'||typeof raw.name!=='string'||!raw.name.trim())continue;
  if(sharedIds&&!uuid.test(raw.id)){skipped++;continue;}
  const {pending,updated_at,pb_id,...item}=raw;
  household.push({item:{...item,kind}});
 }
 counts.items=household.length;
 const from=object(backup.personal),have=object(current.personal),personal={};
 const addList=(key,count)=>{const added=missing(from[key],have[key]);if(added.length)personal[key]=[...list(have[key]),...added];if(count)counts[count]+=added.length;else counts.other+=added.length;};
 addList('macroLogs','foodLog');addList('rememberedProducts');addList('stapleRules');addList('bodyWeights');addList('peopleWeights');addList('walmartProducts');
 for(const key of ['favorites','hiddenRecipes']){const added=missingValues(from[key],have[key]);if(added.length){personal[key]=[...list(have[key]),...added];counts.other+=added.length;}}
 if(!have.macroTargets&&from.macroTargets&&typeof from.macroTargets==='object'){personal.macroTargets=from.macroTargets;counts.other++;}
 const peopleTargets=Object.entries(object(from.peopleTargets)).filter(([name])=>!Object.hasOwn(object(have.peopleTargets),name));
 if(peopleTargets.length){personal.peopleTargets={...object(have.peopleTargets),...Object.fromEntries(peopleTargets)};counts.other+=peopleTargets.length;}
 const workouts=object(have.workouts),saved=object(from.workouts);
 const sessions=missing(saved.sessions,workouts.sessions),templates=missing(saved.templates,workouts.templates);
 const profile=!Object.keys(object(workouts.profile)).length&&Object.keys(object(saved.profile)).length?saved.profile:null;
 if(sessions.length||templates.length||profile){
  personal.workouts={...workouts,...(profile?{profile}:{}),sessions:[...list(workouts.sessions),...sessions],templates:[...list(workouts.templates),...templates]};
  counts.workouts=sessions.length;counts.other+=templates.length+(profile?1:0);
 }
 const events=missing(object(backup.calendar).localEvents,object(current.calendar).localEvents).filter(event=>!event.googleEventId&&typeof event.title==='string');
 counts.events=events.length;
 return {household,personal,events,counts,skipped,empty:!household.length&&!Object.keys(personal).length&&!events.length};
}

const plural=(count,one,many)=>`${count} ${count===1?one:many}`;
export function restoreSummary({counts}){
 const parts=[counts.items&&plural(counts.items,'list item or recipe','list items and recipes'),counts.foodLog&&plural(counts.foodLog,'food log entry','food log entries'),counts.workouts&&plural(counts.workouts,'workout','workouts'),counts.events&&plural(counts.events,'calendar event','calendar events'),counts.other&&plural(counts.other,'other saved setting','other saved settings')].filter(Boolean);
 return parts.length>1?parts.slice(0,-1).join(', ')+' and '+parts.at(-1):parts[0]||'';
}
