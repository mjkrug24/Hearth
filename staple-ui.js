import {escapeHTML as esc} from './calendar-model.js';
import {ingredientKey} from './household-model.js';
import {ingredientUnits} from './nutrition.js';
import {pantryUnitOptions} from './pantry-nutrition-ui.js';
import {normalizedFood} from './planning.js';
import {settingsEqual} from './settings-merge.js';
import {normalizeStapleRule,normalizeStapleRules,stapleLimit,stapleRestocks,stapleShoppingChanges} from './staple-model.js';

const $=selector=>document.querySelector(selector);

export function installStaples({homeItems,readRules,saveRules,showPreview,toast,getScope}){
 $('#useSoon').insertAdjacentHTML('afterend',`<details id="stapleSettings">
  <summary>Pantry staples</summary>
  <p class="muted">Set the amount you want to keep on hand.</p>
  <form id="stapleForm">
   <div class="form-grid">
    <label>Staple<input id="stapleName" required maxlength="200" list="staplePantryNames" autocomplete="off"></label>
    <label>Minimum amount<input id="stapleMinimum" type="number" required min="0.01" max="100000" step="0.01"></label>
    <label>Staple unit<select id="stapleUnit">${pantryUnitOptions()}</select></label>
   </div>
   <button type="submit" class="button" id="stapleSave">Add staple</button>
   <button type="button" class="text-button hidden" id="stapleCancel">Cancel edit</button>
   <p id="stapleError" class="error" role="alert"></p>
   <datalist id="staplePantryNames"></datalist>
  </form>
  <div id="stapleList"></div>
  <button type="button" class="button hidden" id="reviewPantryStaples">Review staple restocks</button>
 </details>`);
 $('#shoppingProgress').insertAdjacentHTML('beforebegin','<button type="button" class="button hidden" id="reviewStaples">Review staple restocks</button>');
 const settings=$('#stapleSettings'),form=$('#stapleForm'),list=$('#stapleList'),error=$('#stapleError');
 const name=$('#stapleName'),minimum=$('#stapleMinimum'),unit=$('#stapleUnit'),save=$('#stapleSave'),cancel=$('#stapleCancel');
 const review=$('#reviewStaples'),pantryReview=$('#reviewPantryStaples'),options=$('#staplePantryNames');
 const rules=()=>normalizeStapleRules(readRules());
 const quantities=()=>stapleRestocks(rules(),homeItems('pantry'),homeItems('groceries'));
 let editing=null,lastList='',lastNames='';

 function resetForm(){
  editing=null;form.reset();save.textContent='Add staple';save.disabled=false;
  cancel.classList.add('hidden');error.textContent='';
 }

 function reset(){
  resetForm();settings.open=false;
 }

 function render(){
  const pantry=homeItems('pantry'),foodNames=[...new Set(pantry.map(item=>item.name))].sort((a,b)=>a.localeCompare(b)).slice(0,200);
  const names=JSON.stringify(foodNames);
  if(lastNames!==names){
   lastNames=names;options.innerHTML=foodNames.map(value=>`<option value="${esc(value)}"></option>`).join('');
  }
  const stock=quantities(),needed=stock.filter(row=>row.amount>0).length;
  for(const button of [review,pantryReview]){
   button.classList.toggle('hidden',!needed);
   button.textContent=needed?`Review staple restocks (${needed})`:'Review staple restocks';
  }
  const markup=stock.map(row=>`<div class="list-row">
   <span class="item-copy"><strong>${esc(row.name)}</strong>
    <small>${esc(`${row.owned} ${row.unit} on hand · Minimum ${row.minimum} ${row.unit}`)}${row.listed?` · ${esc(row.listed)} listed`:''}</small>
    ${row.pendingQuantity?'<small>Put away the purchased item to check its quantity.</small>':''}
   </span>
   <div class="row-actions">
    <button type="button" class="text-button" data-staple-edit="${esc(row.id)}" aria-label="Edit staple ${esc(row.name)}">Edit</button>
    <button type="button" class="text-button" data-staple-remove="${esc(row.id)}" aria-label="Remove staple ${esc(row.name)}">Remove</button>
   </div>
  </div>`).join('');
  if(lastList!==markup){lastList=markup;list.innerHTML=markup;}
 }

 function openReview(){
  const suggestions=quantities().filter(row=>row.amount>0);
  if(!suggestions.length)return;
  const orderedRules=JSON.stringify(rules());
  const rows=suggestions.map(row=>({...row,maximum:row.amount,
   note:`At home ${row.owned} · Already listed ${row.listed} · Minimum ${row.minimum}`}));
  showPreview('Restock pantry staples','Confirm the amounts to add. Set a quantity to zero to skip it.',rows,adjusted=>{
   if(JSON.stringify(rules())!==orderedRules)throw Error('Staples changed. Reopen this preview to review the latest amounts.');
   return stapleShoppingChanges(adjusted,homeItems('groceries'));
  });
 }

 name.addEventListener('change',()=>{
  if(editing)return;
  const selected=homeItems('pantry').find(item=>normalizedFood(item.name)===normalizedFood(name.value));
  if(selected&&ingredientUnits.includes(selected.unit))unit.value=selected.unit;
 });
 cancel.onclick=()=>{resetForm();name.focus();};
 review.onclick=pantryReview.onclick=openReview;

 form.onsubmit=async event=>{
  event.preventDefault();
  const account=getScope(),current=rules();
  const values={name:name.value,unit:unit.value,minimum:minimum.value};
  const entry=normalizeStapleRule({...values,id:ingredientKey(values)});
  error.textContent='';
  if(!entry){error.textContent='Enter a staple name and positive amount.';return;}
  if(editing&&!settingsEqual(current.find(item=>item.id===editing.id),editing)){
   error.textContent='This staple changed. Cancel and try again.';return;
  }
  if(current.some(item=>item.id!==editing?.id&&ingredientKey(item)===entry.id)){
   error.textContent='This staple already has a minimum. Edit the saved staple to change it.';return;
  }
  if(!editing&&current.length>=stapleLimit){error.textContent='Remove a staple before adding another.';return;}
  save.disabled=true;
  try{
   const next=editing?current.map(item=>item.id===editing.id?entry:item):[...current,entry];
   if(await saveRules(next)===false)throw Error('Could not save the staple. Try again.');
   if(getScope()!==account)return;
   resetForm();render();name.focus();
  }catch(caught){if(getScope()===account)error.textContent=caught.message;}
  finally{if(getScope()===account)save.disabled=false;}
 };

 list.addEventListener('click',async event=>{
  const button=event.target.closest('[data-staple-edit],[data-staple-remove]');
  if(!button)return;
  const account=getScope(),current=rules(),id=button.dataset.stapleEdit||button.dataset.stapleRemove;
  const entry=current.find(row=>row.id===id);
  if(!entry)return;
  if(button.dataset.stapleEdit){
   editing=entry;name.value=entry.name;minimum.value=entry.minimum;unit.value=entry.unit;
   error.textContent='';save.textContent='Save staple';cancel.classList.remove('hidden');name.focus();
   return;
  }
  button.disabled=true;
  try{
   if(await saveRules(current.filter(row=>row.id!==id))===false)throw Error('Could not remove the staple. Try again.');
   if(getScope()!==account)return;
   if(editing?.id===id)resetForm();
   render();name.focus();
  }catch(caught){if(getScope()===account)toast(caught.message);}
  finally{button.disabled=false;}
 });

 return {render,reset};
}
