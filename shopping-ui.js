import {dateKey,isDateKey,escapeHTML as esc} from './calendar-model.js';
import {ingredientUnits} from './nutrition.js';
import {aisleFor,foodKey,ingredientKey,plannedGroceryAmount,plannedGrocerySources,quantity,shoppingPreview,shoppingReductions,useSoon} from './household-model.js';

const $=selector=>document.querySelector(selector);
const today=()=>dateKey(new Date());

export function installShopping({homeItems,homeChange,allRecipes,showPreview,renderRow,button,toast}){
 const unitOptions=ingredientUnits.map(unit=>'<option value="'+unit+'"'+(unit==='each'?' selected':'')+'>'+unit+'</option>').join('');

 $('#pantryForm').insertAdjacentHTML('beforeend','<label class="compact-field">Expiration (optional)<input name="expires" type="date" aria-label="Pantry expiration date"></label>');
 $('#pantryList').insertAdjacentHTML('beforebegin','<div class="pantry-filters"><label>Search pantry<input id="pantrySearch" type="search" placeholder="Find an ingredient" aria-controls="pantryList"></label><label>Sort by<select id="pantrySort" aria-controls="pantryList"><option value="expires">Soonest expiration</option><option value="name">Name</option></select></label></div><p id="pantryCount" class="muted pantry-count" role="status"></p><div id="useSoon" class="notice hidden"></div>');
 $('#pantrySearch').oninput=renderShopping;$('#pantrySort').onchange=renderShopping;
 const groceryOptions=document.createElement('div');groceryOptions.className='grocery-options';groceryOptions.innerHTML=`<div class="grocery-fields"><label class="compact-field">Quantity<input name="amount" type="number" min="0" max="100000" step="0.01" placeholder="e.g. 2" aria-label="Grocery quantity"></label><label class="compact-field">Unit<select name="unit" aria-label="Grocery unit">${unitOptions}</select></label></div>`;
 const groceryNote=document.createElement('label');groceryNote.className='compact-field grocery-note';groceryNote.append('Notes (optional)', $('#groceryForm [name=quantity]'));
 const notes=document.createElement('details');notes.className='grocery-notes';notes.innerHTML='<summary>Notes (optional)</summary>';notes.append(groceryNote);groceryOptions.append(notes);$('#groceryForm').append(groceryOptions);
 $('#pantryForm [name=unit]').innerHTML=unitOptions;
 $('#groceryList').insertAdjacentHTML('beforebegin',`<div class="shopping-tools">${button('Put purchased items in pantry','id="transferPurchased"')}${button('Review grocery changes','id="reviewGroceryChanges"','button hidden')}${button('Shop at Walmart','id="shopWalmart"')}<p id="shoppingProgress" class="muted" aria-live="polite"></p></div>`);

 function renderShopping(){const groceries=homeItems('groceries'),active=groceries.filter(i=>!i.done),done=groceries.filter(i=>i.done),aisles=[...new Set(active.map(i=>i.aisle||aisleFor(i.name)))].sort();
  const meals=homeItems('meals'),recipes=allRecipes(),reductions=shoppingReductions(meals,recipes,homeItems('pantry'),groceries);
  const review=$('#reviewGroceryChanges');review.classList.toggle('hidden',!reductions.length);
  review.textContent=`Review grocery changes (${reductions.length})`;
  const mealSources=plannedGrocerySources(meals,recipes);
  const groceryNote=item=>{
   if(!plannedGroceryAmount(item))return '';
   const sources=[...(mealSources.get(ingredientKey(item))||[])];
   return sources.length?'For '+sources.join(', '):'Added for meal plans';
  };
  $('#shoppingProgress').textContent=`${done.length} of ${groceries.length} picked up · ${active.length} remaining`;
  $('#transferPurchased').disabled=!done.length;$('#transferPurchased').classList.toggle('hidden',!done.length);$('#transferPurchased').textContent='Put away purchased items ('+done.length+')';
  $('#groceryList').innerHTML=aisles.map(a=>`<section class="list-group"><h3>${esc(a)}</h3>${active.filter(i=>(i.aisle||aisleFor(i.name))===a).map(i=>renderRow(i,'groceries',groceryNote(i))).join('')}</section>`).join('')+(done.length?`<details class="purchased"><summary>Purchased (${done.length})</summary>${done.map(i=>renderRow(i,'groceries')).join('')}</details>`:'')||'<div class="empty empty-illustrated"><img src="/images/empty-kitchen.jpg" class="empty-art" alt=""><strong>You’re all stocked up.</strong><p>Add an item or build a list from your meals.</p></div>';
  const pantry=homeItems('pantry'),query=$('#pantrySearch').value.trim().toLowerCase(),sort=$('#pantrySort').value;
  const filtered=pantry.filter(item=>String(item.name).toLowerCase().includes(query)).sort((a,b)=>(sort==='expires'?(Number(a.amount<=0)-Number(b.amount<=0))||(isDateKey(a.expires)?a.expires:'9999-12-31').localeCompare(isDateKey(b.expires)?b.expires:'9999-12-31'):0)||a.name.localeCompare(b.name));
  $('#pantryCount').textContent=pantry.length?(query?filtered.length+' of '+pantry.length:pantry.length)+' pantry items':'';
  $('#pantryList').innerHTML=filtered.map(i=>renderRow(i,'pantry')).join('')||(query?'<p class="muted">No pantry items match this search.</p>':'<div class="empty empty-illustrated"><img src="/images/empty-kitchen.jpg" class="empty-art" alt=""><p class="muted">Add what’s in your kitchen to get useful meal matches.</p></div>');
  const soon=useSoon(pantry);$('#useSoon').classList.toggle('hidden',!soon.length);$('#useSoon').innerHTML='<strong>Use soon</strong><p>'+soon.map(i=>esc(i.name)+' · '+(i.expires<today()?'date passed':esc(i.expires))).join('<br>')+'</p>'+button('Find meals to use these','id="findUseSoon"','text-button');
 }

 $('#reviewGroceryChanges').onclick=()=>{
  const rows=shoppingReductions(homeItems('meals'),allRecipes(),homeItems('pantry'),homeItems('groceries'));
  if(!rows.length)return;
  showPreview('Review grocery changes','These amounts can come off your list. Set a quantity to zero to keep it.',
   rows.map(({item,amount})=>({...item,amount,maximum:amount,note:`On your list: ${item.amount} ${item.unit}. Added for meals: ${plannedGroceryAmount(item)} ${item.unit}.`})),
   adjusted=>adjusted.filter(row=>row.amount>0).map(row=>{
    const {item}=rows.find(entry=>entry.item.id===row.id);
    const amount=quantity(item.amount-row.amount),planAmount=quantity(plannedGroceryAmount(item)-row.amount);
    return amount?{item:{...item,amount,planAmount}}:{item,remove:true};
   }));
 };

 async function previewNeeds(meals){
  const rows=shoppingPreview(meals,allRecipes(),homeItems('pantry'),homeItems('groceries'));
  if(!rows.length)return toast('Plan a meal first.');
  const details=rows.map(row=>({...row,note:`Needs ${row.required} · At home ${row.owned} · Already listed ${row.listed}`}));
  const warnings=rows.map(row=>row.warning).filter(Boolean);
  showPreview('Review your shopping list','Adjust what to add. Compatible units are counted together.',details,adjusted=>{
   const groceries=homeItems('groceries');
   return adjusted.filter(row=>row.amount>0).map(row=>{
    const existing=groceries.find(item=>!item.done&&foodKey(item)===foodKey(row));
    return {item:{...existing,id:existing?.id||crypto.randomUUID(),kind:'groceries',name:row.name,
     amount:quantity((existing?.amount||0)+row.amount),unit:row.unit,done:false,aisle:existing?.aisle||aisleFor(row.name)}};
   });
  },warnings);
 }

 function transfer(items){
  const purchased=items.filter(Boolean);
  if(!purchased.length)return toast('Check purchased items first.');
  const details=purchased.map(item=>({...item,amount:item.amount||0,note:item.quantity||'Enter the amount purchased'}));
  showPreview('Put groceries away','Confirm the quantities you brought home. Items leave the shopping list after transfer.',details,rows=>{
   const pantry=new Map(homeItems('pantry').map(item=>[item.id,{...item}]));
   const groceries=homeItems('groceries');
   const changes=[];
   const transfers=rows.filter(row=>row.amount>0);
   const sameLot=(item,row)=>foodKey(item)===foodKey(row)&&(item.expires||'')===(row.expires||'');
   for(const row of transfers){
    const existing=[...pantry.values()].find(item=>sameLot(item,row));
    const stock={...existing,id:existing?.id||crypto.randomUUID(),kind:'pantry',name:row.name,unit:row.unit,
     expires:row.expires||'',amount:quantity((existing?.amount||0)+row.amount),done:false};
    pantry.set(stock.id,stock);
    changes.push({item:groceries.find(item=>item.id===row.id),remove:true});
   }
   return [...changes,...[...pantry.values()].filter(item=>transfers.some(row=>sameLot(item,row))).map(item=>({item}))];
  });
 }

 $('#groceryForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('button');b.disabled=true;try{await homeChange('groceries',{id:crypto.randomUUID(),name:f.get('name').trim(),quantity:f.get('quantity'),amount:Number(f.get('amount'))||0,unit:f.get('unit'),done:false});e.target.reset();}catch(err){toast(err.message||'Could not add item');}finally{b.disabled=false;}};
 $('#pantryForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('button');b.disabled=true;try{await homeChange('pantry',{id:crypto.randomUUID(),name:f.get('name').trim(),amount:Number(f.get('amount'))||0,unit:f.get('unit'),expires:f.get('expires'),done:false});e.target.reset();}catch(err){toast(err.message||'Could not add item');}finally{b.disabled=false;}};
 $('#transferPurchased').onclick=()=>transfer(homeItems('groceries').filter(i=>i.done));
 document.body.insertAdjacentHTML('beforeend',`<dialog id="walmartDialog" aria-labelledby="walmartTitle"><div class="dialog-heading"><h2 id="walmartTitle">Shop at Walmart</h2><button type="button" class="icon" data-close aria-label="Close Walmart shopping">×</button></div><p class="muted">Copy your remaining groceries, or search for products below. Choose products and quantities in Walmart before adding them to your cart.</p><label for="walmartList">Your shopping list</label><textarea id="walmartList" rows="8" readonly></textarea><div class="dialog-actions"><button type="button" class="primary" id="copyWalmartList">Copy list</button><a class="button" href="https://www.walmart.com/" target="_blank" rel="noopener noreferrer">Open Walmart ↗</a></div><p id="walmartCopyStatus" role="status" aria-live="polite"></p><h3>Find individual items</h3><div id="walmartItems"></div></dialog>`);
 $('#shopWalmart').onclick=()=>{
  const items=homeItems('groceries').filter(i=>!i.done);if(!items.length)return toast('Your grocery list is clear!');
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const lines=items.map(i=>{const amount=Number(i.amount),measured=Number.isFinite(amount)&&amount>0;return clean(i.name)+(measured?' — '+amount+' '+clean(i.unit||'each'):'')+(clean(i.quantity)?' ('+clean(i.quantity)+')':'');});
  $('#walmartList').value=lines.join('\n');$('#walmartCopyStatus').textContent='';
  $('#walmartItems').innerHTML=items.map((i,n)=>`<a class="walmart-product" href="https://www.walmart.com/search?q=${encodeURIComponent(i.name)}" target="_blank" rel="noopener noreferrer"><span>${esc(lines[n])}</span><span aria-hidden="true">↗</span><span class="sr-only"> (search Walmart in a new tab)</span></a>`).join('');
  $('#walmartDialog').showModal();$('#copyWalmartList').focus();
 };
 $('#copyWalmartList').onclick=async()=>{
  const button=$('#copyWalmartList'),text=$('#walmartList').value;button.disabled=true;
  try{await navigator.clipboard.writeText(text);$('#walmartCopyStatus').textContent='Shopping list copied.';}
  catch{$('#walmartList').focus();$('#walmartList').select();$('#walmartCopyStatus').textContent='Select and copy the list above. Automatic copying is unavailable in this browser.';}
  finally{button.disabled=false;}
 };

 function resetForms(){
  $('#groceryForm').reset();
  $('#pantryForm').reset();
  $('#pantrySort').value='expires';
  $('#pantrySearch').value='';
 }

 return {render:renderShopping,resetForms,previewNeeds,transfer};
}
