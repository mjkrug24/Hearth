import {dateKey,isDateKey,escapeHTML as esc} from './calendar-model.js';
import {quantity} from './household-model.js';
import {ingredientMeasure,ingredientUnits,macroCalories,macroNames,normalizeMacros} from './nutrition.js';
import {normalizePantryNutrition,normalizeServingConversion} from './pantry-model.js';
import {productCodeKey,productRecord} from './remembered-products.js';
import {installNutritionCapture} from './nutrition-capture.js';

const fields=['calories',...macroNames];
const convert=(amount,from,to)=>{
 const a=ingredientMeasure(from),b=ingredientMeasure(to);
 return a.unit===b.unit?amount*a.factor/b.factor:null;
};

// What was scanned, with its nutrition per serving whenever the serving size is known. Databases often
// list only values per 100 g; those are kept as they are when nothing says how big a serving is.
export function scannedFood(result){
 let nutrition=null,conversion=null;
 try{nutrition=normalizePantryNutrition(result.nutrition&&{amount:1,unit:'serving',...result.nutrition});}catch{/* Entered by hand instead. */}
 try{conversion=normalizeServingConversion(result.servingConversion);}catch{/* Left out. */}
 if(!nutrition)return {nutrition:null,conversion,serving:true};
 const perHundred=nutrition.amount===100&&['g','ml'].includes(nutrition.unit)&&nutrition.source==='reference';
 const size=result.serving||(perHundred&&conversion?{amount:conversion.quantity,unit:conversion.quantityUnit}:null);
 if(!perHundred||!size)return {nutrition,conversion,serving:!perHundred};
 let amount=convert(size.amount,size.unit,nutrition.unit);
 if(!amount&&conversion&&size.unit===conversion.unit)amount=convert(conversion.quantity*size.amount/conversion.amount,conversion.quantityUnit,nutrition.unit);
 if(!(amount>0))return {nutrition,conversion,serving:false};
 const macros=Object.fromEntries(Object.entries(nutrition.macros).map(([name,value])=>[name,value*amount/100]));
 return {nutrition:{...normalizePantryNutrition({...nutrition,macros}),amount:quantity(amount)},conversion,serving:true};
}

// The ways to say how much was eaten. `share` is how much of the nutrition basis one of each is.
export function portionChoices({nutrition,conversion,serving}){
 const {amount,unit}=nutrition,choices=[],basis=ingredientMeasure(unit).unit;
 const add=(value,share)=>{if(share>0&&!choices.some(choice=>choice.unit===value))choices.push({unit:value,share});};
 if(serving)choices.push({unit:'serving',share:1,size:unit==='serving'&&amount===1?'':`${amount} ${unit}`});
 let physical=['g','ml'].includes(basis)?{amount,unit}:null;
 if(conversion){
  const measure=convert(conversion.quantity,conversion.quantityUnit,unit);
  if(measure)add(conversion.unit,measure/conversion.amount/amount);
  else if(unit===conversion.unit)physical={amount:amount/conversion.amount*conversion.quantity,unit:conversion.quantityUnit};
 }
 if(!['g','ml'].includes(basis)&&unit!=='serving')add(unit,1/amount);
 if(physical)for(const value of ingredientMeasure(physical.unit).unit==='g'?['g','oz']:['ml','cup'])add(value,convert(1,value,physical.unit)/physical.amount);
 return choices;
}
export const portionText=(amount,unit)=>`${quantity(amount)} ${unit}${amount!==1&&['serving','slice'].includes(unit)?'s':''}`;

export function scannedEntry({name,amount,choice,macros,source,date}){
 const eaten=normalizeMacros(Object.fromEntries(Object.entries(normalizeMacros(macros)).map(([field,value])=>[field,value*amount*choice.share])));
 const size=` (${portionText(amount,choice.unit)})`;
 return {id:crypto.randomUUID(),date,name:name.slice(0,100-size.length)+size,servings:1,perServing:eaten,macros:eaten,macroSource:source,createdAt:new Date().toISOString()};
}

export function installScanFoodLog({scope,findProduct,saveProduct,saveLog,whoField,toast}){
 const dialog=document.createElement('dialog');
 dialog.id='scanFoodDialog';dialog.setAttribute('aria-labelledby','scanFoodHeading');
 dialog.innerHTML=`<div class="dialog-heading"><h2 id="scanFoodHeading">Scan food you ate</h2><button type="button" class="icon" data-close aria-label="Close food scanner">&times;</button></div>
  <p id="scanFoodDone" class="quick-added" role="status"></p>
  <div id="scanFoodCapture"></div>
  <form id="scanCodeForm"><label>Or type the barcode number<input id="scanCode" inputmode="numeric" autocomplete="off" maxlength="20"></label><button class="button">Look up</button></form>
  <form id="scanFoodForm" class="hidden">
   <label>Food<input id="scanFoodName" maxlength="200" required></label>
   <div class="form-grid"><label>Amount eaten<input id="scanFoodAmount" type="number" min="0.01" max="100000" step="any" required></label>
    <label>Measured in<select id="scanFoodUnit"></select></label></div>
   <p id="scanFoodTotal" aria-live="polite"></p>
   <details id="scanFoodFacts"><summary>Nutrition facts</summary>
    <div class="form-grid">
     <label>Values are for<input id="scanBasisAmount" type="number" min="0.000001" max="100000" step="any" required></label>
     <label>Unit<select id="scanBasisUnit">${ingredientUnits.map(unit=>`<option>${esc(unit)}</option>`).join('')}</select></label>
     ${fields.map(field=>`<label>${field==='calories'?'Calories (optional)':field[0].toUpperCase()+field.slice(1)+' (g)'}<input type="number" min="0" max="${field==='calories'?9000:1000}" step="any" data-scan-macro="${field}"></label>`).join('')}
    </div></details>
   <label>Date eaten<input id="scanFoodDate" type="date" required></label>
   <p id="scanFoodError" class="error" role="alert"></p>
   <div class="dialog-actions"><button type="button" class="button" id="scanFoodAnother">Log and scan another</button><button type="submit" class="primary">Log eaten</button></div>
  </form>`;
 document.body.append(dialog);
 const $=selector=>dialog.querySelector(selector);
 const form=$('#scanFoodForm'),name=$('#scanFoodName'),amount=$('#scanFoodAmount'),unit=$('#scanFoodUnit'),facts=$('#scanFoodFacts'),error=$('#scanFoodError'),done=$('#scanFoodDone');
 const basisAmount=$('#scanBasisAmount'),basisUnit=$('#scanBasisUnit'),macros=[...dialog.querySelectorAll('[data-scan-macro]')];
 let another=false,account=null,food=null,barcode='',source='label',reference='';

 const typed=()=>Object.fromEntries(macros.map(input=>[input.dataset.scanMacro,input.value]));
 const basis=()=>({nutrition:{amount:basisAmount.valueAsNumber>0?basisAmount.valueAsNumber:1,unit:basisUnit.value},conversion:food.conversion,serving:food.serving});

 function showUnits(){
  const chosen=unit.value,choices=portionChoices(basis());
  unit.replaceChildren(...choices.map(choice=>{
   const option=new Option(choice.unit==='serving'?`Servings${choice.size?` (${choice.size})`:''}`:choice.unit,choice.unit);
   option.dataset.share=choice.share;return option;
  }));
  if(choices.some(choice=>choice.unit===chosen))unit.value=chosen;
 }
 function showTotal(){
  const total=$('#scanFoodTotal');total.textContent='';
  try{
   const {macros:eaten}=scannedEntry({name:'x',amount:amount.valueAsNumber,choice:choice(),macros:typed(),date:''});
   total.innerHTML=`<strong>${macroCalories(eaten)} kcal</strong> · ${macroNames.map(field=>`${eaten[field]} g ${field}`).join(' · ')}`;
  }catch{total.textContent=macros.some(input=>input.value!=='')?'Fill in protein, carbs and fat to log this.':'';}
 }
 const choice=()=>({unit:unit.value,share:Number(unit.selectedOptions[0]?.dataset.share)});

 function show(result){
  const scanned=scannedFood(result);
  // A label photo taken after a barcode that wasn't found fills in that same food.
  if(result.barcode){barcode=result.barcode;name.value='';}
  if(result.name)name.value=result.name;
  food=scanned;source=scanned.nutrition?.source||'label';reference=scanned.nutrition?.reference||'';
  basisAmount.value=scanned.nutrition?.amount??1;basisUnit.value=scanned.nutrition?.unit??'serving';
  for(const input of macros)input.value=scanned.nutrition?.macros?.[input.dataset.scanMacro]??'';
  unit.replaceChildren();showUnits();amount.value=scanned.serving?1:basisAmount.value;
  who.reset();
  const complete=macroNames.every(field=>scanned.nutrition?.macros?.[field]!=null);
  facts.open=!complete;error.textContent='';done.textContent='';
  $('#scanCodeForm').classList.add('hidden');form.classList.remove('hidden');showTotal();
  const next=!name.value?name:complete?amount:macros.find(input=>input.value===''&&input.dataset.scanMacro!=='calories');
  next.focus();next.select?.();
 }

 const who=whoField('scanFoodWho',error);
 const capture=installNutritionCapture($('#scanFoodCapture'),{findProduct,isCurrent:()=>dialog.open&&scope()===account,onResult:show});
 function clear(){
  capture.reset();food=null;barcode='';form.reset();$('#scanCodeForm').reset();
  $('#scanCodeForm').classList.remove('hidden');form.classList.add('hidden');error.textContent='';
  $('#scanFoodDate').value=$('#scanFoodDate').max=dateKey(new Date());
 }
 function open(){
  account=scope();clear();done.textContent='';dialog.showModal();capture.scan();
 }

 $('#scanCodeForm').onsubmit=event=>{event.preventDefault();capture.lookup($('#scanCode').value);};
 amount.oninput=unit.onchange=showTotal;
 facts.addEventListener('input',event=>{
  if(event.target===basisAmount||event.target===basisUnit){food.serving=true;showUnits();}
  source='label';reference='';showTotal();
 });
 // Enter and the main button finish; this one goes straight on to the next scan.
 $('#scanFoodAnother').onclick=()=>{another=true;try{form.requestSubmit();}finally{another=false;}};
 form.onsubmit=event=>{
  event.preventDefault();
  if(!food||scope()!==account)return;
  const day=$('#scanFoodDate').value,title=name.value.trim();
  error.textContent='';
  try{
   if(!title)throw Error('Enter a name for this food.');
   if(!isDateKey(day)||day>dateKey(new Date()))throw Error('Choose today or an earlier date.');
   if(!(amount.valueAsNumber>0))throw Error('Enter how much you ate.');
   let entry;
   try{entry=scannedEntry({name:title,amount:amount.valueAsNumber,choice:choice(),macros:typed(),source,date:day});}
   catch(problem){facts.open=true;throw problem;}
   const eaters=who.read(),entries=saveLog(entry,eaters);
   if(barcode)try{
    saveProduct(barcode,{name:title,servingConversion:food.conversion,nutrition:{...basis().nutrition,macros:typed(),source,reference}});
   }catch{/* The food is logged; only the shortcut for next time is missing. */}
   if(another){clear();done.textContent=`Logged ${entry.name}.`;capture.scan();return;}
   dialog.close();toast(entries,eaters);
  }catch(problem){error.textContent=problem.message;}
 };
 dialog.addEventListener('close',()=>{if(!dialog.open){clear();done.textContent='';account=null;}});
 return {open};
}

// Remembers a scanned package for next time. One already saved from the pantry keeps its unit and package size.
export function rememberScanned(records,code,product){
 const id=productCodeKey(code),saved=(Array.isArray(records)?records:[]).find(item=>item?.id===id);
 const record=productRecord(code,{...product,unit:saved?.unit||'each',servingConversion:product.servingConversion||saved?.servingConversion},saved?.packageQuantity?.amount);
 return record?[...records.filter(item=>item?.id!==id),record].slice(-150):records;
}
