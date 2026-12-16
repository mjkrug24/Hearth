import {isDateKey,parseDay,dateKey,addDays} from './calendar-model.js';
import {mealSlots,recipeFor} from './household-model.js';

function servingCount(value){
 if(typeof value==='string'&&value.trim())value=Number(value);
 return Number.isFinite(value)&&value>=0&&value<=20&&Number.isInteger(value*4)?value:null;
}

// Household stock is explicitly counted. Personal food logs are never consulted.
// An old cooked meal without a count is available for a first inventory check.
export function remainingLeftovers(meal){
 return meal?.done===true&&!meal.leftoverSourceId?servingCount(meal.leftoverServings):null;
}

export function setLeftoverServings(meal,value,recipes=[]){
 if(meal?.done!==true||meal.leftoverSourceId)throw Error('Choose a cooked batch to count leftovers.');
 const leftoverServings=servingCount(value);
 if(leftoverServings===null)throw Error('Enter 0 to 20 servings in quarter-serving steps.');
 const recipe=meal.recipeSnapshot||recipeFor(meal,recipes);
 return {...meal,kind:'meals',leftoverServings,
  ...(!meal.recipeSnapshot&&recipe?{recipeId:recipe.id,recipeSnapshot:structuredClone(recipe)}:{})};
}

// Save these together against the household revision used for the review.
// The new meal is already cooked, so it does not add grocery or pantry work.
export function planLeftovers(meal,{date,servings,id,recipes=[],mealSlot}){
 const available=remainingLeftovers(meal);
 if(!available)throw Error('Count the leftovers before planning them.');
 const count=servingCount(servings);
 if(count===null||count<1||count>available)throw Error('Choose at least one serving and no more than the available leftovers.');
 if(mealSlot&&!mealSlots.includes(mealSlot))throw Error('Choose a meal slot for the leftovers.');
 if(!isDateKey(date)||date===meal.due&&(!mealSlot||mealSlot===(meal.mealSlot||'dinner'))){
  throw Error('Choose a different meal date or slot.');
 }
 if(typeof id!=='string'||!id||id===meal.id||typeof meal.id!=='string'||!meal.id)throw Error('Could not identify the leftover batch.');
 const source=setLeftoverServings(meal,available-count,recipes);
 if(!source.recipeSnapshot)throw Error('This batch needs a saved recipe before it can be planned again.');
 return [{item:source},{item:{
  id,kind:'meals',name:meal.name,recipeId:source.recipeId??source.recipeSnapshot.id,
  recipeSnapshot:structuredClone(source.recipeSnapshot),servings:count,due:date,
  done:true,leftoverSourceId:meal.id,...(mealSlot?{mealSlot}:{})
 }}];
}

export function removeLeftoverPlan(plan,source,{returnPortions=false}={}){
 if(plan?.done!==true||typeof plan.leftoverSourceId!=='string'||!plan.leftoverSourceId||!plan.id){
  throw Error('Choose a planned leftover meal.');
 }
 const removal={item:plan,remove:true};
 if(!returnPortions)return [removal];
 const available=remainingLeftovers(source),count=servingCount(plan.servings);
 if(source?.id!==plan.leftoverSourceId||available===null||count===null||count<1){
  throw Error('The original cooked batch is unavailable. Review the leftovers before returning portions.');
 }
 return [{item:setLeftoverServings(source,available+count)},removal];
}

// Meal prep: one cooked batch feeds several planned meals.
// Portions link to their batch like planned leftovers, so they add no shopping or cooking work.
export const prepPortions=(batch,meals=[])=>meals.filter(meal=>batch?.id&&meal?.leftoverSourceId===batch.id&&meal.id!==batch.id);
export function reservedServings(batch,meals=[]){
 return prepPortions(batch,meals).reduce((total,meal)=>total+(servingCount(meal.servings)??0),0);
}

// Before cooking, every planned serving not yet reserved is available.
// After cooking, the explicit leftover count decides, as for ordinary leftovers.
export function prepServingsAvailable(batch,meals=[]){
 if(!batch||batch.leftoverSourceId)return null;
 if(batch.done===true)return remainingLeftovers(batch);
 const planned=servingCount(batch.servings);
 return planned===null?null:Math.max(0,planned-reservedServings(batch,meals));
}

export function planPrepPortions(batch,{days,servings,mealSlot,ids,meals=[],recipes=[]}){
 if(!batch?.id||batch.kind!=='meals'||batch.leftoverSourceId)throw Error('Choose a planned meal to prep.');
 const each=servingCount(servings);
 if(each===null||each<0.25)throw Error('Choose at least a quarter serving for each portion.');
 if(!mealSlots.includes(mealSlot))throw Error('Choose a meal slot for the portions.');
 const dates=[...new Set(Array.isArray(days)?days:[])];
 if(!dates.length)throw Error('Choose at least one day for the portions.');
 if(!Array.isArray(ids)||ids.length!==dates.length||ids.some(id=>typeof id!=='string'||!id||id===batch.id)){
  throw Error('Could not identify the new portions.');
 }
 const batchSlot=mealSlots.includes(batch.mealSlot)?batch.mealSlot:'dinner';
 for(const date of dates){
  if(!isDateKey(date))throw Error('Choose valid days for the portions.');
  if(isDateKey(batch.due)&&date<batch.due)throw Error('Portions must be on or after the day the batch is cooked.');
  if(date===batch.due&&mealSlot===batchSlot)throw Error('The batch already fills that meal. Choose a different day or slot.');
 }
 const taken=prepPortions(batch,meals).find(meal=>dates.includes(meal.due)&&(meal.mealSlot||'dinner')===mealSlot);
 if(taken)throw Error(`A portion is already planned for ${mealSlot} on ${taken.due}.`);
 const available=prepServingsAvailable(batch,meals),needed=each*dates.length;
 if(available===null)throw Error(batch.done?'Count the leftovers before planning portions.':'Set the batch servings before planning portions.');
 if(needed>available)throw Error(`These portions need ${needed} servings, but only ${available} ${available===1?'is':'are'} available.`);
 const recipe=batch.recipeSnapshot||recipeFor(batch,recipes);
 if(!recipe)throw Error('This batch needs a saved recipe before it can be prepped.');
 const source=batch.done?setLeftoverServings(batch,available-needed,recipes):batch;
 const portions=dates.map((due,index)=>({
  id:ids[index],kind:'meals',name:batch.name,recipeId:batch.recipeId??recipe.id,recipeSnapshot:structuredClone(recipe),
  servings:each,due,mealSlot,done:true,leftoverSourceId:batch.id
 }));
 return [...(source===batch?[]:[{item:source}]),...portions.map(item=>({item}))];
}

// Edits to a batch must keep its planned portions valid.
export function prepBatchIssue(batch,next,meals=[]){
 const portions=prepPortions(batch,meals);
 if(!portions.length)return '';
 const reserved=reservedServings(batch,meals);
 if(!next)return `Remove the ${portions.length} prepped ${portions.length===1?'portion':'portions'} first, or remove them together.`;
 if((next.recipeId??null)!==(batch.recipeId??null))return 'Remove the prepped portions before changing this recipe.';
 if(!next.done&&servingCount(next.servings)!==null&&next.servings<reserved)return `${reserved} servings are reserved for prepped portions. Plan at least that many.`;
 const first=portions.map(meal=>meal.due).filter(isDateKey).sort()[0];
 if(first&&isDateKey(next.due)&&next.due>first)return `A prepped portion is planned for ${first}. Cook the batch on or before that day.`;
 return '';
}

// Streamlined meal prep: the batch's plan names the days, and its portions follow.
// cookDayServings is what the planned meal itself serves; the batch cooks that plus every portion.
export function mealPrepPlan(batch,{days=[],servings=1,mealSlot='lunch',cookDayServings},meals=[],newId=()=>crypto.randomUUID()){
 if(!batch?.id||batch.leftoverSourceId)throw Error('Choose a planned meal to prep.');
 if(batch.done)throw Error('This batch is already cooked. Plan its leftovers instead.');
 const own=servingCount(cookDayServings);
 if(own===null||own<1)throw Error('Plan at least one serving for the cooking day.');
 const dates=[...new Set(days)].sort(),existing=prepPortions(batch,meals);
 if(!dates.length)return {batch:{...batch,servings:own},changes:existing.map(item=>({item,remove:true}))};
 const each=servingCount(servings);
 if(each===null||each<0.25)throw Error('Choose at least a quarter serving for each portion.');
 if(!mealSlots.includes(mealSlot))throw Error('Choose a meal slot for the portions.');
 const batchSlot=mealSlots.includes(batch.mealSlot)?batch.mealSlot:'dinner';
 for(const date of dates){
  if(!isDateKey(date))throw Error('Choose valid days for the portions.');
  if(isDateKey(batch.due)&&date<batch.due)throw Error('Portions must be on or after the cooking day.');
  if(date===batch.due&&mealSlot===batchSlot)throw Error('The cooking day already has this meal. Choose a different day or slot.');
 }
 const total=own+each*dates.length;
 if(total>20)throw Error(`That is ${total} servings. Plan 20 or fewer in one batch.`);
 const recipe=batch.recipeSnapshot;
 if(!recipe)throw Error('This batch needs a saved recipe before it can be prepped.');
 const kept=new Map(existing.filter(item=>dates.includes(item.due)&&(item.mealSlot||'dinner')===mealSlot).map(item=>[item.due,item]));
 const changes=existing.filter(item=>kept.get(item.due)!==item).map(item=>({item,remove:true}));
 for(const due of dates){
  const current=kept.get(due);
  const portion={...current,id:current?.id||newId(),kind:'meals',name:batch.name,recipeId:batch.recipeId??recipe.id,recipeSnapshot:structuredClone(recipe),
   servings:each,due,mealSlot,done:true,leftoverSourceId:batch.id};
  if(!current||current.servings!==each||current.name!==batch.name||current.recipeId!==portion.recipeId)changes.push({item:portion});
 }
 return {batch:{...batch,servings:total},changes};
}

// What the batch's plan view shows: the portion days, their slot and size, and the cooking-day share.
export function mealPrepSettings(batch,meals=[]){
 const portions=prepPortions(batch,meals);
 if(!portions.length)return null;
 const reserved=reservedServings(batch,meals);
 return {days:portions.map(item=>item.due).sort(),mealSlot:portions[0].mealSlot||'lunch',servings:servingCount(portions[0].servings)??1,
  cookDayServings:Math.max(1,(servingCount(batch.servings)??reserved+1)-reserved)};
}

// Clearing a day removes every meal planned on it. A batch planned that day takes
// its prepped portions and planned leftovers on other days with it, and leftovers
// from an earlier cooked batch go back into that batch's counted servings.
export function clearDayPlan(date,meals=[]){
 const day=meals.filter(meal=>meal?.id&&meal.due===date),removing=new Map(day.map(meal=>[meal.id,meal])),linked=[];
 for(const meal of day)for(const portion of prepPortions(meal,meals)){
  if(!removing.has(portion.id)){removing.set(portion.id,portion);linked.push(portion);}
 }
 const sources=new Map();
 for(const meal of removing.values()){
  const sourceId=meal.leftoverSourceId;
  if(!sourceId||removing.has(sourceId))continue;
  const source=sources.get(sourceId)||meals.find(item=>item?.id===sourceId),available=remainingLeftovers(source),count=servingCount(meal.servings);
  if(available===null||count===null)continue;
  sources.set(sourceId,{...source,leftoverServings:Math.min(20,available+count)});
 }
 return {day,linked,changes:[...[...sources.values()].map(item=>({item})),...[...removing.values()].map(item=>({item,remove:true}))]};
}

// Cooked food keeps 3 to 4 days in the fridge (USDA). Portions planned later than that should be
// frozen on cooking day. Returns those days, in order.
export const fridgeDays=4;
export function freezeDays(cookDay,days){
 if(!isDateKey(cookDay))return [];
 const limit=parseDay(cookDay).getTime()+fridgeDays*864e5+36e5;
 return [...days].filter(day=>isDateKey(day)&&parseDay(day).getTime()>limit).sort();
}

// How to split a cooked batch: the servings left for the cooking day, then one container per
// prepped portion in date order, marked for the freezer when it falls past the fridge window.
export function portionPlan(batch,meals=[]){
 const slots=['breakfast','lunch','dinner'];
 const portions=prepPortions(batch,meals).filter(meal=>!meal.done&&isDateKey(meal.due))
  .sort((a,b)=>a.due.localeCompare(b.due)||slots.indexOf(a.mealSlot||'dinner')-slots.indexOf(b.mealSlot||'dinner'));
 if(!portions.length)return null;
 const freeze=new Set(freezeDays(batch.due,portions.map(meal=>meal.due)));
 const rows=portions.map(meal=>({due:meal.due,slot:meal.mealSlot||'dinner',servings:servingCount(meal.servings)??1,freeze:freeze.has(meal.due)}));
 const reserved=rows.reduce((total,row)=>total+row.servings,0);
 return {cookDay:batch.due,cookSlot:batch.mealSlot||'dinner',keep:Math.max(0,Math.round(((servingCount(batch.servings)??0)-reserved)*100)/100),portions:rows};
}

// Frozen meal prep portions due tomorrow: thaw them in the fridge tonight.
export function thawReminders(meals=[],day){
 if(!isDateKey(day))return [];
 const next=dateKey(addDays(parseDay(day),1));
 return meals.filter(meal=>!meal?.done&&meal?.due===next&&meal.leftoverSourceId).filter(meal=>{
  const batch=meals.find(row=>row?.id===meal.leftoverSourceId);
  return batch&&freezeDays(batch.due,[meal.due]).length===1;
 });
}
