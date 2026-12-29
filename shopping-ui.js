import {addDays,dateKey,isDateKey,escapeHTML as esc,friendlyDay} from './calendar-model.js';
import {ingredientUnits,tidyFood} from './nutrition.js';
import {shoppingListText,listName,wholeToBuy,foodKey,groceryMatches,groceryHistory,groceryQuantityChanges,ingredientKey,itemSignature,plannedGroceryAmount,plannedGrocerySources,quantity,shoppingPreview,shoppingReductions,typicalKeepDays,useSoon} from './household-model.js';
import {aisleFor,aisleOf,groupByAisle} from './food-aisles.js';
import {itemPicture,photosByFood,shrinkPhoto} from './food-pictures.js';
import {preferredPantryUnit} from './pantry-model.js';
import {installPantryNutrition,pantryUnitOptions} from './pantry-nutrition-ui.js';
import {packagesPurchased,rememberedProduct} from './remembered-products.js';
import {installStaples} from './staple-ui.js';
import {buyAgain,buyingText,kitchenAmount,packBought,packFor,sizesFor,stockFor,validPack} from './purchase-sizes.js';
import {parseWalmartOrder,pantryNameFor,matchName,probablyNotFood} from './walmart-order.js';

const $=selector=>document.querySelector(selector);
const today=()=>dateKey(new Date());

// Phones and tablets share the list through the system share sheet; elsewhere it is copied.
const canShare=()=>typeof navigator.share==='function'&&matchMedia('(pointer: coarse)').matches;

export function installShopping({homeItems,homeChange,saveGroceries,allRecipes,showPreview,renderRow,renderRegion,button,icon,toast,readProducts,saveProducts,readRules,saveRules,getScope,onOrderSaved,clearList}){
 const unitOptions=pantryUnitOptions();
 const findProduct=code=>rememberedProduct(code,readProducts());
 function remember(records){
  const products=new Map((readProducts()||[]).map(item=>[item.id,item]));
  const additions=records.filter(Boolean);
  if(!additions.length)return;
  for(const entry of additions){products.delete(entry.id);products.set(entry.id,entry);}
  try{saveProducts([...products.values()].slice(-150));}
  catch{toast('Pantry saved. Could not remember the package.');}
 }

 $('#pantryForm').insertAdjacentHTML('beforeend','<label class="compact-field">Expiration (optional)<input name="expires" type="date" aria-label="Pantry expiration date"></label>');
 $('#pantryList').insertAdjacentHTML('beforebegin','<div class="pantry-filters"><label>Search pantry<input id="pantrySearch" type="search" aria-controls="pantryList"></label><label>Sort by<select id="pantrySort" aria-controls="pantryList"><option value="expires">Soonest expiration</option><option value="name">Name</option></select></label></div><p id="pantryCount" class="muted pantry-count" role="status"></p><div id="useSoon" class="notice hidden"></div>');
 $('#pantrySearch').oninput=renderShopping;$('#pantrySort').onchange=renderShopping;
 const groceryOptions=document.createElement('div');groceryOptions.className='grocery-options';groceryOptions.innerHTML=`<div class="grocery-fields"><label class="compact-field">Quantity<input name="amount" type="number" min="0" max="100000" step="0.01" placeholder="e.g. 2" aria-label="Grocery quantity"></label><label class="compact-field">Unit<select name="unit" aria-label="Grocery unit">${unitOptions}</select></label></div>`;
 const groceryNote=document.createElement('div');groceryNote.className='grocery-note';groceryNote.append($('#groceryForm [name=quantity]'));
 const notes=document.createElement('details');notes.className='grocery-notes';notes.innerHTML='<summary>Notes</summary>';notes.append(groceryNote);groceryOptions.append(notes);$('#groceryForm').append(groceryOptions);
 const groceryForm=$('#groceryForm'),groceryName=groceryForm.elements.name,groceryAmount=groceryForm.elements.amount,
  groceryUnit=groceryForm.elements.unit,groceryNotes=groceryForm.elements.quantity,addGrocery=groceryForm.querySelector('button.primary');
 groceryForm.insertAdjacentHTML('afterend','<div id="grocerySuggestions" class="hidden" aria-label="Grocery matches"></div>');
 const grocerySuggestions=$('#grocerySuggestions');
 let pickedGrocery=null,temporaryUnit=null;

 function renderGrocerySuggestions(){
  const matches=groceryMatches(homeItems('groceries'),groceryName.value).slice(0,5);
  let markup='';
  if(pickedGrocery){
   const current=Number(pickedGrocery.amount)>0?`${pickedGrocery.amount} ${pickedGrocery.unit||'each'} on the list`:'Quantity not set';
   markup=`<span class="muted">${esc(current)}</span> ${button('Add separately','data-grocery-separate','text-button')}`;
  }else{
   if(matches.length)markup='<p class="muted">Already on your list</p><ul class="quick-result-list">'+matches.map(item=>{
    const detail=[Number(item.amount)>0?`${item.amount} ${item.unit||'each'}`:'Quantity not set',item.quantity].filter(Boolean).join(' · ');
    return `<li><button type="button" class="button quick-result" data-grocery-match="${esc(item.id)}"><strong>${esc(item.name)}</strong><small>${esc(detail)}</small></button></li>`;
   }).join('')+'</ul>';
   const again=groceryHistory(homeItems('pantry'),homeItems('groceries'),groceryName.value);
   if(again.length)markup+='<p class="muted">Bought before</p><ul class="quick-result-list">'+again.map(item=>`<li><button type="button" class="button quick-result" data-grocery-again="${esc(item.name)}" data-unit="${esc(item.unit)}"><strong>${esc(item.name)}</strong><small>${esc(item.unit)}</small></button></li>`).join('')+'</ul>';
  }
  grocerySuggestions.classList.toggle('hidden',!markup);
  renderRegion(grocerySuggestions,markup,groceryName);
 }

 function chooseUnit(unit){
  temporaryUnit?.remove();temporaryUnit=null;
  if(![...groceryUnit.options].some(option=>option.value===unit)){temporaryUnit=new Option(unit,unit);groceryUnit.add(temporaryUnit);}
  groceryUnit.value=unit;
 }
 function clearGroceryMatch(){
  pickedGrocery=null;
  groceryUnit.disabled=groceryNotes.disabled=false;
  groceryAmount.min='0';groceryAmount.required=false;
  addGrocery.textContent='Add';
 }

 groceryName.addEventListener('input',()=>{clearGroceryMatch();renderGrocerySuggestions();});
 grocerySuggestions.onclick=event=>{
  if(event.target.closest('[data-grocery-separate]')){
   clearGroceryMatch();renderGrocerySuggestions();groceryName.focus();return;
  }
  const again=event.target.closest('[data-grocery-again]');
  if(again){
   // Fill the name and its usual unit; the amount is up to you.
   groceryName.value=again.dataset.groceryAgain;chooseUnit(again.dataset.unit||'each');
   if(!(Number(groceryAmount.value)>0))groceryAmount.value='1';
   grocerySuggestions.classList.add('hidden');groceryAmount.focus();groceryAmount.select();return;
  }
  const id=event.target.closest('[data-grocery-match]')?.dataset.groceryMatch;
  const item=homeItems('groceries').find(item=>item.id===id&&!item.done);
  if(!item)return;
  pickedGrocery={...item};
  groceryName.value=item.name;
  chooseUnit(item.unit||'each');groceryUnit.disabled=groceryNotes.disabled=true;
  if(!(Number(groceryAmount.value)>0))groceryAmount.value='1';
  groceryAmount.min='.01';groceryAmount.required=true;
  addGrocery.textContent='Add quantity';
  renderGrocerySuggestions();groceryAmount.focus();
 };
 $('#pantryForm [name=unit]').innerHTML=unitOptions;
 const pantryForm=$('#pantryForm'),pantryName=pantryForm.elements.name,pantryUnit=pantryForm.elements.unit,pantryAmount=pantryForm.elements.amount;
 let pantryUnitChosen=false;
 const pantryEditor=installPantryNutrition(pantryForm,{stockUnit:pantryUnit,findProduct,onProduct(result){
  if(result.name&&!pantryName.value.trim())pantryName.value=result.name;
  const unit=result.unit||result.packageQuantity?.unit;
  if(!pantryUnitChosen&&!pantryAmount.value&&ingredientUnits.includes(unit)){
   pantryUnit.value=unit;
   if(result.packageQuantity?.unit===unit)pantryAmount.value=result.packageQuantity.amount;
   pantryEditor.updateUnit();
  }else if(!pantryAmount.value)suggestPantryUnit();
 }});
 function suggestPantryUnit(){
  if(pantryUnitChosen)return;
  pantryUnit.value=preferredPantryUnit(pantryName.value);
  pantryEditor.updateUnit();
 }
 const describePantryFood=()=>pantryEditor.describe({name:pantryName.value,unit:pantryUnit.value});
 pantryName.addEventListener('input',()=>{suggestPantryUnit();describePantryFood();});
 pantryUnit.addEventListener('change',()=>{pantryUnitChosen=true;pantryEditor.updateUnit();describePantryFood();});
 const editDialog=$('#itemDialog'),editUnit=$('#itemUnit');
 const itemEditor=installPantryNutrition($('#inventoryFields'),{stockUnit:editUnit,findProduct,isCurrent:()=>editDialog.open});
 itemEditor.root.classList.add('hidden');
 editUnit.addEventListener('change',itemEditor.updateUnit);
 const describeEdit=()=>itemEditor.describe({name:$('#itemName').value,unit:editUnit.value});
 $('#itemName').addEventListener('input',describeEdit);editUnit.addEventListener('change',describeEdit);
 editDialog.addEventListener('close',()=>{if(!editDialog.open)itemEditor.cancel();});
 const groceryList=$('#groceryList');
 groceryList.insertAdjacentHTML('beforebegin',`<div class="shopping-tools">${button('Put away purchased items','id="transferPurchased"')}${button('Review grocery changes','id="reviewGroceryChanges"','button hidden')}${button('Shop at Walmart','id="shopWalmart"')}<p id="shoppingProgress" class="muted" aria-live="polite"></p></div>`);
 // Sharing and printing the list sit in a menu beside Clear checked.
 $('#clearGroceries').insertAdjacentHTML('afterend',`<details class="meal-menu list-menu" id="groceryMenu"><summary aria-label="More shopping list actions">${icon('menu')}</summary><div>${button(canShare()?'Share list':'Copy list','id="copyGroceries"','text-button')}${button('Print','id="printGroceries" aria-label="Print the shopping list"','text-button')}</div></details>`);
 groceryList.innerHTML='<div id="activeGroceries"></div><details class="purchased hidden"><summary>Purchased</summary><div id="purchasedGroceries"></div></details><div id="groceryEmpty" class="empty empty-illustrated hidden"><img src="/images/empty-kitchen.jpg" class="empty-art" alt=""><p>No groceries on the list.</p></div>';
 const purchased=groceryList.querySelector('.purchased'),purchasedSummary=purchased.querySelector('summary');
 // Each list ends with a button that empties it; it is out of the way of the everyday ones and asks first.
 for(const [list,id,label,kind] of [[groceryList,'clearShoppingList','Clear shopping list','groceries'],[$('#pantryList'),'clearPantry','Clear pantry','pantry']]){
  list.insertAdjacentHTML('afterend',`<div class="clear-list hidden">${button(label,`id="${id}"`,'text-button')}</div>`);
  $('#'+id).onclick=()=>clearList(kind);
 }
 let renderedScope;
 const staples=installStaples({homeItems,readRules,saveRules,showPreview,toast,getScope});

 // A checked grocery stays in place, crossed out, for a few seconds before moving to Purchased, so
 // the rows under your finger don't shift and a mis-tap can be unticked where it is. This listener
 // runs before the document-level one that saves the change and re-renders.
 const settling=new Map(),settleMs=4000;
 $('#activeGroceries').tabIndex=-1;
 $('#activeGroceries').addEventListener('change',event=>{
  const box=event.target.closest?.('input[data-check][data-kind=groceries]');if(!box)return;
  const id=box.dataset.check;clearTimeout(settling.get(id));settling.delete(id);
  if(box.checked)settling.set(id,setTimeout(()=>{settling.delete(id);renderShopping();},settleMs));
 });
 const byCategory=(items,row)=>groupByAisle(items).map(([aisle,own])=>`<section class="list-group"><h3>${esc(aisle)}</h3>${own.map(row).join('')}</section>`).join('');
 function renderShopping(){const groceries=homeItems('groceries'),active=groceries.filter(i=>!i.done),done=groceries.filter(i=>i.done),shown=groceries.filter(i=>!i.done||settling.has(i.id)),settled=done.filter(i=>!settling.has(i.id));
  renderGrocerySuggestions();
  const meals=homeItems('meals'),recipes=allRecipes(),reductions=shoppingReductions(meals,recipes,homeItems('pantry'),groceries);
  const review=$('#reviewGroceryChanges');review.classList.toggle('hidden',!reductions.length);
  review.textContent=`Review grocery changes (${reductions.length})`;
  const mealSources=plannedGrocerySources(meals,recipes);
  const groceryNote=item=>{
   if(!plannedGroceryAmount(item))return '';
   const sources=[...(mealSources.get(ingredientKey(item))||[])];
   return sources.length?'For '+sources.join(', '):'Added for meal plans';
  };
  $('#groceryMenu').classList.toggle('hidden',!active.length);
  // An empty list has nothing to put away, shop for or count; grocery changes to review still show.
  $('#shopWalmart').classList.toggle('hidden',!groceries.length);
  $('.shopping-tools').classList.toggle('hidden',!groceries.length&&$('#reviewGroceryChanges').classList.contains('hidden'));
  const progress=$('#shoppingProgress'),status=groceries.length?`${active.length} ${active.length===1?'item':'items'} to pick up`:'';
  if(progress.textContent!==status)progress.textContent=status;
  // Shown whenever the list has items, so checking the first one doesn't push the list down.
  $('#transferPurchased').disabled=!done.length;$('#transferPurchased').classList.toggle('hidden',!groceries.length);$('#transferPurchased').textContent='Put away purchased items'+(done.length?' ('+done.length+')':'');
  const scope=getScope();
  if(renderedScope!==scope){purchased.open=false;renderedScope=scope;}
  const focusPurchased=purchased.contains(document.activeElement);
  purchased.classList.toggle('hidden',!settled.length);
  const summary=`Purchased (${settled.length})`;
  if(purchasedSummary.textContent!==summary)purchasedSummary.textContent=summary;
  $('#groceryEmpty').classList.toggle('hidden',groceries.length>0);
  renderRegion($('#activeGroceries'),byCategory(shown,i=>renderRow(i,'groceries',groceryNote(i))),$('#activeGroceries'));
  renderRegion($('#purchasedGroceries'),settled.map(i=>renderRow(i,'groceries')).join(''),settled.length?purchasedSummary:groceryName);
  if(focusPurchased&&!settled.length&&groceryName.checkVisibility())groceryName.focus({preventScroll:true});
  $('#clearShoppingList').parentElement.classList.toggle('hidden',!groceries.length);
  const pantry=homeItems('pantry'),query=$('#pantrySearch').value.trim().toLowerCase(),sort=$('#pantrySort').value;
  $('#clearPantry').parentElement.classList.toggle('hidden',!pantry.length);
  $('.pantry-filters').classList.toggle('hidden',!pantry.length&&!query);
  const filtered=pantry.filter(item=>String(item.name).toLowerCase().includes(query)).sort((a,b)=>(sort==='expires'?(Number(a.amount<=0)-Number(b.amount<=0))||(isDateKey(a.expires)?a.expires:'9999-12-31').localeCompare(isDateKey(b.expires)?b.expires:'9999-12-31'):0)||a.name.localeCompare(b.name));
  const count=pantry.length?(query?filtered.length+' of '+pantry.length:pantry.length)+(pantry.length===1&&!query?' pantry item':' pantry items'):'';
  if($('#pantryCount').textContent!==count)$('#pantryCount').textContent=count;
  renderRegion($('#pantryList'),byCategory(filtered,i=>renderRow(i,'pantry'))||(query?'<p class="muted">No pantry items match.</p>':'<div class="empty empty-illustrated"><img src="/images/empty-kitchen.jpg" class="empty-art" alt=""><p>Pantry is empty.</p></div>'),$('#pantrySearch'));
  const soon=useSoon(pantry);$('#useSoon').classList.toggle('hidden',!soon.length);
  renderRegion($('#useSoon'),soon.length?'<strong>Use soon</strong><p>'+soon.map(i=>esc(i.name)+' · '+(i.expires<today()?'date passed':esc(friendlyDay(i.expires,today())))).join('<br>')+'</p>'+button('Find meals to use these','id="findUseSoon"','text-button'):'',$('#pantrySearch'));
  staples.render();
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

 const buying=item=>buyingText(item,packFor(item,homeItems('pantry'))).buy;
 const measure=(amount,item)=>kitchenAmount(amount,item.unit,{us:true});

 async function previewNeeds(meals){
  const rows=shoppingPreview(meals,allRecipes(),homeItems('pantry'),homeItems('groceries'));
  if(!rows.length)return toast('Plan a meal first.');
  // Ingredients already covered by the pantry or the list fold away; they stay editable for extras.
  const details=rows.map(row=>({...row,note:[`Needs ${measure(row.required,row)}`,row.owned>0?`${measure(row.owned,row)} at home`:'',row.listed>0?`${measure(row.listed,row)} already listed`:'',row.amount>0&&buyingText({...row,planAmount:row.amount},packFor(row,homeItems('pantry'))).need?`Buy ${buying({...row,planAmount:row.amount})}`:''].filter(Boolean).join(' · '),group:row.amount>0?'':'Already on your list or at home'}));
  const warnings=rows.map(row=>row.warning).filter(Boolean),toBuy=details.filter(row=>!row.group).length;
  showPreview('Review your shopping list',toBuy?'Adjust what to add. Compatible units are counted together.':'Everything these meals need is already on your shopping list or at home. Open the list below to add extra.',details,adjusted=>{
   const groceries=homeItems('groceries');
   return adjusted.filter(row=>row.amount>0).map(row=>{
    const existing=groceries.find(item=>!item.done&&foodKey(item)===foodKey(row));
    return {item:{...existing,id:existing?.id||crypto.randomUUID(),kind:'groceries',name:row.name,
     amount:quantity((existing?.amount||0)+row.amount),unit:row.unit,done:false,aisle:existing?.aisle||aisleFor(row.name,row.unit)}};
   });
  },warnings,null,toBuy?'Add to shopping list':'Done');
 }

 // Puts purchased groceries away. An imported order passes its own products instead (order is true):
 // those matched to a grocery come off the list, and each knows how many packages were bought.
 function transfer(items,order=false){
  // A grocery goes away as the package that was bought, in an amount to cook from: a half gallon is 8 cups.
  const purchased=items.filter(Boolean).map(item=>{
   if(order)return item;
   const {text,packages,...stock}=stockFor(item,homeItems('pantry')),need=buyingText(item,packFor(item,homeItems('pantry'))).need;
   return {...item,...stock,...(packages?{packages}:{}),packaged:!!text,needed:[text&&text!==kitchenAmount(stock.amount,stock.unit)?text:'',need?`Recipes need ${need}`:''].filter(Boolean).join(' · ')};
  });
  if(!purchased.length)return toast('Check purchased items first.');
  // Something bought whole for part of a recipe (0.5 onion) goes into the pantry as the whole item.
  const bought=item=>({...item,amount:wholeToBuy(item.amount,item.unit)??(Number(item.amount)||0)});
  const packagesOf=item=>item.packages??packagesPurchased(bought(item));
  const details=purchased.map(item=>{
   const unit=order?item.unit||'each':preferredPantryUnit(item.name,item.unit||'each'),slices=unit==='slice'&&item.unit!=='slice',unitNote=slices?'Enter the total slices or choose the purchased unit.':'';
   const note=unitNote||[item.needed,item.quantity].filter(Boolean).join(' · ');
   // Fresh food starts with a typical keep-by date; the dialog marks it as an estimate until it's changed.
   const keep=typicalKeepDays(item.name,item.unit);
   return {...item,unit,expires:'',suggestedExpires:keep?dateKey(addDays(new Date(),keep)):'',amount:slices?'':bought(item).amount,note};
  });
  const editors=new Map();
  let confirmedProducts=[];
  const food=purchased.filter(item=>!item.group).length;
  showPreview(order?'Put away Walmart order':'Put groceries away',order?'Check the names, amounts and expiration dates. Anything that is probably not food is listed last and is added only if you enter an amount.':'Confirm the amounts you brought home and add nutrition from the package if available.',details,rows=>{
   const pantry=new Map(homeItems('pantry').map(item=>[item.id,{...item}]));
   const groceries=homeItems('groceries');
   const changes=[],updated=new Map();
   confirmedProducts=[];
   const facts=item=>itemSignature({nutrition:item.nutrition??null,servingConversion:item.servingConversion??null});
   const sameLot=(item,row)=>foodKey(item)===foodKey(row)&&(item.expires||'')===(row.expires||'')&&facts(item)===facts(row);
   for(const picked of rows.filter(row=>row.amount>0)){
    const {unit,expiry,editor,rename}=editors.get(picked.id),purchase=groceries.find(item=>item.id===picked.id);
    const row={...picked,name:rename?.value.trim()||picked.name,unit:unit.value,expires:expiry.value,...editor.read()};
    const existing=[...pantry.values()].find(item=>sameLot(item,row));
    const stock={...existing,id:existing?.id||crypto.randomUUID(),kind:'pantry',name:row.name,unit:row.unit,
     expires:row.expires||'',amount:quantity((Number(existing?.amount)||0)+row.amount),done:false,
     ...(!existing?.picture&&purchase?.picture?{picture:purchase.picture}:{}),
     ...(!existing?.aisle&&purchase&&aisleOf(purchase)!==aisleFor(purchase.name,purchase.unit)?{aisle:aisleOf(purchase)}:{}),
     ...(row.nutrition?{nutrition:row.nutrition}:{}),...(row.servingConversion?{servingConversion:row.servingConversion}:{})};
    const pack=packBought(row.name,row.amount,row.unit,purchased.find(item=>item.id===picked.id)?.packages);
    if(pack)stock.pack=pack;
    pantry.set(stock.id,stock);
    updated.set(stock.id,{item:stock});
    if(purchase)changes.push({item:purchase,remove:true});
    const packages=packagesOf(purchased.find(item=>item.id===picked.id)||purchase);
    confirmedProducts.push(editor.packageFor(row,packages?quantity(row.amount/packages):null));
   }
   return [...changes,...updated.values()];
  },[],()=>{remember(confirmedProducts);if(order)onOrderSaved?.();},order?`Add ${food} ${food===1?'item':'items'} to pantry`:`Put away ${purchased.length} ${purchased.length===1?'item':'items'}`);
  const dialog=$('#previewDialog');
  for(const [index,item] of purchased.entries()){
   const amount=dialog.querySelector(`[data-preview="${index}"]`),line=amount.closest('.preview-row');
   // Imported products get guessed names, so the name can be changed before it goes into the pantry.
   let rename=null;
   if(order){
    rename=document.createElement('input');rename.type='text';rename.className='pantry-transfer-name';rename.maxLength=120;
    rename.value=listName(item.name);rename.setAttribute('aria-label',listName(item.name)+' pantry name');
    line.querySelector('strong').replaceWith(rename);
   }
   const unit=document.createElement('select');
   unit.className='pantry-transfer-unit';
   unit.setAttribute('aria-label',item.name+' unit');
   unit.innerHTML=pantryUnitOptions([...new Set([...ingredientUnits,item.unit||'each'])]);
   unit.value=details[index].unit;
   line.querySelector('.quantity-input > span').replaceWith(unit);
   const wrap=document.createElement('div');
   wrap.className='pantry-transfer';
   line.before(wrap);wrap.append(line);
   wrap.insertAdjacentHTML('beforeend',`<label class="compact-field pantry-transfer-expiry">Expires<input type="date" aria-label="${esc(item.name)} expiration date"></label>`);
   const expiry=wrap.querySelector('input[type=date]');expiry.value=details[index].suggestedExpires;
   if(details[index].suggestedExpires){
    const hint=document.createElement('small');hint.className='expiry-estimate';hint.id='expiryEstimate-'+index;hint.textContent='Estimate · check the package';
    expiry.closest('label').after(hint);expiry.setAttribute('aria-describedby',hint.id);
    expiry.addEventListener('change',()=>{hint.remove();expiry.removeAttribute('aria-describedby');},{once:true});
   }
   let editedAmount=false,editedUnit=false;
   amount.addEventListener('input',()=>{editedAmount=true;});
   const editor=installPantryNutrition(wrap,{stockUnit:unit,findProduct,isCurrent:()=>dialog.open,onProduct(result){
    const count=result.packageQuantity,packages=packagesOf(item);
    if(!editedAmount&&!editedUnit&&packages&&ingredientUnits.includes(result.unit)&&item.unit!==result.unit)unit.value=result.unit;
    if(!editedAmount&&packages&&(item.packaged||item.unit!==unit.value)&&count?.unit===unit.value&&count.amount>0){
     amount.value=quantity(count.amount*packages);
    }else if(!editedAmount&&unit.value!==details[index].unit)amount.value='';
   }});
   unit.addEventListener('change',()=>{
    editedUnit=true;
    if(!editedAmount)amount.value=unit.value===(item.unit||'each')?bought(item).amount:'';
    editor.updateUnit();
   });
   editors.set(item.id,{unit,expiry,editor,rename});
  }
  dialog.addEventListener('close',()=>{for(const {editor} of editors.values())editor.cancel();},{once:true});
 }

 groceryForm.onsubmit=async event=>{
  event.preventDefault();
  if(addGrocery.disabled)return;
  const name=groceryName.value.trim(),amount=Number(groceryAmount.value)||0,unit=groceryUnit.value,scope=getScope(),selected=pickedGrocery;
  if(!name)return toast('Enter a grocery name.');
  addGrocery.disabled=true;
  try{
   let saved;
   if(selected){
    const groceries=homeItems('groceries'),current=groceries.find(item=>item.id===selected.id&&!item.done);
    if(!current||current.name!==selected.name||current.unit!==selected.unit)throw Error('That item changed. Choose it again or add it separately.');
    if(itemSignature(current)!==itemSignature(selected)){
     pickedGrocery={...current};renderGrocerySuggestions();
     throw Error('The listed quantity changed. Check it and choose Add quantity again.');
    }
    saved=await saveGroceries(groceryQuantityChanges([{name,amount,unit,target:selected.id}],groceries));
   }else saved=await homeChange('groceries',{id:crypto.randomUUID(),name,quantity:groceryNotes.value,amount,unit,done:false});
   if(scope!==getScope())return;
   clearGroceryMatch();groceryForm.reset();temporaryUnit?.remove();temporaryUnit=null;
   renderGrocerySuggestions();
   if(selected)toast(saved?.status==='pending'?'Quantity added. Waiting to sync.':'Quantity added.');
  }catch(error){if(scope===getScope())toast(error.message||'Could not add item');}
  finally{addGrocery.disabled=false;}
 };
 pantryForm.onsubmit=async event=>{
  event.preventDefault();
  const button=event.submitter||pantryForm.querySelector('.primary');button.disabled=true;
  const scope=getScope();
  try{
   const {nutrition,servingConversion}=pantryEditor.read();
   const item={id:crypto.randomUUID(),name:pantryName.value.trim(),amount:Number(pantryAmount.value)||0,
    unit:pantryUnit.value,expires:pantryForm.elements.expires.value,done:false,
    ...(nutrition?{nutrition}:{}),...(servingConversion?{servingConversion}:{})};
   const product=pantryEditor.packageFor(item);
   await homeChange('pantry',item);
   if(scope!==getScope())return;
   remember([product]);
   pantryForm.reset();pantryUnitChosen=false;pantryEditor.reset();
  }catch(error){toast(error.message||'Could not add item');}
  finally{button.disabled=false;}
 };
 $('#transferPurchased').onclick=()=>transfer(homeItems('groceries').filter(i=>i.done));

 // Walmart order import: products pasted from the order page or email become pantry items to review.
 // Each takes a grocery's name when it matches one (that grocery then comes off the list), else a food
 // name already used in the pantry, list or recipes, else its title without store brand and size.
 function knownFoods(){
  const names=[...homeItems('pantry'),...homeItems('groceries')].map(item=>item.name);
  for(const recipe of allRecipes()||[])for(const part of recipe?.portions||[])names.push(part.name);
  return names.filter(name=>typeof name==='string'&&name.trim());
 }
 function orderItems(products){
  const groceries=homeItems('groceries').filter(item=>typeof item.name==='string'),known=knownFoods(),used=new Set();
  const rows=products.map(product=>({product,food:!probablyNotFood(product.title),name:pantryNameFor(product.title,known),grocery:null}));
  // Each grocery comes off the list once: first for the same food (eggs), then for one it names more
  // loosely (bread for whole wheat bread).
  for(const lenient of [false,true])for(const row of rows){
   if(!row.food||row.grocery)continue;
   const open=groceries.filter(item=>!used.has(item.id)),match=matchName(row.name,open.map(item=>item.name),lenient);
   row.grocery=match?open.find(item=>item.name===match):null;
   if(row.grocery)used.add(row.grocery.id);
  }
  const items=rows.map(({product,food,name,grocery})=>{
   const note=[product.title,product.count>1?`${product.count} bought`:'',grocery?'Comes off your shopping list':''].filter(Boolean).join(' · ');
   return {id:grocery?.id||crypto.randomUUID(),name,amount:food?product.amount:0,unit:product.unit,packages:product.count,quantity:note,...(food?{}:{group:'Probably not food'})};
  });
  return [...items.filter(item=>!item.group),...items.filter(item=>item.group)];
 }
 const orderDialog=$('#orderImportDialog'),orderText=$('#orderText'),orderStatus=$('#orderImportStatus');
 function describeOrder(){
  const products=parseWalmartOrder(orderText.value),known=knownFoods(),names=products.slice(0,3).map(product=>pantryNameFor(product.title,known));
  orderStatus.classList.remove('error');
  orderStatus.textContent=!orderText.value.trim()?'':!products.length?'No products found yet. Copy the items with their quantities.':
   `Found ${products.length} ${products.length===1?'product':'products'}: ${names.join(', ')}${products.length>3?` and ${products.length-3} more`:''}.`;
  return products;
 }
 function openOrderImport(){
  $('#walmartDialog').open&&$('#walmartDialog').close();
  orderText.value='';orderStatus.textContent='';orderStatus.classList.remove('error');
  orderDialog.showModal();orderText.focus();
 }
 $('#importOrder').onclick=openOrderImport;
 orderText.oninput=describeOrder;
 const pasteOrder=$('#pasteOrder');
 pasteOrder.classList.toggle('hidden',typeof navigator.clipboard?.readText!=='function');
 pasteOrder.onclick=async()=>{
  try{orderText.value=await navigator.clipboard.readText();describeOrder();orderText.focus();}
  catch{orderStatus.textContent='Could not read the clipboard. Paste into the box instead.';}
 };
 $('#orderImportForm').onsubmit=event=>{
  event.preventDefault();
  const products=describeOrder();
  if(!products.length){orderStatus.classList.add('error');orderStatus.textContent='No products found. Copy the list of items from the order, including each quantity, and paste it here.';orderText.focus();return;}
  orderDialog.close();
  transfer(orderItems(products),true);
 };
 document.body.insertAdjacentHTML('beforeend',`<dialog id="walmartDialog" aria-labelledby="walmartTitle"><div class="dialog-heading"><h2 id="walmartTitle">Shop at Walmart</h2><button type="button" class="icon" data-close aria-label="Close Walmart shopping">×</button></div><label for="walmartList">Your shopping list</label><textarea id="walmartList" rows="8" readonly></textarea><div class="dialog-actions"><button type="button" class="primary" id="copyWalmartList">Copy list</button><a class="button" href="https://www.walmart.com/" target="_blank" rel="noopener noreferrer">Open Walmart ↗</a></div><p class="muted walmart-import-note">Order arrived? <button type="button" class="text-button" id="walmartImportLink">Import it into your pantry</button></p><p id="walmartCopyStatus" role="status" aria-live="polite"></p><h3>Find items</h3><div id="walmartItems"></div></dialog>`);
 $('#walmartImportLink').onclick=()=>openOrderImport();
 $('#printGroceries').onclick=()=>print();
 $('#copyGroceries').onclick=async()=>{
  const text=shoppingListText(homeItems('groceries'),buying);if(!text)return;
  if(canShare()){
   try{await navigator.share({title:'Shopping list',text});return;}
   catch(error){if(error?.name==='AbortError')return;}
  }
  try{await navigator.clipboard.writeText(text);toast('Shopping list copied.');}
  catch{toast('Could not copy the list. Your browser blocked clipboard access.');}
 };
 $('#shopWalmart').onclick=()=>{
  const items=homeItems('groceries').filter(i=>!i.done);if(!items.length)return toast('Your grocery list is clear!');
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const lines=items.map(i=>{const amount=clean(buying(i));return clean(tidyFood(i.name,i.unit).name)+(amount?' — '+amount:'')+(clean(i.quantity)?' ('+clean(i.quantity)+')':'');});
  $('#walmartList').value=lines.join('\n');$('#walmartCopyStatus').textContent='';
  $('#walmartItems').innerHTML=items.map((i,n)=>`<a class="walmart-product" href="https://www.walmart.com/search?q=${encodeURIComponent(clean(tidyFood(i.name,i.unit).name))}" target="_blank" rel="noopener noreferrer"><span>${esc(lines[n])}</span><span aria-hidden="true">↗</span><span class="sr-only"> (search Walmart in a new tab)</span></a>`).join('');
  $('#walmartDialog').showModal();$('#copyWalmartList').focus();
 };
 $('#copyWalmartList').onclick=async()=>{
  const button=$('#copyWalmartList'),text=$('#walmartList').value;button.disabled=true;
  try{await navigator.clipboard.writeText(text);$('#walmartCopyStatus').textContent='Shopping list copied.';}
  catch{$('#walmartList').focus();$('#walmartList').select();$('#walmartCopyStatus').textContent='Select and copy the list above. Automatic copying is unavailable in this browser.';}
  finally{button.disabled=false;}
 };

 function resetForms(){
  clearGroceryMatch();groceryForm.reset();temporaryUnit?.remove();temporaryUnit=null;
  renderGrocerySuggestions();
  pantryForm.reset();pantryUnitChosen=false;pantryEditor.reset();
  staples.reset();
  $('#pantrySort').value='expires';
  $('#pantrySearch').value='';
 }

 // The item editor's picture: your own photo, or the automatic one for the name as it is typed.
 let photoItem=null,photoToken=0;
 function showPhoto(){
  const item={...photoItem,name:$('#itemName').value||photoItem.name};
  $('#itemPhotoPreview').innerHTML=itemPicture(item,photosByFood([...homeItems('pantry'),...homeItems('groceries')].filter(row=>row.id!==item.id)));
  $('#itemPhotoClear').classList.toggle('hidden',!photoItem.picture);
  $('#itemPhotoChoose').textContent=photoItem.picture?'Change photo':'Use my own photo';
 }
 $('#itemName').addEventListener('input',()=>{if(editDialog.open&&photoItem)showPhoto();});
 $('#itemPhotoChoose').onclick=()=>$('#itemPhotoFile').click();
 $('#itemPhotoClear').onclick=()=>{photoToken++;photoItem.picture='';$('#itemPhotoStatus').textContent='';showPhoto();$('#itemPhotoChoose').focus();};
 $('#itemPhotoFile').onchange=async event=>{
  const file=event.target.files?.[0],token=++photoToken;event.target.value='';if(!file)return;
  try{const picture=await shrinkPhoto(file);if(token!==photoToken)return;photoItem.picture=picture;$('#itemPhotoStatus').textContent='Save changes to keep this photo.';showPhoto();}
  catch(error){if(token===photoToken)$('#itemPhotoStatus').textContent=error.message;}
 };

 // The item editor's package choice, for foods sold in more than one size.
 $('#itemUnit').closest('label').insertAdjacentHTML('afterend','<label id="itemPackLabel" class="hidden">Buy as<select id="itemPack"></select></label>');
 const packLabel=$('#itemPackLabel'),packSelect=$('#itemPack');
 let packItem=null,packSizes=[];
 function showPacks(item){
  const known=item.kind==='groceries'?sizesFor(item,packFor(item,homeItems('pantry'))):{sizes:[],own:null};
  packItem=item;packSizes=known.sizes;
  packLabel.classList.toggle('hidden',packSizes.length<2);
  // Once a size has been bought it is the usual one, so there is always one to pick instead.
  packSelect.replaceChildren(...(known.own&&!item.pack?[]:[new Option('Smallest that covers it','')]),...packSizes.map((size,index)=>new Option(size.label.charAt(0).toUpperCase()+size.label.slice(1),index)));
  packSelect.value=known.own?String(packSizes.indexOf(known.own)):'';
 }
 packSelect.onchange=()=>{
  const size=packSizes[packSelect.value];
  // Amounts a recipe asked for stay; otherwise the amount becomes one of the chosen package.
  if(!size||plannedGroceryAmount(packItem))return;
  const next=buyAgain({...packItem,pack:{amount:size.amount,unit:size.unit}});
  $('#itemAmount').value=next.amount;
  if(![...editUnit.options].some(option=>option.value===next.unit))editUnit.add(new Option(next.unit,next.unit));
  editUnit.value=next.unit;
 };

 function prepareEdit(item){
  showPacks(item);
  photoToken++;photoItem=['groceries','pantry'].includes(item.kind)?{...item}:null;$('#itemPhotoStatus').textContent='';if(photoItem)showPhoto();
  const pantry=item.kind==='pantry';
  itemEditor.root.classList.toggle('hidden',!pantry);
  itemEditor.reset(pantry?item:{});
 }
 const editFields=()=>({...(packLabel.classList.contains('hidden')?{}:{pack:validPack(packSizes[packSelect.value])}),...(photoItem?.picture!=null?{picture:photoItem.picture}:{}),...(itemEditor.root.classList.contains('hidden')?{}:itemEditor.read())});
 const rememberEdit=item=>remember([itemEditor.packageFor(item)]);
 return {render:renderShopping,resetForms,previewNeeds,transfer,prepareEdit,editFields,rememberEdit};
}
