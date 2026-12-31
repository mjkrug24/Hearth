import {isDateKey} from './calendar-model.js';
import {basicNutrition} from './food-nutrition.js';
export const macroNames=['protein','carbs','fat'];
export const emptyMacros=()=>({protein:0,carbs:0,fat:0});
const massUnits=new Map([['g',1],['kg',1000],['oz',28.349523125],['lb',453.59237]]);
const volumeUnits=new Map([['ml',1],['l',1000],['tsp',4.92892159375],['tbsp',14.78676478125],['cup',236.5882365],['pint',473.176473],['quart',946.352946],['half gallon',1892.705892],['gallon',3785.411784],['fl oz',29.5735295625],['pinch',.308057599609]]);
export function ingredientMeasure(unit){
 const name=String(unit||'each').trim().toLowerCase()||'each';
 if(massUnits.has(name))return {unit:'g',factor:massUnits.get(name)};
 if(volumeUnits.has(name))return {unit:'ml',factor:volumeUnits.get(name)};
 if(name==='dozen')return {unit:'each',factor:12};
 return {unit:name,factor:1};
}
// Grams in a cup of foods that recipes measure by volume but stores sell by weight, or the reverse, so
// 10 oz of spinach counts toward 2 cups. Values are typical kitchen measures (chopped, shredded or
// dry as recipes use them). A name takes its longest listed ending, so cream cheese is not cheese;
// foods not listed keep weight and volume apart.
const gramsPerCup=new Map(Object.entries({
 spinach:30,'baby spinach':30,kale:67,lettuce:47,romaine:47,arugula:20,cabbage:89,broccoli:91,cauliflower:107,carrot:128,celery:101,mushroom:70,
 pea:134,corn:145,'green bean':100,'bell pepper':149,onion:160,'green onion':100,tomato:180,'cherry tomato':149,cucumber:119,zucchini:124,
 potato:150,'sweet potato':133,avocado:150,blueberry:148,strawberry:152,raspberry:123,grape:151,apple:125,banana:150,
 cheese:113,cheddar:113,mozzarella:112,parmesan:100,'parmesan cheese':100,feta:150,'feta cheese':150,'cream cheese':232,'cottage cheese':226,ricotta:246,'ricotta cheese':246,
 yogurt:245,'greek yogurt':227,'sour cream':230,milk:245,cream:240,'ice cream':132,butter:227,'peanut butter':258,
 rice:185,'brown rice':190,quinoa:170,oat:81,oatmeal:81,flour:125,sugar:200,'brown sugar':213,'powdered sugar':120,lentil:192,'black bean':172,bean:177,chickpea:164,
 pasta:100,macaroni:105,penne:100,almond:143,walnut:117,pecan:109,cashew:137,peanut:146,'chocolate chip':170,raisin:145,
 salt:292,jam:320,jelly:320,preserve:320,ketchup:240,breadcrumb:108,basil:24,cilantro:16,parsley:60,
 honey:340,'maple syrup':315,salsa:260,hummus:246,mayonnaise:220,broth:240,stock:240,oil:218,water:237,juice:248,
}));
export const singularWord=word=>/ies$/.test(word)?word.slice(0,-3)+'y':/(oes|ches|shes|xes|sses)$/.test(word)?word.slice(0,-2):/[^su]s$/.test(word)?word.slice(0,-1):word;
// The entry for the longest listed ending of a food's name: "whole wheat bread" finds bread.
export function byFoodEnding(entries,name){
 const words=String(name||'').toLowerCase().replace(/\([^)]*\)?|,.*$/g,' ').replace(/[^a-z\s-]/g,' ').trim().split(/\s+/).filter(Boolean);
 for(let start=0;start<words.length;start++){
  const tail=words.slice(start),last=tail.pop();
  for(const word of new Set([last,singularWord(last)])){const found=entries.get([...tail,word].join(' '));if(found)return found;}
 }
 return null;
}
export const cupWeight=name=>byFoodEnding(gramsPerCup,name);
// Grams in one piece of foods that are counted in the kitchen but may be measured in a recipe, or the
// reverse, so 5 lb of potatoes covers "2 potatoes" and one tomato covers "4 slices". Typical medium sizes.
const produce=(each,more)=>({each,...more});
const pieceWeights=new Map(Object.entries({
 tomato:produce(123,{slice:20}),'cherry tomato':produce(17),'grape tomato':produce(8),onion:produce(110,{slice:14}),'green onion':produce(15,{bunch:100}),shallot:produce(30),
 potato:produce(173),'sweet potato':produce(130),carrot:produce(61),celery:produce(40,{stalk:40,bunch:450}),'bell pepper':produce(119,{slice:10}),
 cucumber:produce(300,{slice:7}),zucchini:produce(196),avocado:produce(150),apple:produce(182),banana:produce(118),peach:produce(150),
 lettuce:produce(360,{head:360,leaf:15}),romaine:produce(360,{head:360,leaf:15}),cabbage:produce(900,{head:900}),broccoli:produce(350,{head:350}),cauliflower:produce(588,{head:588}),
 garlic:{each:36,head:36,clove:3},mushroom:produce(18),
 bread:{slice:28,loaf:560},cheese:{slice:21},provolone:{slice:21},cheddar:{slice:21},mozzarella:{slice:21},swiss:{slice:21},
 butter:{stick:113},bacon:{slice:28},ham:{slice:28},'deli turkey':{slice:28},
}));
export const pieceWeight=(name,unit)=>byFoodEnding(pieceWeights,name)?.[unit]||null;
// Imported recipes often leave the measure in the name: 8 each of "slices tomatoes" is 8 slices of tomatoes.
const leadingMeasure=/^(slices?|pints?|quarts?|gallons?|cans|jars|heads?|bunch(?:es)?|sticks)\s+(?:of\s+)?(?=\S)/i;
export function tidyFood(name,unit='each'){
 let text=String(name??'').replace(/\s*\([^)]*\)?/g,' ').replace(/\s+/g,' ').trim(),measure=String(unit||'each').trim();
 if(measure.toLowerCase()==='each'){
  const leading=text.match(leadingMeasure);
  if(leading){measure=leading[1].toLowerCase().replace(/^bunches$/,'bunch').replace(/([^s])s$/,'$1');text=text.slice(leading[0].length);}
  else if(/^garlic cloves?\b/i.test(text)){measure='clove';text='garlic';}
  else if(/\blettuce leaves$/i.test(text)){measure='leaf';text=text.replace(/\s+leaves$/i,'');}
 }
 return {name:text||String(name??'').trim(),unit:measure};
}
// Like ingredientMeasure, but a food with a known cup weight measures volume in grams too, so its
// stock and recipe amounts compare whichever way each was entered.
export function foodMeasure(name,unit){
 const food=tidyFood(name,unit),measure=ingredientMeasure(food.unit),grams=measure.unit==='ml'?cupWeight(food.name):null;
 if(grams)return {unit:'g',factor:measure.factor*grams/volumeUnits.get('cup')};
 const piece=['g','ml'].includes(measure.unit)?null:pieceWeight(food.name,measure.unit);
 return piece?{unit:'g',factor:measure.factor*piece}:measure;
}
export const ingredientUnits=['each','slice','loaf','serving','pack','bag','box','bottle','carton','can','lb','oz','g','kg','ml','l','cup','tbsp','tsp','fl oz','pint','quart','half gallon','gallon','dozen','head','clove','fillet','pinch'];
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

// A recipe total is reliable only when every quantity has a compatible nutrition basis: the ingredient's own label,
// or the built-in values for a basic food.
export function recipeIngredientNutrition(portions,servings){
 const values={...emptyMacros(),calories:0},issues=[],missing=[];
 let documentedCalories=0;
 for(const portion of portions){
  const basis=normalizeIngredientNutrition(portion.nutrition)||basicNutrition(portion.name,portion.unit);
  if(!basis){missing.push(portion.name);issues.push(`${portion.name}: enter ingredient nutrition.`);continue;}
  const factor=nutritionFactor(portion,basis);
  if(factor==null){missing.push(portion.name);issues.push(`${portion.name}: ${portion.unit} and ${basis.unit} need matching units or a measured conversion.`);continue;}
  for(const name of macroNames)values[name]+=basis.macros[name]*factor;
  values.calories+=(basis.macros.calories??calculatedCalories(basis.macros))*factor;
  if(basis.macros.calories!=null)documentedCalories++;
 }
 const count=Number(servings);
 if(!portions.length||!Number.isFinite(count)||count<1)return {macros:null,issues};
 const perServing=Object.fromEntries(Object.entries(values).map(([name,amount])=>[name,amount/count]));
 if(issues.length){
  // Most ingredients known: offer their total as an estimate that names what it leaves out.
  if(missing.length*2>portions.length)return {macros:null,issues};
  try{return {macros:null,issues,estimate:{macros:normalizeMacros(perServing),missing}};}catch{return {macros:null,issues};}
 }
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
 if(record.macroMissing?.length)return 'Estimate without '+record.macroMissing.join(', ');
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
 const reason=strongest?`${Math.round(values[strongest])} g ${strongest} of ${Math.round(remaining[strongest])} g left`:'Daily targets reached';
 return {score,reason};
}

// What a serving would leave of someone's day: "820 kcal, 62 g protein, 110 g carbs left · 5 g fat over".
export function mealEffect(recipe,targets,consumed,calories){
 if(!recipe?.macros||!targets)return '';
 const serving=recipeMacros(recipe),left=[],over=[];
 const add=(amount,unit)=>{const value=Math.round(amount);(value<0?over:left).push(`${Math.abs(value).toLocaleString('en-US')} ${unit}`);};
 add(macroCalories(targets)-calories-macroCalories(serving),'kcal');
 for(const name of macroNames)add(Number(targets[name])-Number(consumed[name]||0)-serving[name],'g '+name);
 return [left.length?left.join(', ')+' left':'',over.length?over.join(', ')+' over':''].filter(Boolean).join(' · ');
}

// One fit for everyone sharing a meal: the average score, so a recipe that suits both people comes first.
export function sharedMealFit(recipe,days){
 const fits=days.flatMap(day=>{const fit=mealFit(recipe,day.targets,day.consumed);return fit?[{...fit,label:day.label}]:[];});
 return fits.length?{score:fits.reduce((sum,fit)=>sum+fit.score,0)/fits.length,reason:fits.length===1?fits[0].reason:'',fits}:null;
}
