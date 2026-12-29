import {dateKey,isDateKey} from './calendar-model.js';
import {itemSignature,quantity} from './household-model.js';
import {ingredientMeasure,macroCalories,normalizeMacros} from './nutrition.js';
import {basicNutrition} from './food-nutrition.js';
import {pantryNutritionForUnit} from './pantry-model.js';

function nutritionBasis(item){
 const unit=item.unit||'each',nutrition=item.nutrition?pantryNutritionForUnit(item,unit):basicNutrition(item.name,unit);
 if(!nutrition)return null;
 const label=ingredientMeasure(nutrition.unit),stock=ingredientMeasure(unit);
 return label.unit===stock.unit?{nutrition,unit,amount:nutrition.amount*label.factor/stock.factor}:null;
}

export function canLogPantry(item){return Number(item.amount)>0&&!!nutritionBasis(item);}

export function pantryPortion(item,amount){
 const basis=nutritionBasis(item);
 if(!basis)throw Error('Add complete nutrition in the pantry item’s unit first.');
 if(!Number.isFinite(amount)||amount<=0||amount>100000)throw Error('Enter a positive amount eaten.');
 const macros=normalizeMacros(Object.fromEntries(Object.entries(basis.nutrition.macros).map(([name,value])=>[name,value*amount/basis.amount])));
 return {...basis,macros};
}

export function installPantryLog({homeItems,scope,saveLog,saveStock,whoField,toast}){
 const dialog=document.createElement('dialog');
 dialog.id='pantryLogDialog';dialog.setAttribute('aria-labelledby','pantryLogHeading');
 dialog.innerHTML=`<form id="pantryLogForm">
  <div class="dialog-heading"><h2 id="pantryLogHeading">Log from pantry</h2><button type="button" class="icon" data-close aria-label="Close food log">×</button></div>
  <p><strong id="pantryLogName"></strong></p>
  <div class="form-grid"><label>Amount eaten <span id="pantryLogUnit"></span><input id="pantryLogAmount" type="number" min="0.01" max="100000" step="0.01" required></label>
   <label>Date eaten<input id="pantryLogDate" type="date" required></label></div>
  <p id="pantryLogSummary" class="muted" aria-live="polite"></p>
  <label class="check"><input id="pantryLogDeduct" type="checkbox"> Deduct from pantry</label>
  <p id="pantryLogError" class="error" role="alert"></p>
  <div class="dialog-actions"><button class="button" type="button" data-close>Close</button><button id="savePantryLog" class="primary" type="submit">Log eaten</button></div>
 </form>`;
 document.body.append(dialog);
 const $=selector=>dialog.querySelector(selector);
 const date=$('#pantryLogDate'),amount=$('#pantryLogAmount'),deduct=$('#pantryLogDeduct'),submit=$('#savePantryLog'),error=$('#pantryLogError');
 const who=whoField('pantryLogWho',$('#pantryLogSummary'));
 let draft;

 function latest(item){return homeItems('pantry').find(row=>row.id===item.id);}

 function preview(){
  if(!draft||draft.logged)return;
  try{
   const {macros}=pantryPortion(draft.item,amount.valueAsNumber);
   $('#pantryLogSummary').textContent=`${macroCalories(macros)} kcal · ${macros.protein} g protein · ${macros.carbs} g carbs · ${macros.fat} g fat`;
  }catch{$('#pantryLogSummary').textContent='';}
 }

 function open(item){
  if(!canLogPantry(item))return toast('Add compatible nutrition to this pantry item first.');
  const basis=nutritionBasis(item);
  draft={item,account:scope(),logged:false};
  $('#pantryLogName').textContent=item.name;$('#pantryLogUnit').textContent='('+basis.unit+')';
  date.value=date.max=dateKey(new Date());
  amount.value=Math.max(.01,quantity(Math.min(item.amount,basis.amount)));
  amount.disabled=date.disabled=deduct.disabled=submit.disabled=false;
  deduct.checked=false;submit.textContent='Log eaten';error.textContent='';
  who.reset();preview();dialog.showModal();amount.focus();
 }

 amount.oninput=preview;
 $('#pantryLogForm').onsubmit=async event=>{
  event.preventDefault();const reviewed=draft;
  if(!reviewed||scope()!==reviewed.account)return;
  const current=latest(reviewed.item),portion=amount.valueAsNumber,day=date.value;
  error.textContent='';submit.disabled=true;
  try{
   const eaters=reviewed.eaters||who.read(),used=quantity(portion*eaters.length);
   if(deduct.checked){
    if(!current||used>Number(current.amount))throw Error('The pantry does not have enough of this item for the deduction.');
    if(itemSignature(current)!==itemSignature(reviewed.item)){
     if(reviewed.logged&&current.unit===reviewed.item.unit){reviewed.item=current;throw Error('Pantry stock changed. '+current.amount+' '+current.unit+' remain. Review and retry the deduction.');}
     throw Error('This pantry item changed. Reopen it to review the latest amount and nutrition.');
    }
   }
   if(!reviewed.logged){
    if(!isDateKey(day)||day>dateKey(new Date()))throw Error('Choose today or an earlier date.');
    const {macros,nutrition,unit}=pantryPortion(reviewed.item,portion);
    const size=` (${portion} ${unit})`;
    saveLog({id:crypto.randomUUID(),date:day,name:reviewed.item.name.slice(0,100-size.length)+size,servings:1,perServing:macros,macros,
     macroSource:nutrition.source,createdAt:new Date().toISOString()},eaters);
    reviewed.logged=true;reviewed.eaters=eaters;
    amount.disabled=date.disabled=deduct.disabled=true;
   }
   if(deduct.checked){
    const saved=await saveStock('Used pantry item',[{item:{...current,amount:quantity(current.amount-used)}}]);
    if(draft!==reviewed||scope()!==reviewed.account||!dialog.open)return;
    dialog.close();toast(saved?.pending?'Food logged. Pantry change waiting to sync.':'Food logged and pantry updated.');
   }else{dialog.close();toast('Added to food log.');}
  }catch(problem){
   if(draft!==reviewed||!dialog.open||scope()!==reviewed.account)return;
   if(reviewed.logged)submit.textContent='Retry pantry deduction';
   error.textContent=problem.message+(reviewed.logged?' Your portion is already logged.':'');
  }finally{if(draft===reviewed)submit.disabled=false;}
 };
 dialog.addEventListener('close',()=>{
  if(dialog.open||!draft)return;
  if(scope()===draft.account){
   const trigger=document.querySelector(`[data-log-pantry="${CSS.escape(draft.item.id)}"]`);
   const fallback=document.querySelector(`[data-edit-item="${CSS.escape(draft.item.id)}"][data-kind="pantry"]`);
   (trigger||fallback)?.focus({preventScroll:true});
  }
  draft=null;
 });
 return {open};
}
