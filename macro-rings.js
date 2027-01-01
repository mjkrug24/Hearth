// A day's calories and macros as rings, with calories the largest. Home and the food log draw the same ones.
import {escapeHTML as esc} from './calendar-model.js';
import {macroCalories,macroNames,mealEffect} from './nutrition.js';

const tidy=value=>Math.round(value*10)/10;
const short=value=>(value<10?tidy(value):Math.round(value)).toLocaleString();

// The arc stops at a full circle; the label says when a target has been passed.
function ring({name,value,goal,unit,calories=false}){
 const share=goal?Math.min(100,Math.max(0,value/goal*100)):0,left=goal?tidy(goal-value):0;
 const label=`${name}: ${tidy(value).toLocaleString()}${goal?` of ${goal.toLocaleString()} ${unit}, ${Math.abs(left).toLocaleString()} ${left<0?'over':'left'}`:` ${unit}, no target`}`;
 const text=calories?`<text x="50" y="${goal?50:55}" class="ring-value">${short(value)}</text><text x="50" y="${goal?67:70}" class="ring-goal">${goal?'of '+goal.toLocaleString():'kcal'}</text>`:`<text x="50" y="59" class="ring-value">${short(value)}g</text>`;
 return `<div class="macro-ring${calories?' calorie-ring':''}" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="45"/>${share?`<circle class="ring-fill" cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="${tidy(share)} 100" transform="rotate(-90 50 50)"/>`:''}${text}</svg>${calories?'':`<span aria-hidden="true">${esc(name)}${goal?`<small>of ${goal.toLocaleString()} g</small>`:''}</span>`}</div>`;
}
export function macroRings({calories,totals,targets}){
 const capital=name=>name[0].toUpperCase()+name.slice(1);
 return `<div class="macro-rings">${ring({name:'Calories',value:calories,goal:targets?macroCalories(targets):null,unit:'kcal',calories:true})}${macroNames.map(name=>ring({name:capital(name),value:totals[name],goal:targets?.[name],unit:'g'})).join('')}</div>`;
}
export const caloriesLeft=(calories,goal)=>`${Math.abs(goal-calories).toLocaleString()} kcal ${calories>goal?'over target':'left'}`;

// A recipe card's small rings: what one serving holds, drawn against a person's day. The pale arc is already eaten, the
// dark arc is this serving, and the gap is what would be left. Without targets only the amounts show.
export function servingRings(macros,day=null,who=''){
 const targets=day?.targets||null,calories=macroCalories(macros);
 const parts=[{name:'Calories',value:calories,goal:targets?macroCalories(targets):0,eaten:day?.calories||0,unit:''},
  ...macroNames.map(name=>({name:name[0].toUpperCase()+name.slice(1),value:macros[name],goal:Number(targets?.[name])||0,eaten:Number(day?.consumed?.[name])||0,unit:'g'}))];
 const arc=(from,share,kind)=>share>0?`<circle class="${kind}" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${tidy(share)} 100" transform="rotate(${tidy(from*3.6-90)} 50 50)"/>`:'';
 const draw=({name,value,goal,eaten,unit})=>{
  const over=goal?Math.round(eaten+value-goal):0,before=goal?Math.min(100,eaten/goal*100):0,share=goal?Math.min(100-before,value/goal*100):0;
  return `<span class="serving-ring${over>0?' over':''}"><svg viewBox="0 0 100 100"><circle class="ring-track" cx="50" cy="50" r="44"/>${over>0?arc(0,100,'ring-fill'):arc(0,before,'ring-eaten')+arc(before,share,'ring-fill')}<text x="50" y="59">${Math.round(value).toLocaleString()}${unit}</text></svg><span>${name}</span>${over>0?`<em>${over.toLocaleString()}${unit&&' '+unit} over</em>`:''}</span>`;
 };
 const amounts=`${calories.toLocaleString()} kcal, ${macroNames.map(name=>`${Math.round(macros[name])} g ${name}`).join(', ')} per serving`;
 const label=amounts+(targets?`. ${who?who+' after':'After'} a serving: ${mealEffect({macros},targets,day.consumed,day.calories)}`:'');
 return `<span class="serving-rings" role="img" aria-label="${esc(label)}">${who?`<b>${esc(who)}</b>`:''}${parts.map(draw).join('')}</span>`;
}
