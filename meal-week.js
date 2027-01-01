import {addDays,dateKey,parseDay} from './calendar-model.js';
import {mealSlots} from './household-model.js';
import {macroCalories,normalizeMacros} from './nutrition.js';

const slotOf=meal=>mealSlots.includes(meal?.mealSlot)?meal.mealSlot:'dinner';

// Repeat last week: copy the seven days before weekStart forward a week as uncooked
// meals. Meal-prep portions and planned leftovers follow their copied batch. Slots
// that already have a meal are left alone, and so are leftovers from older batches
// and days before `from` (today), so a week repeated midweek adds no overdue meals.
export function repeatWeekPlan(weekStart,meals=[],{from='',newId=()=>crypto.randomUUID()}={}){
 const start=parseDay(weekStart),days=new Map(Array.from({length:7},(_,i)=>[dateKey(addDays(start,i-7)),dateKey(addDays(start,i))]));
 const taken=new Set(meals.filter(meal=>meal?.due).map(meal=>meal.due+'|'+slotOf(meal)));
 const source=meals.filter(meal=>meal?.id&&days.has(meal.due))
  .sort((a,b)=>Number(!!a.leftoverSourceId)-Number(!!b.leftoverSourceId)||a.due.localeCompare(b.due)||mealSlots.indexOf(slotOf(a))-mealSlots.indexOf(slotOf(b)));
 const ids=new Map(),copies=[];let conflicts=0,past=0;
 for(const meal of source){
  const due=days.get(meal.due),mealSlot=slotOf(meal),key=due+'|'+mealSlot,leftoverSourceId=meal.leftoverSourceId?ids.get(meal.leftoverSourceId):null;
  if(meal.leftoverSourceId&&!leftoverSourceId)continue;
  if(due<from){past++;continue;}
  if(taken.has(key)){conflicts++;continue;}
  const id=newId();ids.set(meal.id,id);taken.add(key);
  copies.push({id,kind:'meals',name:meal.name,...(meal.recipeId!=null?{recipeId:meal.recipeId}:{}),
   ...(meal.recipeSnapshot?{recipeSnapshot:structuredClone(meal.recipeSnapshot)}:{}),servings:meal.servings,due,mealSlot,
   done:!!leftoverSourceId,...(leftoverSourceId?{leftoverSourceId}:{})});
 }
 return {meals:copies,conflicts,past};
}

// A day's planned food, one serving of each meal: calories and protein from the meals whose
// recipe has nutrition, and how many meals that covers, so a partial total can say so.
export function dayNutrition(meals,recipeOf){
 let calories=0,protein=0,counted=0;
 for(const meal of meals){
  const macros=recipeOf(meal)?.macros;
  if(!macros)continue;
  try{const values=normalizeMacros(macros);calories+=macroCalories(values);protein+=values.protein;counted++;}catch{/* skip a recipe with invalid nutrition */}
 }
 return {calories:Math.round(calories),protein:Math.round(protein),counted,total:meals.length};
}

// Who still has which of a day's planned meals to eat. Each person has one meal per slot (so two lunches aren't both
// counted for everyone), a meal goes no further than its servings, and the biggest meals are shared out first. Logging
// one of a slot's meals settles that slot. People who don't `eat` from the plan, like a toddler without targets, get none.
export function plannedPortions({meals,people,slotOf}){
 const plans=people.map(()=>[]);
 for(const slot of new Set(meals.map(slotOf))){
  const own=meals.filter(meal=>slotOf(meal)===slot),fed=people.map(({logged})=>own.some(meal=>logged.has(meal.id)));
  const left=own.map(meal=>({meal,servings:(Number(meal.servings)>0?Number(meal.servings):Infinity)-people.filter(({logged})=>logged.has(meal.id)).length}));
  for(const row of left.sort((a,b)=>b.servings-a.servings))people.forEach((person,index)=>{
   if(!person.eats||fed[index]||row.servings<1)return;
   fed[index]=true;row.servings--;plans[index].push(row.meal);
  });
 }
 return plans;
}

// The week's planned nutrition: one serving of each planned meal, averaged over the days that
// have meals with nutrition. Null when nothing in the week has nutrition.
export function weekNutrition(weeks,recipeOf){
 const days=weeks.map(meals=>dayNutrition(meals,recipeOf)).filter(day=>day.counted);
 if(!days.length)return null;
 const average=key=>Math.round(days.reduce((total,day)=>total+day[key],0)/days.length);
 return {days:days.length,calories:average('calories'),protein:average('protein')};
}
