import {dateKey,parseDay,addDays,isDateKey,escapeHTML as esc} from './calendar-model.js';
import {draftMeals} from './meal-draft.js';
import {planLeftovers,remainingLeftovers,removeLeftoverPlan,setLeftoverServings} from './leftovers.js';
import {fingerprint,itemSignature,plannedShoppingChanges} from './household-model.js';

const $=selector=>document.querySelector(selector);
const today=()=>dateKey(new Date());
const dateLabel=date=>parseDay(date).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});

export function installMealTools({home,recipes,targets,logs,favorites,scope,save,toast}){
 const draftDialog=$('#mealDraftDialog'),leftoversDialog=$('#leftoversDialog');
 const draftForm=$('#mealDraftForm'),leftoversForm=$('#leftoversForm');
 let draft,leftovers;

 function renderDraft(){
  const startDate=$('#mealDraftStart').value,servingField=$('#mealDraftServings');
  if(!draft||!isDateKey(startDate)||!servingField.validity.valid){
   $('#mealDraftRows').replaceChildren();$('#saveMealDraft').disabled=true;return;
  }
  const current=home();
  draft.rows=draftMeals({startDate,servings:servingField.valueAsNumber,maxMinutes:Number($('#mealDraftMinutes').value)||Infinity,
   recipes:recipes(),meals:current.meals,pantry:current.pantry,targets:targets(),logs:logs(),favorites:favorites(),selections:draft.selections});
  draft.fingerprint=fingerprint(current);
  $('#mealDraftError').textContent='';
  $('#mealDraftRows').innerHTML=draft.rows.map(row=>{
   const day=esc(dateLabel(row.date));
   if(!row.options.length){
    return `<div class="meal-draft-row"><strong>${day}</strong><p class="muted">${row.status==='planned'?'Already planned':'No recipes fit this cook time.'}</p></div>`;
   }
   return `<div class="meal-draft-row"><label><strong>${day}</strong><select data-draft-day="${row.date}">
    ${row.options.map(recipe=>`<option value="recipe:${esc(recipe.id)}" ${recipe===row.recipe?'selected':''}>${esc(recipe.name)}${recipe.minutes?' · '+esc(recipe.minutes)+' min':''}</option>`).join('')}
    <option value="skip" ${row.status==='skipped'?'selected':''}>Skip this day</option>
   </select></label><p class="muted">${esc(row.reasons.join(' · '))}</p></div>`;
  }).join('');
  $('#saveMealDraft').disabled=!draft.rows.some(row=>row.recipe);
 }

 function openDraft(start=today()){
  draft={account:scope(),selections:{},rows:[]};
  draftForm.reset();
  $('#mealDraftStart').value=start;
  renderDraft();
  draftDialog.showModal();
 }

 draftForm.onchange=event=>{
  if(!draft)return;
  const input=event.target;
  if(input.dataset.draftDay)draft.selections[input.dataset.draftDay]=input.value==='skip'?null:input.value.slice('recipe:'.length);
  else draft.selections={};
  renderDraft();
  if(input.dataset.draftDay)$('#mealDraftRows [data-draft-day="'+input.dataset.draftDay+'"]')?.focus({preventScroll:true});
 };
 $('#refreshMealDraft').onclick=()=>renderDraft();
 draftForm.onsubmit=async event=>{
  event.preventDefault();
  const reviewed=draft,button=$('#saveMealDraft');
  if(!reviewed||reviewed.account!==scope())return;
  const current=home();
  if(reviewed.fingerprint!==fingerprint(current)){
   $('#mealDraftError').textContent='The plan or pantry changed. Refresh suggestions to review the latest list.';
   return;
  }
  const meals=reviewed.rows.filter(row=>row.recipe).map(({date,recipe,servings})=>({
   id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:structuredClone(recipe),servings,due:date,done:false
  }));
  if(!meals.length)return;
  button.disabled=true;
  try{
   const additions=plannedShoppingChanges([...current.meals,...meals],recipes(),current.pantry,current.groceries);
   const result=await save('Planned '+meals.length+' '+(meals.length===1?'meal':'meals'),[...meals.map(item=>({item})),...additions]);
   if(!result||draft!==reviewed||scope()!==reviewed.account||!draftDialog.open)return;
   draftDialog.close();
   toast(result.pending?'Three-day plan saved. Waiting to sync.':
    additions.length?'Plan saved and shopping list updated.':'Plan saved.');
  }catch(error){if(draft===reviewed&&draftDialog.open)$('#mealDraftError').textContent=error.message;}
  finally{if(draft===reviewed)button.disabled=false;}
 };
 draftDialog.addEventListener('close',()=>{if(!draftDialog.open)draft=null;});

 function openLeftovers(meal,mode){
  const current=home();
  const source=current.meals.find(item=>item.id===meal.leftoverSourceId);
  const count=remainingLeftovers(meal);
  leftovers={mealId:meal.id,mode,account:scope(),mealSignature:itemSignature(meal),sourceSignature:itemSignature(source)};
  leftoversForm.reset();
  const titles={count:'Count leftovers',plan:'Plan leftovers',remove:'Remove leftover meal'};
  $('#leftoversTitle').textContent=titles[mode];
  $('#leftoversName').textContent=meal.name;
  $('#leftoversError').textContent='';
  $('#saveLeftovers').textContent=mode==='count'?'Save count':mode==='plan'?'Save plan':'Remove meal';
  $('#saveLeftovers').disabled=false;
  const amount=$('#leftoverAmount'),date=$('#leftoverDate'),restore=$('#restoreLeftovers');
  const shouldReturn=mode==='remove'&&remainingLeftovers(source)!==null;
  for(const [input,visible] of [[amount,mode!=='remove'],[date,mode==='plan'],[restore,shouldReturn]]){
   input.disabled=!visible;input.closest('label').classList.toggle('hidden',!visible);
  }
  amount.min=mode==='plan'?'1':'0';
  amount.max=String(mode==='plan'?count:20);
  amount.value=mode==='plan'?'1':String(count??'');
  const tomorrow=dateKey(addDays(parseDay(today()),1));
  date.min=today();
  date.value=tomorrow===meal.due?dateKey(addDays(parseDay(tomorrow),1)):tomorrow;
  $('#leftoversHelp').textContent=mode==='count'?'Enter the cooked servings currently available to plan.':
   mode==='plan'?count+' servings available. These are already cooked.':
   shouldReturn?'Return portions to the original batch if they are still available.':'Remove this meal from your plan.';
  leftoversDialog.showModal();
 }

 leftoversForm.onsubmit=async event=>{
  event.preventDefault();
  const reviewed=leftovers,button=$('#saveLeftovers');
  if(!reviewed||scope()!==reviewed.account)return;
  const current=home(),meal=current.meals.find(item=>item.id===reviewed.mealId);
  const source=current.meals.find(item=>item.id===meal?.leftoverSourceId);
  const returnPortions=!$('#restoreLeftovers').disabled&&$('#restoreLeftovers').checked;
  if(!meal||reviewed.mealSignature!==itemSignature(meal)||(returnPortions&&reviewed.sourceSignature!==itemSignature(source))){
   $('#leftoversError').textContent='The meal or leftover count changed. Close and reopen to check the latest count.';
   return;
  }
  button.disabled=true;
  try{
   const amount=$('#leftoverAmount').valueAsNumber;
   const actions={
    count:()=>['Updated leftover count',[{item:setLeftoverServings(meal,amount,recipes())}]],
    plan:()=>['Planned leftovers',planLeftovers(meal,{date:$('#leftoverDate').value,servings:amount,id:crypto.randomUUID(),recipes:recipes()})],
    remove:()=>['Removed leftover meal',removeLeftoverPlan(meal,source,{returnPortions})]
   };
   const [title,changes]=actions[reviewed.mode]();
   const result=await save(title,changes);
   if(!result||leftovers!==reviewed||scope()!==reviewed.account||!leftoversDialog.open)return;
   leftoversDialog.close();
   toast(title+(result.pending?'. Waiting to sync.':'.'));
  }catch(error){if(leftovers===reviewed&&leftoversDialog.open)$('#leftoversError').textContent=error.message;}
  finally{if(leftovers===reviewed)button.disabled=false;}
 };
 leftoversDialog.addEventListener('close',()=>{if(!leftoversDialog.open)leftovers=null;});
 return {openDraft,openLeftovers};
}
