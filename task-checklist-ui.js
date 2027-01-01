import {escapeHTML as esc} from './calendar-model.js';
import {makeTaskChecklist,taskChecklist} from './task-checklist.js';

const $=selector=>document.querySelector(selector);
const labels=steps=>steps.map(step=>step.label).join('\n');

function mountEditor(host,id){
 const details=document.createElement('details');
 details.className='task-options task-checklist-editor';
 details.innerHTML=`<summary>Checklist</summary><label for="${id}">Checklist steps</label>
  <textarea id="${id}" rows="3" maxlength="1935" placeholder="One step per line" aria-describedby="${id}Hint"></textarea>
  <p class="muted" id="${id}Hint">Each new occurrence starts with unchecked steps.</p>`;
 host.append(details);
 return {details,input:details.querySelector('textarea')};
}

export function installTaskChecklists({homeItems,scope,save,person,render,toast}){
 const list=$('#taskList');
 const create=mountEditor($('#taskForm'),'taskCreateChecklist');
 const edit=mountEditor($('#taskFields'),'taskEditChecklist');
 const pending=new Set();
 let original=null,renderScope=null;
 const lockKey=(account,id)=>account+'\0'+id;

 function createFields(){
  const checklist=makeTaskChecklist(create.input.value);
  return checklist.length?{checklist}:{};
 }

 function resetCreate(){
  create.input.value='';
  create.details.open=false;
 }

 function prepareEdit(item){
  original=item.kind==='tasks'?{id:item.id,scope:scope(),steps:taskChecklist(item)}:null;
  edit.input.value=labels(original?.steps||[]);
  edit.details.open=false;
 }

 function editFields(){
  if(!original||original.scope!==scope())return {};
  const latest=homeItems('tasks').find(item=>item.id===original.id);
  if(!latest)throw Error('This chore is no longer in the task list.');
  const currentSteps=taskChecklist(latest);
  const updated=makeTaskChecklist(edit.input.value,currentSteps);
  const initialLabels=labels(original.steps);
  if(labels(updated)===initialLabels)return currentSteps.length||original.steps.length?{checklist:currentSteps}:{};
  if(labels(currentSteps)!==initialLabels)throw Error('This checklist changed. Reopen the chore before editing its steps.');
  return {checklist:updated};
 }

 function renderRow(item){
  const steps=taskChecklist(item);
  const handoff=typeof item.lastCompletedBy==='string'&&item.lastCompletedBy?`Last completed by ${person(item.lastCompletedBy,item)}`:'';
  if(!steps.length)return handoff?`<p class="chore-handoff muted">${esc(handoff)}</p>`:'';
  const done=steps.filter(step=>step.done).length,disabled=item.done||pending.has(lockKey(scope(),item.id));
  return `<details class="task-checklist" data-task-checklist="${esc(item.id)}">
   <summary>Checklist <span class="muted">${done} of ${steps.length}</span>${handoff?`<small class="muted">${esc(handoff)}</small>`:''}</summary>
   ${steps.map(step=>`<label class="check"><input type="checkbox" data-task-step="${esc(step.id)}" ${step.done?'checked':''} ${disabled?'disabled':''}>${esc(step.label)}</label>`).join('')}
  </details>`;
 }

 function beforeRender(){
  const account=scope(),sameAccount=renderScope===account;
  renderScope=account;
  const expanded=new Set(sameAccount?[...list.querySelectorAll('[data-task-checklist][open]')].map(details=>details.dataset.taskChecklist):[]);
  const active=document.activeElement,focused=sameAccount&&list.contains(active)&&active?.closest('[data-task-checklist]');
  const focusTask=focused?.dataset?.taskChecklist,focusStep=focused&&active.dataset.taskStep;
  return ()=>{
   if(scope()!==account)return;
   for(const details of list.querySelectorAll('[data-task-checklist]')){
    if(expanded.has(details.dataset.taskChecklist))details.open=true;
    if(details.dataset.taskChecklist===focusTask){
     const control=focusStep?[...details.querySelectorAll('[data-task-step]')].find(input=>input.dataset.taskStep===focusStep):details.querySelector('summary');
     (control?.disabled?details.querySelector('summary'):control)?.focus({preventScroll:true});
    }
   }
  };
 }

 list.addEventListener('change',async event=>{
  const input=event.target.closest('[data-task-step]');
  if(!input)return;
  const id=input.closest('[data-task-checklist]').dataset.taskChecklist,stepId=input.dataset.taskStep;
  const account=scope(),lock=lockKey(account,id);
  const item=homeItems('tasks').find(row=>row.id===id);
  if(!item||item.done||pending.has(lock)){render();return;}
  const checklist=taskChecklist(item);
  if(!checklist.some(step=>step.id===stepId)){render();return;}
  const restoreFocus=document.activeElement===input;
  const updated=checklist.map(step=>step.id===stepId?{...step,done:input.checked}:step);
  pending.add(lock);
  for(const checkbox of input.closest('[data-task-checklist]').querySelectorAll('input'))checkbox.disabled=true;
  try{await save({...item,checklist:updated});}
  catch(error){if(scope()===account)toast(error.message||'Could not save this step.');}
  finally{
   pending.delete(lock);
   if(scope()===account){
    const focusLeft=document.activeElement===document.body||document.activeElement?.closest('[data-task-checklist]')?.dataset.taskChecklist===id;
    render();
    if(restoreFocus&&focusLeft){
     const details=[...list.querySelectorAll('[data-task-checklist]')].find(row=>row.dataset.taskChecklist===id);
     const step=[...details?.querySelectorAll('[data-task-step]')||[]].find(control=>control.dataset.taskStep===stepId);
     if(step?.checkVisibility()&&!step.disabled)step.focus({preventScroll:true});
    }
   }
  }
 });

 return {createFields,resetCreate,prepareEdit,editFields,renderRow,beforeRender};
}
