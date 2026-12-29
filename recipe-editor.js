import {escapeHTML as esc} from './calendar-model.js';
import {quantity} from './household-model.js';
import {basicNutrition} from './food-nutrition.js';
import {ingredientUnits,macroNames,normalizeIngredientNutrition,normalizeMacros,nutritionDescription,recipeIngredientNutrition} from './nutrition.js';
import {pantryNutritionForUnit} from './pantry-model.js';
import {normalizedFood} from './planning.js';
import {installRecipeImages} from './recipe-images.js';
import {normalizeCustomRecipe} from './recipes.js';

const $=selector=>document.querySelector(selector);
const $$=selector=>Array.from(document.querySelectorAll(selector));

export function installRecipeEditor({api,getAccount,getPantry=()=>[],homeChange,renderHome,toast}){
 let editingCustomRecipeId=null,customRecipeSourceUrl='';
 let pantryPickerNumber=0;
 const ingredientUnitOptions=unit=>[...new Set([...ingredientUnits,unit])].map(value=>`<option value="${esc(value)}" ${value===unit?'selected':''}>${esc(value)}</option>`).join('');
 function setIngredientNutrition(row,nutrition){
  row.querySelector('[data-ingredient-basis]').value=nutrition?.amount??'';
  row.querySelector('[data-ingredient-unit]').innerHTML=ingredientUnitOptions(nutrition?.unit||'g');
  row.querySelector('[data-ingredient-source]').value=nutrition?.source==='reference'?'reference':'label';
  row.querySelector('[data-ingredient-reference]').value=nutrition?.reference||'';
  for(const input of row.querySelectorAll('[data-ingredient-macro]')){
   input.value=nutrition?.macros?.[input.dataset.ingredientMacro]??'';
  }
 }
 function attachPantryPicker(row){
  const field=row.querySelector('.ingredient-choice');
  const input=row.querySelector('.ing-name'),unit=row.querySelector('.ing-unit'),amount=row.querySelector('.ing-amount');
  const browse=field.querySelector('.ingredient-browse'),panel=field.querySelector('.ingredient-pantry');
  const list=field.querySelector('[role=listbox]'),message=field.querySelector('[role=status]');
  let items=[],active=-1,selected=null;
  // A row only needs an amount once it names an ingredient; blank rows are left out when saving.
  input.addEventListener('input',()=>{amount.required=Boolean(input.value.trim());});
  amount.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();input.focus();}});

  function setActive(index){
   active=index;
   for(const [optionIndex,option] of Array.from(list.children).entries()){
    option.setAttribute('aria-selected',String(index===optionIndex));
   }
   if(index<0)input.removeAttribute('aria-activedescendant');
   else{
    const option=list.children[index];
    input.setAttribute('aria-activedescendant',option.id);
    option.scrollIntoView({block:'nearest'});
   }
  }
  function close(){
   panel.hidden=true;
   input.setAttribute('aria-expanded','false');
   setActive(-1);
  }
  function show(query){
   const terms=normalizedFood(query).split(' ').filter(Boolean);
   const pantry=getPantry().filter(item=>item?.name&&Number(item.amount)>0);
   const matches=pantry.filter(item=>terms.every(term=>normalizedFood(item.name).includes(term)));
   items=matches.slice(0,8);
   list.innerHTML=items.map((item,index)=>`<li id="${list.id}-${index}" role="option" aria-selected="false" data-pantry-index="${index}"><strong>${esc(item.name)}</strong><small>${esc(item.amount)} ${esc(item.unit||'each')} in pantry${item.nutrition?' · Nutrition saved':''}</small></li>`).join('');
   message.textContent=matches.length>items.length?'Type to filter more pantry items.':
    matches.length?'':pantry.length?'No matching pantry items.':'Your pantry is empty.';
   panel.hidden=false;
   input.setAttribute('aria-expanded','true');
   setActive(-1);
  }
  function copyNutrition(){
   setIngredientNutrition(row,selected?pantryNutritionForUnit(selected,unit.value):null);
  }
  function choose(item){
   if(!item)return;
   selected=structuredClone(item);
   const nextUnit=String(item.unit||'each').toLowerCase();
   if(unit.value!==nextUnit||!(amount.valueAsNumber>0))amount.value='1';
   input.value=item.name.slice(0,input.maxLength);
   unit.innerHTML=ingredientUnitOptions(nextUnit);
   copyNutrition();
   close();
   input.focus();
   renderIngredientNutrition();
  }

  browse.onclick=()=>{input.focus();show('');};
  input.addEventListener('input',()=>{
   if(selected&&normalizedFood(input.value)!==normalizedFood(selected.name.slice(0,input.maxLength))){
    selected=null;
    copyNutrition();
   }
   if(input.value.trim()&&getPantry().some(item=>item?.name&&Number(item.amount)>0))show(input.value);
   else close();
  });
  input.addEventListener('keydown',event=>{
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    if(panel.hidden)show(input.value);
    if(!items.length)return;
    event.preventDefault();
    const offset=event.key==='ArrowDown'?1:-1;
    setActive(active<0?(offset>0?0:items.length-1):(active+offset+items.length)%items.length);
   }else if(event.key==='Enter'&&!panel.hidden&&active>=0){
    event.preventDefault();
    choose(items[active]);
   }else if(event.key==='Enter'){
    event.preventDefault();close();nextIngredient(row);
   }else if(event.key==='Escape'&&!panel.hidden){
    event.preventDefault();
    event.stopPropagation();
    close();
   }
  });
  field.addEventListener('focusout',event=>{if(!field.contains(event.relatedTarget))close();});
  list.addEventListener('pointerdown',event=>{if(event.target.closest('[data-pantry-index]'))event.preventDefault();});
  list.addEventListener('click',event=>{
   const option=event.target.closest('[data-pantry-index]');
   if(option)choose(items[Number(option.dataset.pantryIndex)]);
  });
  unit.addEventListener('change',()=>{
   if(selected){copyNutrition();renderIngredientNutrition();}
  });
  row.querySelector('.ingredient-nutrition').addEventListener('input',()=>{selected=null;});
 }
 function nextIngredient(row){
  const next=row.nextElementSibling;
  if(!next&&!row.querySelector('.ing-name').value.trim()){$('#customRecipeSteps').focus();return;}
  if(!next){addIngredientRow(1,'each','');renderIngredientNutrition();}
  const amount=(next||$('#customRecipeIngredientsList').lastElementChild).querySelector('.ing-amount');
  amount.focus();amount.select();
 }
 function addIngredientRow(amount='',unit='each',name='',nutrition=null){
  const div=document.createElement('div');div.className='ingredient-row';
  const pantryPickerId='pantry-ingredients-'+(++pantryPickerNumber);
  div.innerHTML=`<input type="number" class="ing-amount" aria-label="Ingredient amount" min="0.01" max="10000" step="any" placeholder="Amt" enterkeyhint="next" value="${esc(String(amount))}" ${String(name).trim()?'required':''}>
   <select class="ing-unit" aria-label="Ingredient unit">${ingredientUnitOptions(unit)}</select>
   <div class="ingredient-choice">
     <input type="text" class="ing-name" role="combobox" aria-label="Ingredient name" aria-autocomplete="list" aria-expanded="false" aria-controls="${pantryPickerId}" placeholder="Ingredient name" autocomplete="off" enterkeyhint="next" maxlength="100" value="${esc(name)}">
     <button type="button" class="button ingredient-browse">From pantry</button>
     <div class="ingredient-pantry" hidden>
       <ul id="${pantryPickerId}" role="listbox" aria-label="Pantry ingredients"></ul>
       <p class="muted" role="status"></p>
     </div>
   </div>
   <button type="button" class="icon remove-ing-btn" aria-label="Remove ingredient">×</button>
   <details class="ingredient-nutrition">
     <summary>${nutrition?'Ingredient nutrition':'Add ingredient nutrition'}</summary>
     <p class="muted">Use the amount and unit from the label or reference.</p>
     <div class="ingredient-nutrition-fields">
       <label>Based on amount<input data-ingredient-basis type="number" min="0.0001" max="100000" step="any" placeholder="e.g. 100" value="${esc(String(nutrition?.amount??''))}"></label>
       <label>Basis unit<select data-ingredient-unit>${ingredientUnitOptions(nutrition?.unit||'g')}</select></label>
       <label>Source<select data-ingredient-source><option value="label">Package label</option><option value="reference" ${nutrition?.source==='reference'?'selected':''}>Reference values</option></select></label>
       <label>Brand or reference (optional)<input data-ingredient-reference type="text" maxlength="120" value="${esc(nutrition?.reference||'')}"></label>
       ${[['protein','Protein (g)'],['carbs','Carbs (g)'],['fat','Fat (g)'],['calories','Calories (optional)']].map(([key,label])=>`<label>${label}<input data-ingredient-macro="${key}" type="number" min="0" max="${key==='calories'?9000:1000}" step="${key==='calories'?1:0.1}" value="${esc(String(nutrition?.macros?.[key]??''))}"></label>`).join('')}
     </div>
   </details>`;
  div.querySelector('.remove-ing-btn').onclick=()=>{
   if($('#customRecipeIngredientsList').children.length>1){div.remove();renderIngredientNutrition();}
   else toast('A recipe needs at least one ingredient.');
  };
  $('#customRecipeIngredientsList').appendChild(div);
  attachPantryPicker(div);
 }
 $('#customRecipeProtein').closest('.form-grid').insertAdjacentHTML('afterbegin','<label>Calories<input id="customRecipeCalories" type="number" min="0" max="9000" step="1" placeholder="Auto"></label>');
 const recipeNutritionFields=$('#customRecipeProtein').closest('fieldset');
 recipeNutritionFields.querySelector('.form-grid').insertAdjacentHTML('afterend','<label>Source of entered totals<select id="customRecipeMacroSource"><option value="entered">Entered values</option><option value="label">Package label</option><option value="reference">Reference values</option><option value="estimate">Estimate</option></select></label><p class="muted" id="ingredientNutritionPreview" aria-live="polite"></p>');
 const recipePictures=installRecipeImages();

 const readRecipeMacros=()=>Object.fromEntries([...macroNames,'calories'].map(key=>[key,$('#customRecipe'+key[0].toUpperCase()+key.slice(1)).value]));
 function readRecipeIngredients({revealInvalid=false}={}){
  return $$('#customRecipeIngredientsList .ingredient-row').map(row=>{
   const get=selector=>row.querySelector(selector).value;
   const name=get('.ing-name').trim(),amount=quantity(get('.ing-amount')),unit=get('.ing-unit');
   const fields=row.querySelector('.ingredient-nutrition');
   const macros=Object.fromEntries([...fields.querySelectorAll('[data-ingredient-macro]')].map(input=>[input.dataset.ingredientMacro,input.value]));
   try{
    const nutrition=normalizeIngredientNutrition({amount:get('[data-ingredient-basis]'),unit:get('[data-ingredient-unit]'),source:get('[data-ingredient-source]'),reference:get('[data-ingredient-reference]'),macros});
    fields.querySelector('summary').textContent=nutrition?'Ingredient nutrition':basicNutrition(name,unit)?'Nutrition built in':'Add ingredient nutrition';
    return {name,amount,unit,...(nutrition?{nutrition}:{})};
   }catch(error){
    fields.querySelector('summary').textContent='Review ingredient nutrition';
    if(revealInvalid){fields.open=true;fields.querySelector('[data-ingredient-basis]').focus();}
    throw new Error(`${name||'Ingredient'}: ${error.message}`);
   }
  });
 }
 function renderIngredientNutrition(){
  const output=$('#ingredientNutritionPreview');
  let message='';
  try{
   const portions=readRecipeIngredients(),entered=normalizeMacros(readRecipeMacros(),{optional:true});
   if(entered){
    message='Entered totals override calculated nutrition.';
   }else if(portions.some(portion=>portion.nutrition||basicNutrition(portion.name,portion.unit))){
    // A row that is still empty isn't an ingredient yet.
    const calculated=recipeIngredientNutrition(portions.filter(portion=>portion.name),$('#customRecipeServings').value);
    if(calculated.macros){
     const {protein,carbs,fat,calories}=calculated.macros;
     message=`Per serving: ${calories} kcal · ${protein} g protein · ${carbs} g carbs · ${fat} g fat. ${nutritionDescription({...calculated,macroSource:'ingredients'})}.`;
    }else if(calculated.estimate){
     const {protein,carbs,fat,calories}=calculated.estimate.macros,missing=calculated.estimate.missing;
     message=`About ${calories} kcal · ${protein} g protein · ${carbs} g carbs · ${fat} g fat per serving, not counting ${missing.join(', ')}. Add nutrition there to complete the total.`;
    }else if(calculated.issues.length){
     message='Nutrition needs review. '+calculated.issues.join(' ');
    }
   }
  }catch(error){message=error.message;}
  if(output.textContent!==message)output.textContent=message;
 }
 $('#customRecipeForm').addEventListener('input',event=>{
  if(event.target.closest('.ingredient-row,.recipe-macros-form')||event.target.id==='customRecipeServings')renderIngredientNutrition();
 });
 function openCustomRecipeModal(recipe=null,imported=null){
  editingCustomRecipeId=recipe?.id||null;
  customRecipeSourceUrl=imported?.sourceUrl||recipe?.sourceUrl||'';
  $('#customRecipeHeading').textContent=imported?'Review imported recipe':recipe?'Edit recipe':'Add recipe';
  const review=$('#customRecipeImportReview');
  review.textContent=imported?.warnings.join(' ')||'';
  review.classList.toggle('hidden',!review.textContent);
  const entered=recipe?.macroSource==='ingredients'||recipe?.macroMissing?null:recipe?.macros;
  $('#customRecipeName').value=recipe?.name||'';recipePictures.reset(recipe);$('#customRecipeCalories').value=entered?.calories??'';
  $('#customRecipeMinutes').value=recipe?.minutes??30;
  $('#customRecipeServings').value=recipe?.servings??2;
  for(const name of ['Protein','Carbs','Fat'])$('#customRecipe'+name).value=entered?.[name.toLowerCase()]??'';
  $('#customRecipeMacroSource').value=['label','reference','estimate'].includes(recipe?.macroSource)?recipe.macroSource:'entered';
  $('#customRecipeSteps').value=recipe?.steps?recipe.steps.join('\n'):'';
  $('#customRecipeError').textContent='';
  $('#customRecipeIngredientsList').innerHTML='';
  if(recipe?.portions?.length){
   for(const p of recipe.portions)addIngredientRow(p.amount,p.unit,p.name,p.nutrition);
  } else {
   addIngredientRow(1,'each','');
   addIngredientRow(1,'each','');
  }
  renderIngredientNutrition();
  $('#customRecipeDialog').showModal();
 }
 $('#addRecipeBtn').onclick=()=>openCustomRecipeModal();
 const recipeImportDialog=$('#recipeImportDialog'),recipeImportForm=$('#recipeImportForm'),recipeImportButton=$('#importRecipeBtn');
 let recipeImportRequest=null;
 recipeImportButton.onclick=()=>{
  recipeImportRequest?.abort();
  recipeImportRequest=null;
  $('#previewRecipeImport').disabled=false;
  recipeImportForm.reset();
  $('#recipeImportError').textContent='';
  recipeImportDialog.showModal();
  $('#recipeImportUrl').focus();
 };
 recipeImportDialog.addEventListener('close',()=>{
  if(recipeImportDialog.open)return;
  recipeImportRequest?.abort();
  recipeImportRequest=null;
  $('#previewRecipeImport').disabled=false;
 });
 recipeImportForm.onsubmit=async event=>{
  event.preventDefault();
  if(recipeImportRequest)return;
  const account=getAccount(),request=new AbortController(),button=$('#previewRecipeImport'),error=$('#recipeImportError');
  recipeImportRequest=request;
  button.disabled=true;
  error.textContent='';
  const current=()=>recipeImportRequest===request&&recipeImportDialog.open&&account===getAccount();
  try{
   const result=await api('/api/recipe-import',{method:'POST',body:JSON.stringify({url:$('#recipeImportUrl').value.trim()}),signal:request.signal});
   if(!current())return;
   recipeImportDialog.close();
   recipeImportButton.focus();
   openCustomRecipeModal(result.recipe,{sourceUrl:result.sourceUrl,warnings:result.warnings||[]});
  }catch(caught){
   if(current())error.textContent=caught instanceof TypeError?'Could not reach Hearth. Check your connection and try again.':caught.message;
  }finally{if(recipeImportRequest===request){recipeImportRequest=null;button.disabled=false;}}
 };
 $('#addIngredientRowBtn').onclick=()=>{addIngredientRow(1,'each','');renderIngredientNutrition();};
 $('#customRecipeForm').onsubmit=async e=>{
  e.preventDefault();$('#customRecipeError').textContent='';
  try{
   const recipeData={...recipePictures.value(),
    id:editingCustomRecipeId||crypto.randomUUID(),
    name:$('#customRecipeName').value.trim(),
    minutes:$('#customRecipeMinutes').value,
    servings:$('#customRecipeServings').value,
    portions:readRecipeIngredients({revealInvalid:true}),
    steps:$('#customRecipeSteps').value,
    macros:readRecipeMacros(),
    macroSource:$('#customRecipeMacroSource').value,
    sourceUrl:customRecipeSourceUrl
   };
   const normalized=normalizeCustomRecipe(recipeData);$('#saveCustomRecipeBtn').disabled=true;
   await homeChange('recipes',normalized);
   $('#customRecipeDialog').close();
   renderHome();
   toast(editingCustomRecipeId?'Recipe updated':'Recipe added');
  }catch(err){
   $('#customRecipeError').textContent=err.message;
  }finally{$('#saveCustomRecipeBtn').disabled=false;}
 };

 return openCustomRecipeModal;
}
