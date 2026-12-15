import {dateKey,parseDay,addDays,isDateKey,escapeHTML as esc} from './calendar-model.js';
import {dinnerAvailability} from './calendar-availability.js';
import {draftMeals} from './meal-draft.js';
import {planLeftovers,planPrepPortions,prepServingsAvailable,remainingLeftovers,removeLeftoverPlan,reservedServings,setLeftoverServings} from './leftovers.js';
import {fingerprint,itemSignature,plannedShoppingChanges} from './household-model.js';

const $=selector=>document.querySelector(selector);
const today=()=>dateKey(new Date());
const dateLabel=date=>parseDay(date).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const slotLabel=slot=>slot.charAt(0).toUpperCase()+slot.slice(1);

export function installMealTools({home,recipes,targets,logs,favorites,scope,save,toast,planningEvents}){
 const draftDialog=$('#mealDraftDialog'),leftoversDialog=$('#leftoversDialog');
 const draftForm=$('#mealDraftForm'),leftoversForm=$('#leftoversForm');
 $('#mealDraftSlots').insertAdjacentHTML('afterend',`<label class="check"><input type="checkbox" id="mealDraftUseCalendar"> Plan dinner around my calendar</label>
  <p class="muted" id="mealDraftCalendarStatus" role="status"></p>`);
 const useCalendar=$('#mealDraftUseCalendar'),calendarStatus=$('#mealDraftCalendarStatus');
 useCalendar.disabled=typeof planningEvents!=='function';
 let draft,leftovers;

 function renderDraft(){
  const startDate=$('#mealDraftStart').value,servingField=$('#mealDraftServings');
  if(!draft||!isDateKey(startDate)||!servingField.validity.valid){
   $('#mealDraftRows').replaceChildren();$('#saveMealDraft').disabled=true;return;
  }
  const current=home();
  const slots=new FormData(draftForm).getAll('mealSlots');
  draft.rows=draftMeals({startDate,servings:servingField.valueAsNumber,maxMinutes:Number($('#mealDraftMinutes').value)||Infinity,
   recipes:recipes(),meals:current.meals,pantry:current.pantry,targets:targets(),logs:logs(),favorites:favorites(),
   selections:draft.selections,slots,asOf:today(),dinnerMinutes:draft.dinnerMinutes});
  draft.fingerprint=fingerprint(current);
  $('#mealDraftError').textContent='';
  const rowsByDate=new Map();
  for(const row of draft.rows){
   if(!rowsByDate.has(row.date))rowsByDate.set(row.date,[]);
   rowsByDate.get(row.date).push(row);
  }
  $('#mealDraftRows').innerHTML=[...rowsByDate].map(([date,rows])=>`<section class="meal-draft-day" aria-labelledby="draft-day-${date}">
   <h3 id="draft-day-${date}">${esc(dateLabel(date))}</h3>${rows.map(renderDraftRow).join('')}
  </section>`).join('')||'<p class="muted">Choose at least one meal to plan.</p>';
  $('#saveMealDraft').disabled=!!draft.calendarRequest||!draft.rows.some(row=>row.recipe);
 }

 function renderDraftRow(row){
  const label=slotLabel(row.mealSlot);
  if(row.status==='planned'){
   return `<div class="meal-draft-row"><strong>${label}</strong><p class="muted">Already planned: ${esc(row.existing.map(meal=>meal.name).join(', '))}</p></div>`;
  }
  if(!row.options.length&&!row.leftovers.length){
   const message=row.calendarMinutes==null?'No recipes fit this cook time.':'No recipes fit the time available for dinner.';
   return `<div class="meal-draft-row"><strong>${label}</strong><p class="muted">${message}</p></div>`;
  }
  const reasons=[...row.reasons];
  if(row.calendarMinutes!=null&&row.calendarMinutes<180){
   reasons.push(row.calendarMinutes?`${row.calendarMinutes} min free to cook`:'Calendar is busy during dinner');
  }
  return `<div class="meal-draft-row"><label><strong>${label}</strong><select data-draft-day="${row.date}" data-draft-key="${row.key}" aria-label="${esc(dateLabel(row.date)+' '+label)}">
   ${row.leftovers.map(({meal,available})=>`<option value="leftovers:${esc(meal.id)}" ${meal.id===row.leftoverSourceId?'selected':''}>${esc(meal.name)} (leftovers, ${available} available)</option>`).join('')}
   ${row.options.map(recipe=>`<option value="recipe:${esc(recipe.id)}" ${!row.leftoverSourceId&&recipe===row.recipe?'selected':''}>${esc(recipe.name)} · ${esc(recipe.minutes)} min</option>`).join('')}
   <option value="skip" ${row.status==='skipped'?'selected':''}>Skip ${label.toLowerCase()}</option>
  </select></label>${reasons.length?`<p class="muted">${esc(reasons.join(' · '))}</p>`:''}</div>`;
 }

 function openDraft(start=today()){
  draft={account:scope(),selections:{},rows:[]};
  draftForm.reset();
  $('#mealDraftStart').value=start;
  calendarStatus.textContent='';
  renderDraft();
  draftDialog.showModal();
 }

 async function refreshDraft(){
  const reviewed=draft;
  if(!reviewed)return;
  reviewed.calendarRequest=null;
  reviewed.dinnerMinutes=undefined;
  const startDate=$('#mealDraftStart').value;
  if(!useCalendar.checked||!isDateKey(startDate)){
   calendarStatus.textContent='';renderDraft();return;
  }
  const request=Symbol();
  reviewed.calendarRequest=request;
  const current=()=>draft===reviewed&&reviewed.account===scope()&&reviewed.calendarRequest===request&&draftDialog.open;
  const first=parseDay(startDate),days=Array.from({length:3},(_,index)=>dateKey(addDays(first,index)));
  calendarStatus.textContent='Checking calendar availability…';
  renderDraft();
  try{
   const events=await planningEvents(startDate,dateKey(addDays(first,3)));
   if(!current())return;
   reviewed.dinnerMinutes=dinnerAvailability(events,days);
   calendarStatus.textContent='Dinner suggestions fit calendar openings from 5 to 8 pm.';
  }catch{
   if(current())calendarStatus.textContent='Could not check the calendar. Suggestions use your chosen cooking time.';
  }finally{
   if(current()){reviewed.calendarRequest=null;renderDraft();}
  }
 }

 draftForm.onchange=event=>{
  if(!draft)return;
  const input=event.target;
  const key=input.dataset.draftKey;
  if(key){
   const separator=input.value.indexOf(':');
   const type=separator<0?input.value:input.value.slice(0,separator),id=input.value.slice(separator+1);
   draft.selections[key]=type==='skip'?null:type==='leftovers'?{leftoverSourceId:id}:id;
  }else if(input.id==='mealDraftStart'){
   draft.selections={};refreshDraft();return;
  }else if(input===useCalendar){refreshDraft();return;}
  renderDraft();
  if(key)$('#mealDraftRows [data-draft-key="'+key+'"]')?.focus({preventScroll:true});
 };
 $('#refreshMealDraft').onclick=()=>refreshDraft();
 draftForm.onsubmit=async event=>{
  event.preventDefault();
  const reviewed=draft,button=$('#saveMealDraft');
  if(!reviewed||reviewed.account!==scope()||reviewed.calendarRequest)return;
  const current=home();
  if(reviewed.fingerprint!==fingerprint(current)){
   $('#mealDraftError').textContent='The plan or pantry changed. Refresh suggestions to review the latest list.';
   return;
  }
  const selected=reviewed.rows.filter(row=>row.recipe);
  if(!selected.length)return;
  button.disabled=true;
  try{
   const allRecipes=recipes(),meals=new Map(current.meals.map(meal=>[meal.id,meal])),changes=new Map();
   for(const {date,mealSlot,recipe,servings,leftoverSourceId} of selected){
    const id=crypto.randomUUID();
    const updated=leftoverSourceId?planLeftovers(meals.get(leftoverSourceId),{date,servings,id,recipes:allRecipes,mealSlot}).map(change=>change.item):
     [{id,kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:structuredClone(recipe),servings,due:date,done:false,mealSlot}];
    for(const item of updated){meals.set(item.id,item);changes.set(item.id,{item});}
   }
   const additions=plannedShoppingChanges([...meals.values()],allRecipes,current.pantry,current.groceries);
   if(changes.size+additions.length>200)throw Error('Choose fewer meals so the plan can save with its shopping list.');
   const result=await save('Planned '+selected.length+' '+(selected.length===1?'meal':'meals'),[...changes.values(),...additions]);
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
  const amount=$('#leftoverAmount'),date=$('#leftoverDate'),slot=$('#leftoverMealSlot'),restore=$('#restoreLeftovers');
  const shouldReturn=mode==='remove'&&remainingLeftovers(source)!==null;
  for(const [input,visible] of [[amount,mode!=='remove'],[date,mode==='plan'],[slot,mode==='plan'],[restore,shouldReturn]]){
   input.disabled=!visible;input.closest('label').classList.toggle('hidden',!visible);
  }
  amount.min=mode==='plan'?'1':'0';
  amount.max=String(mode==='plan'?count:20);
  amount.value=mode==='plan'?'1':String(count??'');
  const tomorrow=dateKey(addDays(parseDay(today()),1));
  date.min=today();
  date.value=tomorrow===meal.due?dateKey(addDays(parseDay(tomorrow),1)):tomorrow;
  const help=$('#leftoversHelp');
  help.textContent=mode==='plan'?count+' cooked servings available.':'';
  help.classList.toggle('hidden',!help.textContent);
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
    plan:()=>['Planned leftovers',planLeftovers(meal,{date:$('#leftoverDate').value,servings:amount,id:crypto.randomUUID(),recipes:recipes(),mealSlot:$('#leftoverMealSlot').value})],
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
 // Meal prep: spread one batch across several days.
 const prepDialog=$('#prepDialog'),prepForm=$('#prepForm');
 let prep;
 const servingText=count=>count+' '+(count===1?'serving':'servings');
 function prepSelection(){
  return {days:[...prepForm.querySelectorAll('#prepDays input:checked')].map(input=>input.value),
   servings:$('#prepServings').valueAsNumber,mealSlot:$('#prepMealSlot').value};
 }
 function renderPrepDays(){
  if(!prep)return;
  const current=home(),batch=current.meals.find(item=>item.id===prep.mealId);if(!batch)return;
  const slot=$('#prepMealSlot').value,checked=new Set(prepSelection().days);
  const batchSlot=batch.mealSlot||'dinner',start=batch.done&&batch.due<today()?today():batch.due;
  $('#prepDays').innerHTML='<legend>Eat it on</legend>'+Array.from({length:8},(_,index)=>dateKey(addDays(parseDay(start),index))).map(date=>{
   const others=current.meals.filter(meal=>meal.due===date&&(meal.mealSlot||'dinner')===slot&&meal.id!==batch.id);
   const own=others.find(meal=>meal.leftoverSourceId===batch.id);
   const blocked=own||(date===batch.due&&slot===batchSlot);
   const note=own?'already prepped':date===batch.due&&slot===batchSlot?'cooking day':others.length?'also: '+others.map(meal=>meal.name).join(', '):'';
   return `<label class="check"><input type="checkbox" name="prepDay" value="${date}" ${checked.has(date)&&!blocked?'checked':''} ${blocked?'disabled':''}> ${esc(dateLabel(date))}${note?` <small class="muted">${esc(note)}</small>`:''}</label>`;
  }).join('');
  renderPrepSummary();
 }
 function renderPrepSummary(){
  if(!prep)return;
  const {days,servings}=prepSelection(),needed=days.length*(Number.isFinite(servings)?servings:0);
  const over=needed>prep.available,button=$('#savePrep');
  $('#prepSummary').textContent=days.length?`${days.length} ${days.length===1?'portion':'portions'} · ${servingText(needed)} of ${servingText(prep.available)} available`:'Choose the days you will eat this.';
  $('#prepSummary').classList.toggle('error',over);
  button.disabled=!days.length||over||!$('#prepServings').validity.valid;
  button.textContent=days.length?`Plan ${days.length} ${days.length===1?'portion':'portions'}`:'Plan portions';
 }
 function openPrep(meal){
  const current=home(),available=prepServingsAvailable(meal,current.meals);
  if(available===null)return toast(meal.done?'Count the leftovers before planning portions.':'This meal cannot be prepped.');
  prep={mealId:meal.id,account:scope(),signature:itemSignature(meal),reserved:reservedServings(meal,current.meals),available};
  prepForm.reset();
  $('#prepName').textContent=meal.name;
  const reserved=prep.reserved;
  $('#prepHelp').textContent=meal.done?`Cooked. ${servingText(available)} left to plan.`:
   `Cooking ${servingText(Number(meal.servings))} on ${dateLabel(meal.due)}${reserved?`, ${servingText(reserved)} already prepped`:''}. Shopping covers the whole batch once.`;
  $('#prepError').textContent='';
  renderPrepDays();
  prepDialog.showModal();
 }
 $('#prepMealSlot').addEventListener('change',renderPrepDays);
 prepForm.addEventListener('input',renderPrepSummary);
 prepForm.onsubmit=async event=>{
  event.preventDefault();
  const reviewed=prep,button=$('#savePrep');
  if(!reviewed||scope()!==reviewed.account)return;
  const current=home(),batch=current.meals.find(item=>item.id===reviewed.mealId);
  if(!batch||itemSignature(batch)!==reviewed.signature||reservedServings(batch,current.meals)!==reviewed.reserved){
   $('#prepError').textContent='This meal changed. Close and reopen meal prep to check the latest servings.';
   return;
  }
  const {days,servings,mealSlot}=prepSelection();
  button.disabled=true;
  try{
   const changes=planPrepPortions(batch,{days,servings,mealSlot,ids:days.map(()=>crypto.randomUUID()),meals:current.meals,recipes:recipes()});
   const title=`Prepped ${batch.name} for ${days.length} ${days.length===1?'meal':'meals'}`;
   const result=await save(title,changes);
   if(!result||prep!==reviewed||scope()!==reviewed.account||!prepDialog.open)return;
   prepDialog.close();
   toast(title+(result.pending?'. Waiting to sync.':'.'));
  }catch(error){if(prep===reviewed&&prepDialog.open)$('#prepError').textContent=error.message;}
  finally{if(prep===reviewed)renderPrepSummary();}
 };
 prepDialog.addEventListener('close',()=>{if(!prepDialog.open)prep=null;});
 return {openDraft,openLeftovers,openPrep};
}
