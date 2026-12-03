import {isDateKey} from './calendar-model.js';
export const macroNames=['protein','carbs','fat'];
export const emptyMacros=()=>({protein:0,carbs:0,fat:0});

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

export function macroCalories(macros){
 if(macros.calories!=null&&Number.isFinite(Number(macros.calories)))return Math.round(Number(macros.calories));
 return Math.round(macros.protein*4+macros.carbs*4+macros.fat*9);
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
  return [{...entry,name:entry.name.trim().slice(0,100),macros}];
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
