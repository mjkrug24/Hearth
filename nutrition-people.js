// Whose food is it? Everyone in the household shares one account, so each food log entry can name the person
// who ate it. Entries without a name belong to the account's owner, whose id is ''.
import {escapeHTML as esc} from './calendar-model.js';
import {cleanPeople} from './task-people.js';

const same=(a,b)=>String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase();

export function nutritionPeople({myName='',people=[]}={}){
 const names=cleanPeople(people).filter(name=>!same(name,myName));
 return [{id:'',label:myName||'Me'},...names.map(name=>({id:name,label:name}))];
}
export const entriesOf=(entries,id)=>(Array.isArray(entries)?entries:[]).filter(entry=>same(entry?.person,id));
export function forPerson(entry,id){const {person,...rest}=entry;return id?{...rest,person:id}:rest;}
// Targets for everyone but the owner live in one record keyed by name.
export const targetsOf=(record,id)=>Object.entries(record&&typeof record==='object'?record:{}).find(([name])=>same(name,id))?.[1]??null;
export const withTargets=(record,id,values)=>({...Object.fromEntries(Object.entries(record||{}).filter(([name])=>!same(name,id))),[id]:values});
export const nameList=names=>names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0]||'';

// "Who ate it?" for every place food is logged. Several people can be picked, and each gets the whole portion;
// editing an entry picks one. It stays hidden while there is only one person.
export function whoAteField({people,current,before,id}){
 const field=document.createElement('fieldset');field.id=id;field.className='who-ate hidden';
 field.innerHTML='<legend>Who ate it?</legend><div class="who-ate-people"></div><p class="muted who-ate-each hidden">Each person gets this amount.</p>';
 before.before(field);
 const checked=()=>[...field.querySelectorAll('input:checked')].map(input=>input.value);
 const note=()=>field.querySelector('.who-ate-each').classList.toggle('hidden',checked().length<2);
 field.addEventListener('change',note);
 return {
  reset({chosen=[current()],single=false}={}){
   const list=people(),known=chosen.filter(value=>list.some(person=>same(person.id,value))),picked=known.length?known:[single?chosen[0]:''];
   // Someone since removed keeps their entry while it is edited.
   const shown=single&&!known.length&&chosen[0]?[...list,{id:chosen[0],label:chosen[0]}]:list;
   field.classList.toggle('hidden',shown.length<2);
   field.querySelector('.who-ate-people').innerHTML=shown.map(person=>`<label><input type="${single?'radio':'checkbox'}" name="${id}" value="${esc(person.id)}" ${picked.some(value=>same(value,person.id))?'checked':''}><span>${esc(person.label)}</span></label>`).join('');
   note();
  },
  read(){const who=checked();if(!who.length)throw Error('Choose who ate this.');return who;}
 };
}
