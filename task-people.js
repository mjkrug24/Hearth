// Whose task is it? Each person gets a column, then the household. A person is a household member (tasks
// store their email in assignedTo) or just a name for someone without an account (stored in person).
const same=(a,b)=>String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase();
const nameKey='person:';

export function cleanPeople(value){
 const names=[];
 for(const part of Array.isArray(value)?value:String(value||'').split(',')){
  const name=typeof part==='string'?part.replace(/\s+/g,' ').trim().slice(0,40):'';
  if(name&&!names.some(other=>same(other,name)))names.push(name);
 }
 return names.slice(0,8);
}

// Someone added by name joins their own column once they have an account: "Emilee" matches emilee@example.com.
const matches=(name,email)=>name.length>2&&String(email).split('@')[0].toLowerCase().includes(name.toLowerCase());

export function taskColumns({members,me,myName='',people=[],tasks=[]}){
 let names=cleanPeople([...people,...tasks.filter(task=>!task.done).map(task=>task.person)]);
 const columns=[me,...members.filter(member=>member!==me)].map(email=>{
  const name=names.find(name=>email===me&&myName?same(name,myName):matches(name,email));
  names=names.filter(other=>other!==name);
  return {id:email,label:name||(email===me?myName||'Me':String(email).split('@')[0])};
 });
 return [...columns,...names.map(name=>({id:nameKey+name,label:name})),{id:'',label:'Household'}];
}
export function taskColumn(task,columns){
 return (task.person&&columns.find(column=>column.id&&same(column.label,task.person)))||(task.assignedTo&&columns.find(column=>column.id===task.assignedTo))||columns.at(-1);
}
// The fields that put a task in a column. Someone without an account can't take turns in a rotation.
export const taskOwner=id=>id.startsWith(nameKey)?{assignedTo:'',person:id.slice(nameKey.length),rotation:[]}:{assignedTo:id,person:''};
// Who finished a chore last, by name; '' when only the account is known. People without an account use someone
// else's, so a chore in such a person's column is theirs when it was finished from an account other than a member's own.
export function completedByName(email,task,columns,members=[]){
 const own=task?.person&&columns.find(column=>column.id&&same(column.label,task.person));
 if(own&&!members.some(member=>member===own.id&&member!==email))return own.label;
 const label=columns.find(column=>column.id&&column.id===email)?.label||'';
 return label==='Me'?'':label;
}
