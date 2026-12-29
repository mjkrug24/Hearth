import {dateKey,addDays,escapeHTML as esc,friendlyDay} from './calendar-model.js';
import {groceryMatches,groceryQuantityChanges,itemSignature} from './household-model.js';

const savedTypes={recipe:'Open recipe',food:'Log food again'};
const prompts={groceries:'What do you need?',tasks:'What needs doing?',event:'What’s happening?',recipe:'Find a recipe',food:'Find a food you’ve logged'};
const placeholder={
 groceries:'Milk, 2 cartons',tasks:'Take out recycling tomorrow',event:'Dinner Friday at 19:00',
 recipe:'Search recipes',food:'Search recently logged foods'
};

// Grocery amounts can come first or last: "Milk, 2 cartons", "2 cartons of milk", "6 eggs", "a gallon of milk",
// "chicken thighs 2 lb", "eggs x12". A number joined to the name ("2% milk", "7up") stays part of it.
const groceryUnits='(?:lbs?|pounds?|oz|ounces?|g|grams?|kg|ml|l|liters?|litres?|cups?|cartons?|cans?|jars?|bottles?|bags?|box(?:es)?|packs?|packages?|bunch(?:es)?|dozen|loaf|loaves|gallons?|quarts?|pints?|heads?|cloves?|slices?|containers?|tubs?|blocks?|sticks?|bars?|rolls?|fillets?|each)';
const wordAmounts={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12};
const leadingAmount=new RegExp(`^(\\d+(?:\\.\\d+)?|${Object.keys(wordAmounts).join('|')})\\s+(?:(${groceryUnits})\\s+(?:of\\s+)?)?(\\S.*)$`,'i');
const trailingAmount=new RegExp(`^(\\S.*?)\\s+(?:x\\s*)?(\\d+(?:\\.\\d+)?)\\s*(${groceryUnits})?$`,'i');
export function parseGrocery(text){
 const name=String(text||'').trim();
 let m=name.match(/^(.+?),\s*(\d+(?:\.\d+)?)\s*(.*)$/);
 if(m)return {name:m[1].trim(),amount:Number(m[2]),unit:m[3]||'each'};
 m=name.match(leadingAmount);
 // A spelled-out amount needs a unit ("two bags of spinach") unless it is just an article ("an apple").
 if(m&&(m[2]||/^\d/.test(m[1])||/^(a|an|one)$/i.test(m[1])))return {name:m[3].trim(),amount:wordAmounts[m[1].toLowerCase()]??Number(m[1]),unit:m[2]||'each'};
 m=name.match(trailingAmount);
 if(m)return {name:m[1].trim(),amount:Number(m[2]),unit:m[3]||'each'};
 return {name,amount:1,unit:'each'};
}

// What a Shopping entry looks like it really is: a time makes it an event, a day or a clear chore verb a task.
// Only offered as a suggestion; Quick Add never switches on its own.
const taskVerbs=/^(call|email|e-mail|text|pay|book|schedule|clean|fix|return|renew|cancel|mow|vacuum|mail|reply|submit|register|sign up|change|replace|repair|wash)\b/i;
export function suggestQuickType(text){
 const words=String(text||'').trim();
 if(!words)return '';
 if(/\b\d{1,2}(?::\d{2})?\s*(am|pm)\b|\bat\s+\d{1,2}(?::\d{2})?\b|\bnoon\b/i.test(words))return 'event';
 if(/\b(today|tomorrow|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.test(words)||taskVerbs.test(words))return 'tasks';
 return '';
}

export function parseQuickAdd(text,type,now=new Date()){
 let name=text.trim(),due='',time='';
 if(type==='groceries')return parseGrocery(name);
 const days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
 name=name.replace(/\b(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,word=>{const lower=word.toLowerCase();due=dateKey(addDays(now,lower==='today'?0:lower==='tomorrow'?1:(days.indexOf(lower)-now.getDay()+7)%7||7));return '';});
 // "at 7" keeps 07:00 (no guessing PM); without "at", a time needs am/pm ("3pm", "3:30 pm"), and "noon" is 12:00.
 const clock=(whole,h,m,period)=>{h=Number(h);if(h>23||Number(m||0)>59||period&&(h<1||h>12))return whole;if(period)h=h%12+(period.toLowerCase()==='pm'?12:0);time=String(h).padStart(2,'0')+':'+(m||'00');return '';};
 if(type==='event'){
  name=name.replace(/\b(?:at\s+)?noon\b/i,()=>{time='12:00';return '';});
  if(!time)name=name.replace(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i,clock);
  if(!time)name=name.replace(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i,clock);
 }
 return {name:name.replace(/\s+/g,' ').trim(),due,time};
}

export function installQuickAdd({homeChange,saveGroceries,homeItems,openEvent,toast,scanFood,getActions=()=>[],getScope=()=>null,getShoppingScope=getScope}){
 document.body.insertAdjacentHTML('beforeend',`<dialog id="quickDialog" aria-labelledby="quickTitle">
  <div class="dialog-heading"><h2 id="quickTitle">Quick Add</h2><button type="button" class="icon" data-close aria-label="Close Quick Add">&times;</button></div>
  <button type="button" class="button quick-scan" id="quickScan"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M13.5 9v6M16 9v6"/></svg>Scan food you ate</button>
  <form id="quickForm">
   <label>Add or find<select id="quickType"><option value="groceries">Shopping</option><option value="tasks">Tasks</option><option value="event">Calendar</option><option value="recipe">Recipe</option><option value="food">Recent food</option></select></label>
   <label>What do you need?<input id="quickText" maxlength="500" placeholder="Milk, 2 cartons" list="quickRecent" required></label>
   <datalist id="quickRecent"></datalist>
   <p id="quickSuggest" class="quick-suggest hidden"><button type="button" class="text-button" id="quickSwitch"></button></p>
   <button type="submit" class="primary" id="quickAddNow">Add</button>
   <button type="button" class="button" id="quickReview">Review details</button>
   <button type="button" class="text-button" id="quickPaste">Paste list</button>
   <section id="quickFields" class="hidden" aria-labelledby="quickFieldsTitle">
    <h3 id="quickFieldsTitle">Check before saving</h3><label>Name<input id="quickName" maxlength="200"></label>
    <div id="quickQuantity" class="form-grid"><label>Quantity<input id="quickAmount" type="number" min="0.01" max="100000" step="any"></label><label>Unit<input id="quickUnit" maxlength="40"></label></div>
    <label id="quickDueLabel">Date<input id="quickDue" type="date"></label><label id="quickTimeLabel">Time (24-hour)<input id="quickTime" type="time"></label>
    <p id="quickHint" class="muted"></p><button class="primary" id="quickSave">Save</button>
   </section>
   <section id="quickMatches" class="hidden" aria-labelledby="quickMatchesTitle">
    <h3 id="quickMatchesTitle">Saved results</h3><p id="quickMatchStatus" class="muted" role="status"></p><ul id="quickResultList"></ul>
   </section>
   <p id="quickAdded" class="quick-added" role="status"></p>
   <p id="quickError" class="error" role="alert"></p>
  </form>
  <form id="quickBulkForm" class="hidden">
   <label>Groceries, one per line<textarea id="quickBulkText" rows="5" maxlength="13000" placeholder="Milk, 2 cartons&#10;Eggs, 1 dozen"></textarea></label>
   <div class="dialog-actions"><button type="button" class="text-button" id="quickBulkBack">Back to Quick Add</button><button type="button" class="button" id="quickBulkReview">Review list</button></div>
   <section id="quickBulkFields" class="hidden" aria-label="Review grocery list">
    <div id="quickBulkRows"></div>
    <button type="submit" class="primary" id="quickBulkSave">Save groceries</button>
   </section>
   <p id="quickBulkError" class="error" role="alert"></p>
  </form>
 </dialog>`);
 const $=selector=>document.querySelector(selector);
 const dialog=$('#quickDialog'),form=$('#quickForm'),type=$('#quickType'),text=$('#quickText'),fields=$('#quickFields');
 const review=$('#quickReview'),save=$('#quickSave'),recent=$('#quickRecent'),error=$('#quickError');
 const matches=$('#quickMatches'),resultList=$('#quickResultList'),matchStatus=$('#quickMatchStatus');
 const paste=$('#quickPaste'),bulkForm=$('#quickBulkForm'),bulkText=$('#quickBulkText'),bulkFields=$('#quickBulkFields'),bulkRows=$('#quickBulkRows');
 const bulkError=$('#quickBulkError'),bulkSave=$('#quickBulkSave'),bulkReview=$('#quickBulkReview');
 let reviewed=false,scope=null,results=[];
 const direct=mode=>mode==='groceries'||mode==='tasks';
 let bulkScope,bulkDraft;

 function scopeIsCurrent(){
  if(dialog.open&&scope===getScope())return true;
  if(dialog.open){dialog.close();toast('Your account changed. Open Quick Add again.');}
  return false;
 }

 function clearResults(){
  results=[];
  resultList.replaceChildren();
  matchStatus.textContent='';
  matches.classList.add('hidden');
 }

 function renderResults(){
  const query=text.value.trim().toLowerCase(),saved=savedTypes[type.value];
  if(!dialog.open||scope!==getScope()||(!saved&&!query)){clearResults();return;}
  const words=query.split(/\s+/);
  results=getActions().flatMap(action=>{
   if(!savedTypes[action.type]||(saved&&action.type!==type.value))return [];
   const title=action.title.toLowerCase();
   const haystack=`${title} ${action.detail||''} ${savedTypes[action.type]}`.toLowerCase();
   if(query&&!words.every(word=>haystack.includes(word)))return [];
   return [{action,rank:title===query?0:title.startsWith(query)?1:2}];
  }).sort((a,b)=>a.rank-b.rank).slice(0,8).map(({action})=>action);
  resultList.innerHTML=results.map((action,index)=>`<li><button type="button" class="button quick-result" data-quick-result="${index}">
   <strong>${esc(action.title)}</strong><small>${esc(savedTypes[action.type])}${action.detail?' &middot; '+esc(action.detail):''}</small></button></li>`).join('');
  matchStatus.textContent=results.length?'':query?'No matching saved items.':'Nothing saved in this category yet.';
  matches.classList.toggle('hidden',!results.length&&!saved);
 }

 function resetView(){
  reviewed=false;
  fields.classList.add('hidden');
  error.textContent='';
  text.placeholder=placeholder[type.value];
  text.parentElement.firstChild.nodeValue=prompts[type.value];
  text.required=!savedTypes[type.value];
  if(type.value==='groceries')text.setAttribute('list','quickRecent');else text.removeAttribute('list');
  review.classList.toggle('hidden',!!savedTypes[type.value]);
  // Shopping and Tasks save straight from the text; Calendar always reviews its date and time.
  $('#quickAddNow').classList.toggle('hidden',!direct(type.value));
  paste.classList.toggle('hidden',type.value!=='groceries');
  const suggestion=type.value==='groceries'?suggestQuickType(text.value):'';
  $('#quickSuggest').classList.toggle('hidden',!suggestion);
  $('#quickSwitch').dataset.type=suggestion;$('#quickSwitch').textContent=suggestion==='event'?'Add to Calendar instead':suggestion?'Add as a task instead':'';
  renderResults();
 }

 function resetBulkReview(){
  bulkDraft=null;
  bulkFields.classList.add('hidden');
  bulkRows.replaceChildren();
  bulkError.textContent='';
 }

 function openBulk(value=''){
  if(!scopeIsCurrent()||type.value!=='groceries')return;
  bulkScope=getShoppingScope();
  resetBulkReview();bulkSave.disabled=false;
  form.classList.add('hidden');bulkForm.classList.remove('hidden');
  bulkText.value=value;bulkText.focus();
 }

 function bulkScopeIsCurrent(){
  if(!scopeIsCurrent()||bulkForm.classList.contains('hidden'))return false;
  if(bulkScope===getShoppingScope())return true;
  dialog.close();toast('Your household changed. Open Quick Add again.');
  return false;
 }

 function reviewDestination(row,groceries){
  const name=row.querySelector('[data-bulk-name]').value,unit=row.querySelector('[data-bulk-unit]').value;
  const target=row.querySelector('[data-bulk-target]'),previous=target.value;
  const matches=unit.trim()?groceryMatches(groceries,name,unit):[];
  const options=matches.map(item=>{
   const detail=[Number(item.amount)>0?`${item.amount} ${item.unit||'each'}`:'Quantity not set',item.quantity].filter(Boolean).join(' · ');
   const option=new Option(`Add to ${item.name} (${detail})`,item.id);
   option.dataset.signature=itemSignature(item);
   return option;
  });
  target.replaceChildren(...(options.length?[new Option('Choose how to add','')]:[]),new Option('Add as a new item','new'),...options);
  if(previous==='new'||matches.some(item=>item.id===previous))target.value=previous;
  target.closest('label').classList.toggle('hidden',!matches.length);
 }

 paste.onclick=()=>openBulk();
 text.addEventListener('paste',event=>{
  const value=event.clipboardData?.getData('text');
  if(type.value==='groceries'&&value&&value.trim().split(/\r?\n/).length>1){event.preventDefault();openBulk(value);}
 });
 $('#quickBulkBack').onclick=()=>{
  resetBulkReview();bulkForm.classList.add('hidden');form.classList.remove('hidden');text.focus();
 };
 bulkText.oninput=resetBulkReview;
 bulkReview.onclick=()=>{
  if(!bulkScopeIsCurrent())return;
  resetBulkReview();
  const lines=bulkText.value.split(/\r?\n/).map(line=>line.trim().replace(/^[-*•]\s+/, '')).filter(Boolean);
  if(!lines.length||lines.length>50){bulkError.textContent='Enter 1 to 50 groceries, one per line.';return;}
  bulkRows.innerHTML=lines.map((line,index)=>{
   const {name,amount,unit}=parseQuickAdd(line,'groceries'),n=index+1;
   return `<fieldset data-bulk-row><legend>Item ${n}</legend><label>Name<input data-bulk-name value="${esc(name)}" aria-label="Item ${n} name" maxlength="200" required></label>
    <div class="form-grid"><label>Quantity<input data-bulk-amount type="number" value="${amount}" aria-label="Item ${n} quantity" min=".01" max="100000" step=".01" required></label>
     <label>Unit<input data-bulk-unit value="${esc(unit)}" aria-label="Item ${n} unit" maxlength="40" required></label></div>
    <label>Shopping list<select data-bulk-target aria-label="How to add item ${n}" required></select></label></fieldset>`;
  }).join('');
  const groceries=homeItems('groceries');
  for(const row of bulkRows.children)reviewDestination(row,groceries);
  bulkDraft=Symbol();bulkFields.classList.remove('hidden');
  bulkRows.querySelector('input').focus();
 };
 bulkRows.oninput=event=>{
  if(event.target.matches('[data-bulk-name],[data-bulk-unit]'))reviewDestination(event.target.closest('[data-bulk-row]'),homeItems('groceries'));
 };
 bulkForm.onsubmit=async event=>{
  event.preventDefault();
  if(!bulkScopeIsCurrent()||bulkSave.disabled)return;
  if(!bulkDraft){bulkReview.click();return;}
  const groceries=homeItems('groceries'),draft=bulkDraft,shoppingScope=bulkScope;
  const rows=[],stale=[];
  for(const row of bulkRows.children){
   const select=row.querySelector('[data-bulk-target]'),target=select.value==='new'?null:select.value;
   if(target&&select.selectedOptions[0]?.dataset.signature!==itemSignature(groceries.find(item=>item.id===target)))stale.push(row);
   rows.push({name:row.querySelector('[data-bulk-name]').value,amount:row.querySelector('[data-bulk-amount]').valueAsNumber,unit:row.querySelector('[data-bulk-unit]').value,target});
  }
  if(stale.length){
   for(const row of stale){reviewDestination(row,groceries);row.querySelector('[data-bulk-target]').closest('label').classList.remove('hidden');}
   bulkError.textContent='The shopping list changed. Review the updated item choices before saving.';
   stale[0].querySelector('[data-bulk-target]').focus();
   return;
  }
  bulkError.textContent='';bulkSave.disabled=true;
  try{
   const result=await saveGroceries(groceryQuantityChanges(rows,groceries));
   if(dialog.open&&draft===bulkDraft&&shoppingScope===getShoppingScope()){
    dialog.close();toast(result?.status==='pending'?'Groceries added. Waiting to sync.':'Groceries added.');
   }
  }catch(error){if(dialog.open&&draft===bulkDraft&&shoppingScope===getShoppingScope())bulkError.textContent=error.message;}
  finally{if(draft===bulkDraft)bulkSave.disabled=false;}
 };

 $('#pbAccountBtn').insertAdjacentHTML('beforebegin','<button class="button" id="quickAddBtn" aria-label="Quick Add">+ Add</button>');
 const trigger=$('#quickAddBtn');
 trigger.onclick=()=>{
  scope=getScope();
  recent.innerHTML=[...new Set(homeItems('groceries').map(item=>item.name))].slice(-20).map(name=>`<option value="${esc(name)}"></option>`).join('');
  dialog.showModal();
  resetView();
  text.focus();
 };
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  scope=null;
  bulkScope=null;bulkForm.reset();resetBulkReview();bulkForm.classList.add('hidden');form.classList.remove('hidden');
  form.reset();
  recent.replaceChildren();
  $('#quickAdded').textContent='';
  resetView();
 });
 text.oninput=resetView;
 $('#quickScan').onclick=()=>{
  if(!scopeIsCurrent())return;
  dialog.close();trigger.focus();scanFood();
 };
 type.onchange=()=>{$('#quickAdded').textContent='';resetView();};
 $('#quickSwitch').onclick=()=>{type.value=$('#quickSwitch').dataset.type;type.onchange();text.focus();};
 resultList.onclick=event=>{
  const button=event.target.closest('[data-quick-result]');
  if(!button||!scopeIsCurrent())return;
  const action=results[Number(button.dataset.quickResult)];
  if(!action)return;
  dialog.close();
  trigger.focus();
  try{action.select();}
  catch(caught){
   if(scope!==getScope()){toast('Your account changed. Open Quick Add again.');return;}
   dialog.showModal();
   renderResults();
   error.textContent=caught.message;
   text.focus();
  }
 };

 review.onclick=()=>{
  if(!scopeIsCurrent())return;
  const mode=type.value,parsed=parseQuickAdd(text.value,mode);
  if(!parsed.name){error.textContent='Enter a name first.';return;}
  reviewed=true;
  fields.classList.remove('hidden');
  $('#quickAddNow').classList.add('hidden');
  clearResults();
  $('#quickName').value=parsed.name;
  $('#quickAmount').value=parsed.amount||1;
  $('#quickUnit').value=parsed.unit||'each';
  $('#quickDue').value=parsed.due||'';
  $('#quickTime').value=parsed.time||'';
  $('#quickQuantity').classList.toggle('hidden',mode!=='groceries');
  $('#quickDueLabel').classList.toggle('hidden',mode==='groceries');
  $('#quickTimeLabel').classList.toggle('hidden',mode!=='event');
  $('#quickHint').textContent=mode==='event'?'Check the date and 24-hour time. Next, choose the calendar and end time.':'';
  save.textContent=mode==='event'?'Continue to event':'Save';
  $('#quickName').focus();
 };

 function newItem(mode,{name,amount,unit,due}){
  const item={id:crypto.randomUUID(),name,done:false};
  if(mode==='groceries'){
   if(!(amount>0)||!unit)throw Error('Check the quantity and unit.');
   Object.assign(item,{amount,unit});
  }else Object.assign(item,{due,repeat:'none',priority:'normal'});
  return item;
 }

 // Save from the text as typed, then clear it for the next item; the dialog stays open.
 async function addNow(mode){
  const parsed=parseQuickAdd(text.value,mode),added=$('#quickAdded'),button=$('#quickAddNow');
  error.textContent='';
  if(!parsed.name){error.textContent='Enter a name first.';return;}
  button.disabled=true;
  try{
   const item=newItem(mode,parsed);
   await homeChange(mode,item);
   if(scope!==getScope()||!dialog.open)return;
   const day=item.due?friendlyDay(item.due,dateKey(new Date())).replace(/^(Today|Tomorrow|Yesterday)$/,word=>word.toLowerCase()):'';
   added.textContent=mode==='groceries'?`Added ${item.name} (${item.amount} ${item.unit}) to Shopping.`:`Added “${item.name}” to Tasks${day?`, due ${day}`:''}.`;
   text.value='';resetView();text.focus();
  }catch(caught){if(dialog.open&&scope===getScope())error.textContent=caught.message;}
  finally{button.disabled=false;}
 }

 form.onsubmit=async event=>{
  event.preventDefault();
  if(!scopeIsCurrent())return;
  const mode=type.value;
  if(savedTypes[mode]){resultList.querySelector('button')?.focus();return;}
  if(!reviewed&&direct(mode))return addNow(mode);
  if(!reviewed){review.click();return;}
  const name=$('#quickName').value.trim(),due=$('#quickDue').value;
  save.disabled=true;
  try{
   if(!name)throw Error('Enter a name.');
   if(mode==='event'){
    if(!due||!$('#quickTime').value)throw Error('Choose a date and time.');
    dialog.close();openEvent(null,due,$('#quickTime').value);$('#eventTitle').value=name;return;
   }
   await homeChange(mode,newItem(mode,{name,amount:Number($('#quickAmount').value),unit:$('#quickUnit').value.trim(),due}));
   if(scope===getScope()&&dialog.open){dialog.close();toast('Added to '+(mode==='groceries'?'shopping':'tasks'));}
  }catch(caught){if(dialog.open&&scope===getScope())error.textContent=caught.message;}
  finally{save.disabled=false;}
 };
}
