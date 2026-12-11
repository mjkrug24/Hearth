import {escapeHTML as esc} from './calendar-model.js';
import {quantity} from './household-model.js';
import {ingredientUnits,macroNames,normalizeIngredientNutrition,normalizeMacros,nutritionDescription,recipeIngredientNutrition} from './nutrition.js';
import {installRecipeImages} from './recipe-images.js';
import {normalizeCustomRecipe} from './recipes.js';

const $=selector=>document.querySelector(selector);
const $$=selector=>Array.from(document.querySelectorAll(selector));

export function installRecipeEditor({api,getAccount,homeChange,renderHome,toast}){
 let editingCustomRecipeId=null,customRecipeSourceUrl='';
 const ingredientUnitOptions=unit=>[...new Set([...ingredientUnits,unit])].map(value=>`<option value="${esc(value)}" ${value===unit?'selected':''}>${esc(value)}</option>`).join('');
 function addIngredientRow(amount='',unit='each',name='',nutrition=null){
  const div=document.createElement('div');div.className='ingredient-row';
  div.innerHTML=`<input type="number" class="ing-amount" aria-label="Ingredient amount" min="0.01" max="10000" step="any" placeholder="Amt" value="${esc(String(amount))}" required>
   <select class="ing-unit" aria-label="Ingredient unit">${ingredientUnitOptions(unit)}</select>
   <input type="text" class="ing-name" aria-label="Ingredient name" placeholder="Ingredient (e.g. olive oil)" maxlength="100" value="${esc(name)}" required>
   <button type="button" class="icon remove-ing-btn" aria-label="Remove ingredient">×</button>
   <details class="ingredient-nutrition">
     <summary>${nutrition?'Ingredient nutrition entered':'Add ingredient nutrition'}</summary>
     <p class="muted">Enter the amount and unit shown on the label or reference. Use the same unit or compatible weight or volume units.</p>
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
 }
 $('#customRecipeProtein').closest('.form-grid').insertAdjacentHTML('afterbegin','<label>Calories per serving (optional)<input id="customRecipeCalories" type="number" min="0" max="9000" step="1" placeholder="Calculate from macros"></label>');
 const recipeNutritionFields=$('#customRecipeProtein').closest('fieldset');
 recipeNutritionFields.querySelector('legend').textContent='Nutrition per serving';
 recipeNutritionFields.querySelector('p').innerHTML='Leave these totals blank to calculate from complete ingredient nutrition. For reference values, see <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">USDA FoodData Central</a>.';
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
    fields.querySelector('summary').textContent=nutrition?'Ingredient nutrition entered':'Add ingredient nutrition';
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
    message='The entered totals will be used. Review them after changing ingredients or servings.';
   }else if(portions.some(portion=>portion.nutrition)){
    const calculated=recipeIngredientNutrition(portions.map(portion=>({...portion,name:portion.name||'Unnamed ingredient'})),$('#customRecipeServings').value);
    if(calculated.macros){
     const {protein,carbs,fat,calories}=calculated.macros;
     message=`Per serving: ${calories} kcal · ${protein} g protein · ${carbs} g carbs · ${fat} g fat. ${nutritionDescription({...calculated,macroSource:'ingredients'})}.`;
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
  $('#customRecipeHeading').textContent=imported?'Review imported recipe':recipe?'Edit recipe':'Add your own recipe';
  const review=$('#customRecipeImportReview');
  review.classList.toggle('hidden',!imported);
  review.textContent=imported?['Check the ingredients and directions before saving.',...imported.warnings].join(' '):'';
  const entered=recipe?.macroSource==='ingredients'?null:recipe?.macros;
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
   addIngredientRow(1,'cup','');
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
