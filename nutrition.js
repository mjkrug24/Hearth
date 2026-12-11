import {isDateKey} from './calendar-model.js';
export const macroNames=['protein','carbs','fat'];
export const emptyMacros=()=>({protein:0,carbs:0,fat:0});
const massUnits=new Map([['g',1],['kg',1000],['oz',28.349523125],['lb',453.59237]]);
const volumeUnits=new Map([['ml',1],['l',1000],['tsp',4.92892159375],['tbsp',14.78676478125],['cup',236.5882365]]);
export function ingredientMeasure(unit){
 const name=String(unit||'each').trim().toLowerCase()||'each';
 if(massUnits.has(name))return {unit:'g',factor:massUnits.get(name)};
 if(volumeUnits.has(name))return {unit:'ml',factor:volumeUnits.get(name)};
 return {unit:name,factor:1};
}
export const ingredientUnits=['each','slice','loaf','serving','pack','bag','box','bottle','carton','can','lb','oz','g','kg','ml','l','cup','tbsp','tsp','clove','fillet','pinch'];
const macroSources=new Map([
 ['label','Package label'],['reference','Reference values'],['ingredients','Calculated from ingredient data'],
 ['estimate','Estimated nutrition'],['entered','Entered values']
]);
const calorieSources=new Set(['mixed','calculated']);

export function normalizeMacros(value,{optional=false,max=1000}={}){
 if(optional&&(!value||macroNames.every(name=>value[name]===''||value[name]==null)&&(value.calories===''||value.calories==null)))return null;
 if(!value||typeof value!=='object')throw new Error('Enter protein, carbs, and fat in grams.');
 const result={};
 for(const name of macroNames){
  if(value[name]===''||value[name]==null)throw new Error('Enter protein, carbs, and fat in grams.');
  const amount=Number(value[name]);
  if(!Number.isFinite(amount)||amount<0||amount>max)throw new Error(`Each macro must be between 0 and ${max.toLocaleString('en-US')} g.`);
  result[name]=Math.round(amount*10)/10;
 }
 if(value.calories!==''&&value.calories!=null){const calories=Number(value.calories);if(!Number.isFinite(calories)||calories<0||calories>max*9)throw new Error('Enter a valid calorie amount.');result.calories=Math.round(calories);}
 return result;
}

export function recipeMacros(recipe,servings=1){
 if(!recipe?.macros)return null;
 const values=normalizeMacros(recipe.macros);
 const count=Number(servings);
 if(!Number.isFinite(count)||count<=0||count>20)throw new Error('Choose between 0 and 20 servings.');
 return {...Object.fromEntries(macroNames.map(name=>[name,Math.round(values[name]*count*10)/10])),...(values.calories!=null?{calories:Math.round(values.calories*count)}:{})};
}

export function normalizeIngredientNutrition(value){
 if(value==null)return null;
 const macros=normalizeMacros(value.macros,{optional:true});
 if(!macros&&(value.amount==null||value.amount==='')&&!String(value.reference??'').trim())return null;
 const amount=Number(value.amount),unit=value.unit;
 if(!Number.isFinite(amount)||amount<=0||amount>100000||!ingredientUnits.includes(unit))throw new Error('Enter a valid nutrition basis amount and unit.');
 if(!macros)throw new Error('Enter protein, carbs, and fat for the nutrition basis. Use 0 for a known zero.');
 return {amount,unit,macros,source:value.source==='reference'?'reference':'label',reference:String(value.reference??'').trim().slice(0,120)};
}

function nutritionFactor(portion,basis){
 const amount=Number(portion.amount);
 if(!Number.isFinite(amount)||amount<=0)return null;
 const portionMeasure=ingredientMeasure(portion.unit),basisMeasure=ingredientMeasure(basis.unit);
 return portionMeasure.unit===basisMeasure.unit?amount*portionMeasure.factor/(basis.amount*basisMeasure.factor):null;
}

const calculatedCalories=macros=>macros.protein*4+macros.carbs*4+macros.fat*9;

// A recipe total is reliable only when every quantity has a compatible nutrition basis.
export function recipeIngredientNutrition(portions,servings){
 const values={...emptyMacros(),calories:0},issues=[];
 let documentedCalories=0;
 for(const portion of portions){
  const basis=normalizeIngredientNutrition(portion.nutrition);
  if(!basis){issues.push(`${portion.name}: enter ingredient nutrition.`);continue;}
  const factor=nutritionFactor(portion,basis);
  if(factor==null){issues.push(`${portion.name}: ${portion.unit} and ${basis.unit} need matching units or a measured conversion.`);continue;}
  for(const name of macroNames)values[name]+=basis.macros[name]*factor;
  values.calories+=(basis.macros.calories??calculatedCalories(basis.macros))*factor;
  if(basis.macros.calories!=null)documentedCalories++;
 }
 const count=Number(servings);
 if(!portions.length||issues.length||!Number.isFinite(count)||count<1)return {macros:null,issues};
 const perServing=Object.fromEntries(Object.entries(values).map(([name,amount])=>[name,amount/count]));
 try{
  return {macros:normalizeMacros(perServing),issues,...(documentedCalories===portions.length?{}:{calorieSource:documentedCalories?'mixed':'calculated'})};
 }catch{
  return {macros:null,issues:['Nutrition totals exceed the supported range. Check the ingredient amounts and units.']};
 }
}

export function nutritionProvenance(record){
 return {
  ...(macroSources.has(record?.macroSource)?{macroSource:record.macroSource}:{}),
  ...(calorieSources.has(record?.calorieSource)?{calorieSource:record.calorieSource}:{})
 };
}

export function nutritionDescription(record){
 if(!record?.macros)return record?.macroSource==='review'?'Ingredient nutrition needs review':'Nutrition not entered';
 const source=macroSources.get(record.macroSource)||'Nutrition source unspecified';
 if(record.calorieSource==='mixed')return `${source} · Some calories estimated`;
 if(record.calorieSource==='calculated'||record.macros.calories==null)return `${source} · Calories estimated from macros`;
 return source;
}

export function macroCalories(macros){
 if(macros.calories!=null&&Number.isFinite(Number(macros.calories)))return Math.round(Number(macros.calories));
 return Math.round(calculatedCalories(macros));
}

export function dayCalories(logs,date){return logs.filter(entry=>entry.date===date).reduce((sum,entry)=>sum+macroCalories(entry.macros),0);}

export function dayMacros(logs,date){
 return (Array.isArray(logs)?logs:[]).filter(entry=>entry?.date===date).reduce((total,entry)=>{
  for(const name of macroNames){const amount=Number(entry.macros?.[name]);if(Number.isFinite(amount)&&amount>=0)total[name]+=amount;}
  return total;
 },emptyMacros());
}

export function normalizeMacroLogs(value){
 if(!Array.isArray(value))return [];
 return value.flatMap(entry=>{try{
  if(!entry||typeof entry.id!=='string'||!entry.id||!isDateKey(entry.date)||typeof entry.name!=='string'||!entry.name.trim())return [];
  const macros=normalizeMacros(entry.macros,{max:20000});
  const {macroSource,calorieSource,...rest}=entry;
  return [{...rest,...nutritionProvenance({macroSource,calorieSource}),name:entry.name.trim().slice(0,100),macros}];
 }catch{return [];}});
}

export function remainingMacros(targets,consumed){
 return Object.fromEntries(macroNames.map(name=>[name,Math.max(0,Number(targets[name])-Number(consumed[name]||0))]));
}

export function mealFit(recipe,targets,consumed){
 if(!recipe?.macros||!targets)return null;
 const values=recipeMacros(recipe),remaining=remainingMacros(targets,consumed);
 const unmet=macroNames.some(name=>remaining[name]>0);
 if(!unmet)return {score:0,reason:'Daily targets reached'};
 let score=0;
 for(const name of macroNames){
  const target=Math.max(1,Number(targets[name]));
  score+=Math.min(values[name],remaining[name])/target;
  score-=Math.max(0,values[name]-remaining[name])/target*1.75;
 }
 const strongest=macroNames.filter(name=>remaining[name]>0).sort((a,b)=>(values[b]/Math.max(1,targets[b]))-(values[a]/Math.max(1,targets[a])))[0];
 const reason=strongest?`${Math.round(values[strongest])} g ${strongest} toward your remaining ${Math.round(remaining[strongest])} g`:'Daily targets reached';
 return {score,reason};
}
