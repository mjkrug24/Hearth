import {escapeHTML as esc} from './calendar-model.js';
import {getExercise,eligibleExercises} from './workout-model.js';
import {normalizeTemplates,templateIssues,TEMPLATE_LIMITS} from './workout-templates-model.js';
import {exerciseDrawing} from './exercise-drawings.js';
import {settingsEqual} from './settings-merge.js';

const patterns={squat:'Knee-dominant',hinge:'Hip-dominant',push:'Push',pull:'Pull',core:'Core'};
const clone=value=>structuredClone(value);
const entryName=entry=>getExercise(entry.exerciseId)?.name||entry.name||'Unavailable exercise';
const timed=entry=>getExercise(entry.exerciseId)?.measure==='seconds'||entry.measure==='seconds';
const initialSet=exercise=>({reps:Number(exercise?.reps?.match(/^\d+/)?.[0])||10,load:''});

export function installWorkoutTemplates({workspace,getData,saveData,startWorkout,toast}){
 const panel=document.createElement('section');
 panel.id='workoutLibraryPanel';panel.className='card workout-library-card hidden';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','workoutLibraryTab');
 panel.innerHTML='<div class="card-heading"><h2>Saved routines</h2><button type="button" id="workoutTemplateAdd" class="primary">Create routine</button></div><label class="workout-routine-search hidden">Search routines<input id="workoutRoutineSearch" type="search"></label><div id="workoutTemplateList"></div>';
 (workspace.querySelector('.workout-layout')||workspace).append(panel);
 const dialog=document.createElement('dialog');dialog.id='workoutTemplateDialog';dialog.className='workout-dialog workout-template-dialog';dialog.setAttribute('aria-labelledby','workoutTemplateTitle');
 dialog.innerHTML='<form id="workoutTemplateForm"><div class="dialog-heading"><h2 id="workoutTemplateTitle">Create workout</h2><button type="button" class="icon" data-template-close aria-label="Close workout editor">&times;</button></div><label class="workout-notes-label">Workout name<input id="workoutTemplateName" maxlength="80" required autocomplete="off" placeholder="e.g. Upper body at home"></label><details class="workout-template-notes"><summary>Notes</summary><label class="workout-notes-label">Workout notes<textarea id="workoutTemplateNotes" maxlength="1000" rows="2" placeholder="Warm-up, rest periods, or reminders"></textarea></label></details><p class="muted">Set your planned reps or seconds and weight in pounds. Actual effort is entered when you log the workout.</p><div id="workoutTemplateEntries"></div><div class="workout-add-row"><select id="workoutTemplateExercise" aria-label="Exercise to add to workout"></select><button type="button" class="button" id="workoutTemplateAddExercise">Add exercise</button></div><details class="workout-custom"><summary>Add your own movement</summary><div class="workout-custom-fields"><label>Movement name<input id="workoutTemplateCustomName" maxlength="80" placeholder="e.g. Calf raise"></label><label>Movement type<select id="workoutTemplateCustomPattern">'+Object.entries(patterns).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label><label>Measure<select id="workoutTemplateCustomMeasure"><option value="reps">Reps</option><option value="seconds">Seconds</option></select></label><button type="button" class="button" id="workoutTemplateAddCustom">Add movement</button></div><p class="muted">Custom movements are your choices. Review them against your equipment and limitations; the app can only filter their selected movement type.</p></details><p id="workoutTemplateError" class="error" role="alert"></p><div class="dialog-actions"><button type="button" class="button" data-template-close>Cancel</button><button type="submit" class="primary">Save workout</button></div></form>';
 document.body.append(dialog);
 const $=selector=>dialog.querySelector(selector),list=panel.querySelector('#workoutTemplateList');
 const search=panel.querySelector('#workoutRoutineSearch');
 let editingId=null,editingOriginal=null,draft=[],returnFocus=null,revision=0;
 let listMarkup=null;
 const restoreFocus=()=>{
  if(!returnFocus)return;
  const card=returnFocus.id?panel.querySelector('[data-template-id="'+CSS.escape(returnFocus.id)+'"]'):null;
  const original=returnFocus.element,replacement=card?.querySelector('[data-template-action="'+returnFocus.action+'"]');
  const target=original?.isConnected&&original.checkVisibility()?original:replacement?.checkVisibility()?replacement:card?.querySelector('summary')||document.querySelector('#workoutLibraryTab');
  target?.focus({preventScroll:true});
 };
 dialog.addEventListener('close',()=>{draft=[];editingId=null;editingOriginal=null;revision++;restoreFocus();returnFocus=null;});
 dialog.addEventListener('click',event=>{if(event.target.closest('[data-template-close]'))dialog.close();});
 dialog.addEventListener('invalid',event=>{for(let parent=event.target.parentElement;parent&&parent!==dialog;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;},true);

 function render(){
  const data=getData(),templates=normalizeTemplates(data.templates);
  const query=search.value.trim().toLowerCase();
  search.closest('label').classList.toggle('hidden',!templates.length);
  const filtered=templates.filter(template=>[template.name,...template.entries.map(entryName)].some(value=>value.toLowerCase().includes(query)));
  const markup=filtered.length?filtered.map(template=>{
   const issues=templateIssues(template,data.profile),count=template.entries.reduce((sum,entry)=>sum+entry.sets.length,0),summary=template.entries.map(entry=>entryName(entry)).join(' \u00b7 ');
   return '<article class="workout-template-card" data-template-id="'+esc(template.id)+'"><div><h3>'+esc(template.name)+'</h3><p class="muted">'+template.entries.length+' movements \u00b7 '+count+' sets</p><p class="workout-template-summary">'+esc(summary)+'</p>'+(template.notes?'<p class="muted workout-template-note">'+esc(template.notes)+'</p>':'')+'</div>'+(issues.length?'<p class="workout-alert">'+esc(issues[0])+(issues.length>1?' '+(issues.length-1)+' more movement'+(issues.length>2?'s':'')+' need review.':'')+'</p>':'')+'<div class="workout-template-actions"><button type="button" class="primary" data-template-action="start" '+(issues.length?'disabled':'')+'>Start workout</button><details class="meal-menu"><summary aria-label="More actions for '+esc(template.name)+'">More</summary><div><button type="button" data-template-action="edit">Edit workout</button><button type="button" data-template-action="duplicate">Duplicate</button><button type="button" data-template-action="delete">Delete</button></div></details></div></article>';
  }).join(''):templates.length?'<p class="muted">No matching routines.</p>':'<p class="muted">Create a routine or save one from a workout in Progress.</p>';
  if(markup===listMarkup)return;
  const active=list.contains(document.activeElement)?document.activeElement:null;
  const cardId=active?.closest('[data-template-id]')?.dataset.templateId;
  const openCards=new Set([...list.querySelectorAll('details[open]')].map(details=>details.closest('[data-template-id]').dataset.templateId));
  list.innerHTML=markup;listMarkup=markup;
  for(const card of list.children){
   const menu=card.querySelector('.meal-menu');
   if(menu&&openCards.has(card.dataset.templateId))menu.open=true;
  }
  if(active){
   const card=[...list.children].find(row=>row.dataset.templateId===cardId);
   const action=active.dataset.templateAction;
   const target=action?card?.querySelector(`[data-template-action="${CSS.escape(action)}"]`):card?.querySelector('summary');
   (target?.checkVisibility()&&!target.disabled?target:search.checkVisibility()?search:panel.querySelector('#workoutTemplateAdd')).focus({preventScroll:true});
  }
 }
 search.oninput=render;
 function readDraft(){
  for(const node of $('#workoutTemplateEntries').querySelectorAll('[data-template-entry]')){
   const entry=draft[Number(node.dataset.templateEntry)];if(!entry)continue;
   if(entry.exerciseId==='custom'){entry.name=node.querySelector('.template-custom-name').value;entry.pattern=node.querySelector('.template-custom-pattern').value;entry.measure=node.querySelector('.template-custom-measure').value;}
   entry.sets=[...node.querySelectorAll('[data-template-set]')].map(row=>({reps:row.querySelector('.template-reps').value,load:row.querySelector('.template-load').value}));
  }
 }
 function renderEntries(){
  const available=eligibleExercises(getData().profile);
  $('#workoutTemplateEntries').innerHTML=draft.map((entry,index)=>{
   const name=entryName(entry),isTimed=timed(entry),allowed=available.some(exercise=>exercise.id===entry.exerciseId);
   return '<section class="workout-entry" data-template-entry="'+index+'"><div class="workout-entry-head"><strong>'+esc(name)+'</strong><div class="workout-template-move"><button type="button" class="icon" data-template-up="'+index+'" aria-label="Move '+esc(name)+' up" '+(index===0?'disabled':'')+'>&uarr;</button><button type="button" class="icon" data-template-down="'+index+'" aria-label="Move '+esc(name)+' down" '+(index===draft.length-1?'disabled':'')+'>&darr;</button><button type="button" class="icon" data-template-remove="'+index+'" aria-label="Remove '+esc(name)+'">&times;</button></div></div>'+(entry.exerciseId==='custom'?'<div class="workout-custom-fields"><label>Movement name<input class="template-custom-name" value="'+esc(entry.name)+'" maxlength="80" required></label><label>Movement type<select class="template-custom-pattern">'+Object.entries(patterns).map(([id,label])=>'<option value="'+id+'" '+(entry.pattern===id?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label>Measure<select class="template-custom-measure"><option value="reps" '+(!isTimed?'selected':'')+'>Reps</option><option value="seconds" '+(isTimed?'selected':'')+'>Seconds</option></select></label></div>':'<label class="workout-template-replace">Exercise<select class="template-exercise" aria-label="Exercise for movement '+(index+1)+'">'+(!allowed?'<option value="'+esc(entry.exerciseId)+'" selected>'+esc(name)+' (unavailable with current setup)</option>':'')+available.map(exercise=>'<option value="'+exercise.id+'" '+(exercise.id===entry.exerciseId?'selected':'')+'>'+esc(exercise.name)+'</option>').join('')+'</select></label>')+'<div class="workout-set-list">'+entry.sets.map((set,setIndex)=>'<div class="workout-template-set" data-template-set="'+setIndex+'"><span>Set '+(setIndex+1)+'</span><label>'+(isTimed?'Seconds':'Reps')+'<input class="template-reps" type="number" min="1" max="'+(isTimed?3600:200)+'" step="1" inputmode="numeric" required aria-label="'+(isTimed?'Seconds':'Reps')+' for '+esc(name)+' set '+(setIndex+1)+'" value="'+esc(String(set.reps))+'"></label><label>Weight (lb)<input class="template-load" type="number" min="0" max="10000" step="any" inputmode="decimal" placeholder="Optional" aria-label="Weight for '+esc(name)+' set '+(setIndex+1)+'" value="'+esc(String(set.load))+'"></label><button type="button" class="icon" data-template-remove-set="'+index+':'+setIndex+'" aria-label="Remove set '+(setIndex+1)+' from '+esc(name)+'" '+(entry.sets.length===1?'disabled':'')+'>&times;</button></div>').join('')+'</div><button type="button" class="text-button" data-template-add-set="'+index+'" '+(entry.sets.length>=TEMPLATE_LIMITS.sets?'disabled':'')+'>+ Add set</button></section>';
  }).join('')||'<p class="muted workout-empty-draft">Choose an exercise below to begin.</p>';
  for(const node of $('#workoutTemplateEntries').querySelectorAll('[data-template-entry]')){
   const exercise=getExercise(draft[Number(node.dataset.templateEntry)].exerciseId);if(!exercise)continue;
   node.querySelector('.workout-template-replace').insertAdjacentHTML('afterend','<details class="exercise-help"><summary>Movement guide</summary>'+exerciseDrawing(exercise)+'<p>'+esc(exercise.cue)+'</p></details>');
  }
 }
 function open(template=null){
  const active=document.activeElement;returnFocus={element:active,id:active?.closest('[data-template-id]')?.dataset.templateId,action:active?.dataset.templateAction};
  editingId=template?.id||null;editingOriginal=template;draft=clone(template?.entries||[]);revision++;
  $('#workoutTemplateTitle').textContent=editingId?'Edit routine':'Create routine';$('#workoutTemplateName').value=template?.name||'';$('#workoutTemplateNotes').value=template?.notes||'';$('.workout-template-notes').open=!!template?.notes;
  $('#workoutTemplateError').textContent='';$('#workoutTemplateCustomName').value='';$('#workoutTemplateCustomPattern').value='squat';$('#workoutTemplateCustomMeasure').value='reps';$('.workout-custom').open=false;
  $('#workoutTemplateExercise').innerHTML='<option value="">Choose an exercise...</option>'+eligibleExercises(getData().profile).map(exercise=>'<option value="'+exercise.id+'">'+esc(exercise.name)+'</option>').join('');
  renderEntries();dialog.showModal();$('#workoutTemplateName').focus();
 }
 function create(defaults){
  if(getData().templates.length>=TEMPLATE_LIMITS.workouts){toast('Your library can hold 100 routines. Delete one before adding another.');return;}
  open(defaults);
 }
 panel.querySelector('#workoutTemplateAdd').onclick=()=>create();
 function start(id){
  const data=getData(),template=data.templates.find(item=>item.id===id);
  if(!template)throw Error('This saved workout is no longer available.');
  const [issue]=templateIssues(template,data.profile);
  if(issue)throw Error(issue);
  startWorkout(clone(template));
 }
 panel.addEventListener('click',async event=>{
  const button=event.target.closest('[data-template-action]');if(!button)return;
  const id=button.closest('[data-template-id]').dataset.templateId,data=getData(),templates=normalizeTemplates(data.templates),template=templates.find(item=>item.id===id);if(!template)return;
  const action=button.dataset.templateAction;
  if(action==='edit'){open(template);return;}
  if(action==='start'){try{start(id);}catch(error){toast(error.message);render();}return;}
  if(action==='delete'&&!confirm('Delete "'+template.name+'" from your workouts? Completed logs will be kept.'))return;
  if(action==='duplicate'&&templates.length>=TEMPLATE_LIMITS.workouts){toast('Your library can hold 100 workouts. Delete one before adding another.');return;}
  try{
   if(action==='delete'){await saveData({...data,templates:templates.filter(item=>item.id!==id)});render();panel.querySelector('#workoutTemplateAdd').focus();toast('Workout deleted.');}
   if(action==='duplicate'){const copy={...clone(template),id:crypto.randomUUID(),name:(template.name+' copy').slice(0,80)};await saveData({...data,templates:[...templates,copy]});render();open(copy);}
  }catch(error){toast(error.message||'Could not save this workout.');}
 });
 $('#workoutTemplateAddExercise').onclick=()=>{
  const exercise=eligibleExercises(getData().profile).find(item=>item.id===$('#workoutTemplateExercise').value);if(!exercise)return;
  if(draft.length>=TEMPLATE_LIMITS.exercises){$('#workoutTemplateError').textContent='A workout can contain up to 30 movements.';return;}
  readDraft();draft.push({exerciseId:exercise.id,sets:[initialSet(exercise),initialSet(exercise)]});renderEntries();$('#workoutTemplateExercise').value='';$('#workoutTemplateEntries').lastElementChild.querySelector('.template-reps')?.focus();
 };
 $('#workoutTemplateAddCustom').onclick=()=>{
  const name=$('#workoutTemplateCustomName').value.trim();if(!name){$('#workoutTemplateError').textContent='Name your custom movement.';$('#workoutTemplateCustomName').focus();return;}
  if(draft.length>=TEMPLATE_LIMITS.exercises){$('#workoutTemplateError').textContent='A workout can contain up to 30 movements.';return;}
  readDraft();const measure=$('#workoutTemplateCustomMeasure').value;draft.push({exerciseId:'custom',name,pattern:$('#workoutTemplateCustomPattern').value,...(measure==='seconds'?{measure}:{}),sets:[{reps:measure==='seconds'?30:10,load:''}]});renderEntries();$('#workoutTemplateCustomName').value='';$('#workoutTemplateError').textContent='';$('#workoutTemplateEntries').lastElementChild.querySelector('.template-reps')?.focus();
 };
 $('#workoutTemplateEntries').addEventListener('change',event=>{
  if(event.target.matches('.template-exercise')){readDraft();const index=Number(event.target.closest('[data-template-entry]').dataset.templateEntry),exercise=eligibleExercises(getData().profile).find(item=>item.id===event.target.value);if(!exercise)return;draft[index]={exerciseId:exercise.id,sets:draft[index].sets.map(()=>initialSet(exercise))};renderEntries();$('#workoutTemplateEntries').children[index]?.querySelector('.template-exercise').focus();}
  if(event.target.matches('.template-custom-measure')){readDraft();renderEntries();}
 });
 $('#workoutTemplateEntries').addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;readDraft();
  let index;
  if(button.dataset.templateUp!==undefined){index=Number(button.dataset.templateUp);if(index>0)[draft[index-1],draft[index]]=[draft[index],draft[index-1]];index--;}
  else if(button.dataset.templateDown!==undefined){index=Number(button.dataset.templateDown);if(index<draft.length-1)[draft[index+1],draft[index]]=[draft[index],draft[index+1]];index++;}
  else if(button.dataset.templateRemove!==undefined){index=Number(button.dataset.templateRemove);draft.splice(index,1);}
  else if(button.dataset.templateAddSet!==undefined){index=Number(button.dataset.templateAddSet);const entry=draft[index];if(entry?.sets.length<TEMPLATE_LIMITS.sets)entry.sets.push({...entry.sets.at(-1)});}
  else if(button.dataset.templateRemoveSet!==undefined){const parts=button.dataset.templateRemoveSet.split(':').map(Number);index=parts[0];if(draft[index]?.sets.length>1)draft[index].sets.splice(parts[1],1);}
  else return;
  renderEntries();$('#workoutTemplateEntries').children[Math.max(0,Math.min(index,draft.length-1))]?.querySelector('button:not(:disabled),input')?.focus();
 });
 $('#workoutTemplateForm').onsubmit=async event=>{
  event.preventDefault();readDraft();const name=$('#workoutTemplateName').value.trim(),error=$('#workoutTemplateError');error.textContent='';
  if(!name){error.textContent='Give this workout a name.';$('#workoutTemplateName').focus();return;}
  if(!draft.length){error.textContent='Add at least one movement.';$('#workoutTemplateExercise').focus();return;}
  const template=normalizeTemplates([{id:editingId||crypto.randomUUID(),name,notes:$('#workoutTemplateNotes').value,entries:draft}])[0];
  if(!template||template.entries.length!==draft.length||template.entries.some((entry,index)=>entry.sets.length!==draft[index].sets.length)){error.textContent='Check each movement and set. Reps must be 1-200, seconds 1-3,600, and weight 0-10,000 lb.';return;}
  const data=getData(),templates=normalizeTemplates(data.templates),index=templates.findIndex(item=>item.id===editingId);
  if(editingId&&!settingsEqual(templates[index],editingOriginal)){
   error.textContent='This saved workout changed. Close and reopen it to review the latest version.';return;
  }
  if(index>=0)templates[index]=template;else if(templates.length<TEMPLATE_LIMITS.workouts)templates.push(template);else{error.textContent='Your library can hold 100 workouts. Delete one before adding another.';return;}
  const token=revision,submit=event.submitter;submit?.setAttribute('disabled','');
  try{await saveData({...data,templates});if(token!==revision)return;dialog.close();render();toast('Workout saved.');}catch(caught){if(token===revision)error.textContent=caught.message||'Could not save this workout.';}finally{submit?.removeAttribute('disabled');}
 };
 function reset(){revision++;returnFocus=null;if(dialog.open)dialog.close();draft=[];editingId=null;search.value='';listMarkup=null;list.replaceChildren();$('#workoutTemplateForm').reset();$('#workoutTemplateEntries').innerHTML='';$('#workoutTemplateError').textContent='';}
 return {render,reset,start,create};
}
