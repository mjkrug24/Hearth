import {addDays,dateKey,parseDay} from './calendar-model.js';
import {dayCalories,dayMacros} from './nutrition.js';
import {columnChartHTML} from './column-chart.js';
export {chartMax} from './column-chart.js';

// Calories and protein for each of the `days` days ending on `end`, from the food log.
export function recentDays(logs,end,days=7){
 const last=parseDay(end),list=Array.isArray(logs)?logs:[];
 return Array.from({length:days},(_,index)=>{
  const date=dateKey(addDays(last,index-days+1));
  return {date,calories:dayCalories(list,date),protein:Math.round(dayMacros(list,date).protein)};
 });
}

const number=value=>Math.round(value).toLocaleString();
const dayLabel=(date,options)=>parseDay(date).toLocaleDateString(undefined,options);

// Calories for the last 7 days against the calorie target, with protein in the tooltip and table.
export function weekChartHTML(days,{selected,target}){
 if(!days.some(day=>day.calories>0))return '';
 return columnChartHTML({
  title:'Last 7 days',subtitle:'Calories per day',target,targetLabel:target?`Target ${number(target)}`:'',
  columns:days.map(day=>({axis:dayLabel(day.date,{weekday:'short'}),value:day.calories,mark:number(day.calories),tip:`${number(day.calories)} kcal`,
   detail:`${dayLabel(day.date,{weekday:'short',month:'short',day:'numeric'})} · ${day.protein} g protein`,
   aria:`${dayLabel(day.date,{weekday:'long',month:'short',day:'numeric'})}: ${number(day.calories)} kcal, ${day.protein} g protein`,selected:day.date===selected})),
  table:{head:['Day','Calories','Protein (g)'],rows:days.map(day=>[dayLabel(day.date,{weekday:'short',month:'short',day:'numeric'}),number(day.calories),String(day.protein)])}
 });
}
