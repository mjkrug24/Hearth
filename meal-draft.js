import {addDays,dateKey,isDateKey,parseDay} from './calendar-model.js';
import {ingredientBaseAmount,ingredientKey,mealSlots,pantryAvailableOn,recipeFor} from './household-model.js';
import {remainingLeftovers} from './leftovers.js';
import {dayMacros,mealFit} from './nutrition.js';

const limit=(value,min,max)=>Math.min(max,Math.max(min,value));
const epsilon=1e-8;
const effectiveDate=(date,asOf)=>date<asOf?asOf:date;

function requirements(recipe,servings){
 const sizes=new Map();
 const recipeServings=Number(recipe?.servings);
 if(!Number.isFinite(recipeServings)||recipeServings<1||!Array.isArray(recipe.portions))return sizes;
 for(const portion of recipe.portions){
  if(!portion?.name||!portion.unit)continue;
  const amount=ingredientBaseAmount(portion)*servings/recipeServings;
  if(!Number.isFinite(amount)||amount<=0)continue;
  const key=ingredientKey(portion);
  sizes.set(key,(sizes.get(key)||0)+amount);
 }
 return sizes;
}

function stockByIngredient(pantry){
 const stock=new Map();
 for(const item of pantry){
  if(!item?.name||!item.unit)continue;
  const amount=ingredientBaseAmount(item);
  if(!Number.isFinite(amount)||amount<=0)continue;
  const key=ingredientKey(item);
  if(!stock.has(key))stock.set(key,[]);
  stock.get(key).push({name:item.name,amount,expires:isDateKey(item.expires)?item.expires:null});
 }
 for(const lots of stock.values())lots.sort((a,b)=>(a.expires||'9999').localeCompare(b.expires||'9999'));
 return stock;
}

// Each evaluation uses the same stock until a choice is reserved.
function pantryFit(needed,stock,date,soon){
 const used=[];
 const expiring=new Set();
 let covered=0,coverage=0,soonCoverage=0;
 for(const [key,amount] of needed){
  let remaining=amount;
  let expiringAmount=0;
  for(const lot of stock.get(key)||[]){
   if(!pantryAvailableOn(lot,date))continue;
   const take=Math.min(remaining,lot.amount);
   if(take<=0)continue;
   used.push({lot,amount:take});
   remaining-=take;
   if(lot.expires&&lot.expires<=soon){expiring.add(lot.name);expiringAmount+=take;}
   if(remaining<=epsilon)break;
  }
  if(remaining<=epsilon)covered++;
  coverage+=1-limit(remaining/amount,0,1);
  soonCoverage+=limit(expiringAmount/amount,0,1);
 }
 return {used,expiring,covered,coverage:coverage/needed.size||0,soonCoverage:soonCoverage/needed.size||0};
}

function reserve(used){for(const {lot,amount} of used)lot.amount-=amount;}

function macroFit(recipe,targets,consumed){
 try{return mealFit(recipe,targets,consumed);}catch{return null;}
}

function reasonsFor(candidate){
 const {fit,needed,nutrition,favorite}=candidate;
 const reasons=[];
 if(fit.covered===needed.size)reasons.push('All ingredients in the pantry');
 else if(fit.covered)reasons.push(`${fit.covered} of ${needed.size} ingredients in the pantry`);
 if(fit.expiring.size)reasons.push('Uses soon: '+[...fit.expiring].slice(0,2).join(', '));
 if(nutrition?.score>0)reasons.push(nutrition.reason);
 if(favorite)reasons.push('Favorite recipe');
 if(!reasons.length)reasons.push(`${needed.size} ${needed.size===1?'ingredient':'ingredients'} to check`);
 return reasons.slice(0,3);
}

export function draftMeals({startDate,recipes,hidden=[],meals=[],pantry=[],targets=null,logs=[],favorites=[],maxMinutes=Infinity,servings=2,selections={},slots,asOf=startDate,dinnerMinutes}){
 if(!isDateKey(startDate))throw Error('Choose a valid date for the meal plan.');
 const dateList=Array.from({length:3},(_,offset)=>dateKey(addDays(parseDay(startDate),offset)));
 const portions=Number(servings);
 if(!Number.isInteger(portions*4)||portions<1||portions>20)throw Error('Choose 1 to 20 servings in quarter-serving increments.');
 const duration=Number(maxMinutes)>0?Number(maxMinutes):Infinity;
 const stock=stockByIngredient(pantry);
 const usedRecipes=new Set();
 const favoriteRecipes=new Set(favorites.map(String));
 const selectedSlots=Array.isArray(slots)?mealSlots.filter(slot=>slots.includes(slot)):[null];
 const rowKeys=dateList.flatMap(date=>selectedSlots.map(mealSlot=>({date,mealSlot,key:mealSlot?`${date}:${mealSlot}`:date})));
 const occupied=new Map(dateList.map(date=>[date,meals.filter(meal=>meal?.due===date)]));
 const hiddenIds=new Set(hidden);
 const candidates=recipes.flatMap(recipe=>{
  if(hiddenIds.has(recipe?.id))return [];
  const minutes=Number(recipe?.minutes);
  if(recipe?.id==null||!recipe.name||!Number.isFinite(minutes)||minutes<1||minutes>duration)return [];
  const needed=requirements(recipe,portions);
  return needed.size?[{recipe,needed}]:[];
 });

 // Existing plans have priority on the same stock, including on a later draft date.
 for(const date of dateList){
  for(const meal of occupied.get(date)){
   const recipe=recipeFor(meal,recipes);
   if(!recipe)continue;
   usedRecipes.add(String(recipe.id));
   const when=effectiveDate(date,asOf);
   if(!meal.done)reserve(pantryFit(requirements(recipe,Number(meal.servings)),stock,when,when).used);
  }
 }

 const leftovers=new Map(meals.flatMap(meal=>{
  const available=remainingLeftovers(meal);
  if(available<portions||!meal.id)return [];
  const recipe=recipeFor(meal,recipes);
  return recipe?[[meal.id,{meal,recipe,available}]]:[];
 }));
 const openRows=rowKeys.map(row=>({...row,existing:occupied.get(row.date).filter(meal=>!row.mealSlot||(meal.mealSlot||'dinner')===row.mealSlot)}));
 const leftoverFits=({meal},{date,mealSlot})=>mealSlot&&date>=asOf&&
  (date!==meal.due||mealSlot!==(meal.mealSlot||'dinner'));
 const requestedLeftovers=new Map();
 const explicitLeftoverRows=new Set();
 for(const row of openRows){
  const sourceId=selections?.[row.key]?.leftoverSourceId,batch=leftovers.get(sourceId);
  if(row.existing.length||!batch||!leftoverFits(batch,row))continue;
  const reserved=requestedLeftovers.get(sourceId)||0;
  if(reserved+portions<=batch.available){
   requestedLeftovers.set(sourceId,reserved+portions);
   explicitLeftoverRows.add(row.key);
  }
 }

 return openRows.map(({date,mealSlot,key,existing})=>{
  const calendarMinutes=mealSlot==='dinner'?dinnerMinutes?.get(date):undefined;
  const row={date,mealSlot,key,recipe:null,servings:portions,reasons:[],options:[],leftovers:[],...(calendarMinutes!=null?{calendarMinutes}:{})};
  if(existing.length)return {...row,status:'planned',existing};
  const selection=selections?.[key],sourceId=selection?.leftoverSourceId;
  const requested=requestedLeftovers.get(sourceId)||0;
  if(explicitLeftoverRows.has(key))requestedLeftovers.set(sourceId,requested-portions);
  const when=effectiveDate(date,asOf),soon=dateKey(addDays(parseDay(when),7));
  const consumed=dayMacros(logs,date);
  row.leftovers=[...leftovers.values()].filter(batch=>leftoverFits(batch,row)&&
   batch.available-(requestedLeftovers.get(batch.meal.id)||0)>=portions);
  const ranked=candidates.filter(({recipe})=>calendarMinutes==null||Number(recipe.minutes)<=calendarMinutes).map(({recipe,needed})=>{
   const fit=pantryFit(needed,stock,when,soon);
   const nutrition=macroFit(recipe,targets,consumed);
   const favorite=favoriteRecipes.has(String(recipe.id));
   const repeated=Number(usedRecipes.has(String(recipe.id)));
   const score=fit.coverage*2+fit.soonCoverage*1.1+(nutrition?.score||0)*.65+(favorite ? .2 : 0);
   return {recipe,needed,fit,nutrition,favorite,repeated,score};
  }).sort((a,b)=>a.repeated-b.repeated||b.score-a.score||Number(a.recipe.minutes)-Number(b.recipe.minutes)||a.recipe.name.localeCompare(b.recipe.name));
  row.options=ranked.map(({recipe})=>recipe);
  if(selection===null)return {...row,status:'skipped'};
  const selectedLeftovers=row.leftovers.find(batch=>batch.meal.id===sourceId)||(!selection?row.leftovers[0]:undefined);
  if(selectedLeftovers){
   const {meal,recipe}=selectedLeftovers;
   leftovers.set(meal.id,{...selectedLeftovers,available:selectedLeftovers.available-portions});
   usedRecipes.add(String(recipe.id));
   return {...row,status:'suggested',recipe,leftoverSourceId:meal.id,reasons:['Already cooked']};
  }
  const selected=ranked.find(({recipe})=>String(recipe.id)===String(selection))||ranked[0];
  if(!selected)return {...row,status:'unavailable'};
  reserve(selected.fit.used);
  usedRecipes.add(String(selected.recipe.id));
  return {...row,status:'suggested',recipe:selected.recipe,reasons:reasonsFor(selected)};
 });
}
