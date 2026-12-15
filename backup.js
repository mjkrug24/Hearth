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
