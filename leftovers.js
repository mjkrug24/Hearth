import {isDateKey} from './calendar-model.js';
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
