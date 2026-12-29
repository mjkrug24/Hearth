import {escapeHTML as esc} from './calendar-model.js';
import {ingredientMeasure,ingredientUnits} from './nutrition.js';
import {basicNutrition,basicNutritionText} from './food-nutrition.js';
import {normalizePantryNutrition,normalizeServingConversion} from './pantry-model.js';
import {productRecord} from './remembered-products.js';
import {installNutritionCapture} from './nutrition-capture.js';

const measured=unit=>['g','ml'].includes(ingredientMeasure(unit).unit);
const labels={calories:'Calories (kcal)',protein:'Protein (g)',carbs:'Carbs (g)',fat:'Fat (g)'};
export const pantryUnitOptions=(units=ingredientUnits)=>units.map(unit=>`<option value="${esc(unit)}">${esc(unit[0].toUpperCase()+unit.slice(1))}</option>`).join('');

export function installPantryNutrition(host,{stockUnit,onProduct=()=>{},findProduct,isCurrent=()=>true}){
 const root=document.createElement('details');
 root.className='pantry-nutrition';
 root.innerHTML=`<summary>Nutrition label <span class="muted" data-pantry-nutrition-status>(optional)</span></summary>
  <p class="muted hidden" data-basic-nutrition></p><div data-nutrition-capture></div>
  <div class="form-grid hidden" data-pantry-package>
   <label class="check"><input type="checkbox" data-remember-package checked> Remember this package</label>
   <label>Amount per package in pantry units<input type="number" min="0.000001" max="100000" step="any" data-package-amount></label>
  </div>
  <div class="form-grid">
   <label>Nutrition based on amount<input type="number" min="0.000001" max="100000" step="any" data-label-amount></label>
   <label>Nutrition unit<select data-label-unit>${pantryUnitOptions()}</select></label>
   ${Object.entries(labels).map(([key,label])=>`<label>${label}<input type="number" min="0" max="${key==='calories'?9000:1000}" step="any" data-label-macro="${key}"></label>`).join('')}
  </div>
  <details class="pantry-serving"><summary>Serving weight or volume (optional)</summary>
   <p class="muted">For example, 1 slice = 28 g.</p>
   <div class="form-grid">
    <label>Serving count<input type="number" min="0.000001" max="100000" step="any" data-count-amount></label>
    <label>Serving unit<select data-count-unit>${pantryUnitOptions(ingredientUnits.filter(unit=>!measured(unit)))}</select></label>
    <label>Equivalent amount<input type="number" min="0.000001" max="100000" step="any" data-measure-amount></label>
    <label>Equivalent unit<select data-measure-unit>${pantryUnitOptions(ingredientUnits.filter(measured))}</select></label>
   </div>
  </details>`;
 host.append(root);

 const field=name=>root.querySelector(`[data-${name}]`);
 const macros=[...root.querySelectorAll('[data-label-macro]')];
 const status=field('pantry-nutrition-status');
 let source='label',reference='',barcode='',packageUnit='';

 function showConversion(value){
  const conversion=normalizeServingConversion(value);
  field('count-amount').value=conversion?.amount??'';
  field('count-unit').value=conversion?.unit??(measured(stockUnit.value)?'serving':stockUnit.value);
  if(!field('count-unit').value)field('count-unit').value='serving';
  field('measure-amount').value=conversion?.quantity??'';
  field('measure-unit').value=conversion?.quantityUnit??'g';
 }

 const capture=installNutritionCapture(field('nutrition-capture'),{
  findProduct,isCurrent:()=>root.open&&root.getClientRects().length>0&&isCurrent(),
  onResult(result){
   onProduct(result);
   if(result.barcode){
    barcode=result.barcode;
    packageUnit=stockUnit.value;
    field('pantry-package').classList.remove('hidden');
    field('remember-package').checked=true;
    field('package-amount').value=result.packageQuantity?.unit===packageUnit?result.packageQuantity.amount:'';
   }else if(barcode&&result.packageQuantity?.unit===stockUnit.value){
    packageUnit=stockUnit.value;
    field('package-amount').value=result.packageQuantity.amount;
   }
   const nutrition=result.nutrition;
   if(nutrition){
    if(nutrition.amount>0)field('label-amount').value=nutrition.amount;
    if(ingredientUnits.includes(nutrition.unit))field('label-unit').value=nutrition.unit;
    for(const input of macros)input.value=nutrition.macros?.[input.dataset.labelMacro]??'';
    source=nutrition.source||'label';reference=nutrition.reference||'';
    status.textContent='Review values';
   }
   if(result.servingConversion)showConversion(result.servingConversion);
  }
 });
 root.addEventListener('toggle',()=>{if(!root.open)capture.stop();});

 function reset(item={}){
  capture.reset();
  barcode=packageUnit='';field('pantry-package').classList.add('hidden');field('package-amount').value='';
  const nutrition=item.nutrition;
  source=nutrition?.source||'label';reference=nutrition?.reference||'';
  field('label-amount').value=nutrition?.amount??1;
  field('label-unit').value=nutrition?.unit??stockUnit.value;
  if(!field('label-unit').value)field('label-unit').value='each';
  for(const input of macros)input.value=nutrition?.macros?.[input.dataset.labelMacro]??'';
  try{showConversion(item.servingConversion);}catch{showConversion(null);}
  root.querySelector('.pantry-serving').open=false;
  root.open=false;describe(nutrition?{}:item);
  if(nutrition)status.textContent='Saved';
 }

 // Basic foods already have values; the label fields are only for replacing them.
 function describe(item){
  if(macros.some(input=>input.value!==''))return;
  const basic=item.name?basicNutrition(item.name,item.unit||'each'):null,note=field('basic-nutrition');
  status.textContent=basic?'· built in: '+basicNutritionText(item.name,item.unit):'(optional)';
  note.classList.toggle('hidden',!basic);
  note.textContent=basic?`Uses ${basicNutritionText(item.name,item.unit,{macros:true})} (${basic.reference}). Enter a label below only to replace it.`:'';
 }

 function updateUnit(){
  if(barcode&&packageUnit!==stockUnit.value){packageUnit=stockUnit.value;field('package-amount').value='';}
  if(macros.some(input=>input.value!==''))return;
  if(ingredientUnits.includes(stockUnit.value))field('label-unit').value=stockUnit.value;
  if(!measured(stockUnit.value)&&stockUnit.value)field('count-unit').value=stockUnit.value;
 }

 function packageFor(item,inferred){
  if(!barcode||!field('remember-package').checked)return null;
  return productRecord(barcode,item,field('package-amount').valueAsNumber||inferred);
 }

 function read(){
  const nutrition=normalizePantryNutrition({amount:field('label-amount').value,unit:field('label-unit').value,
   macros:Object.fromEntries(macros.map(input=>[input.dataset.labelMacro,input.value])),source,reference});
  const count=field('count-amount').value,measure=field('measure-amount').value;
  const servingConversion=count||measure?normalizeServingConversion({amount:count,unit:field('count-unit').value,quantity:measure,quantityUnit:field('measure-unit').value}):null;
  return {nutrition,servingConversion};
 }

 reset();
 return {root,reset,read,describe,updateUnit,packageFor,cancel:capture.reset};
}
