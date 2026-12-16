import {addDays,dateKey,parseDay,escapeHTML as esc} from './calendar-model.js';
import {dayCalories,dayMacros} from './nutrition.js';

// Calories and protein for each of the `days` days ending on `end`, from the food log.
export function recentDays(logs,end,days=7){
 const last=parseDay(end),list=Array.isArray(logs)?logs:[];
 return Array.from({length:days},(_,index)=>{
  const date=dateKey(addDays(last,index-days+1));
  return {date,calories:dayCalories(list,date),protein:Math.round(dayMacros(list,date).protein)};
 });
}

// A column scale with headroom above the tallest column or the target, rounded to a clean step.
export function chartMax(values,target=0){
 const top=Math.max(target||0,...values)*1.1;
 if(!(top>0))return 0;
 const step=10**Math.floor(Math.log10(top))/2;
 return Math.ceil(top/step)*step;
}

const number=value=>Math.round(value).toLocaleString();
const dayLabel=(date,options)=>parseDay(date).toLocaleDateString(undefined,options);

// One series (calories), so one colour and no legend: a dashed target line carries its name and
// number, the selected day carries its value, and every value is in the tooltip and the table view.
export function weekChartHTML(days,{selected,target}){
 if(!days.some(day=>day.calories>0))return '';
 const max=chartMax(days.map(day=>day.calories),target),height=value=>max?Math.min(100,value/max*100):0;
 const describe=day=>`${dayLabel(day.date,{weekday:'long',month:'short',day:'numeric'})}: ${number(day.calories)} kcal, ${day.protein} g protein`;
 const columns=days.map(day=>`<div class="week-chart-col${day.date===selected?' is-selected':''}" tabindex="0" role="img" aria-label="${esc(describe(day))}" data-kcal="${number(day.calories)} kcal" data-detail="${esc(dayLabel(day.date,{weekday:'short',month:'short',day:'numeric'})+' · '+day.protein+' g protein')}">${day.date===selected&&day.calories>0?`<span class="week-chart-value" style="bottom:${height(day.calories)}%">${number(day.calories)}</span>`:''}<span class="week-chart-bar" style="height:${height(day.calories)}%"></span></div>`).join('');
 const targetLine=target?`<div class="week-chart-target" style="bottom:${height(target)}%"><span>Target ${number(target)}</span></div>`:'';
 const axis=days.map(day=>`<span${day.date===selected?' class="is-selected"':''}>${esc(dayLabel(day.date,{weekday:'short'}))}</span>`).join('');
 const rows=days.map(day=>`<tr><th scope="row">${esc(dayLabel(day.date,{weekday:'short',month:'short',day:'numeric'}))}</th><td>${number(day.calories)}</td><td>${day.protein}</td></tr>`).join('');
 return `<figure class="week-chart"><figcaption><strong>Last 7 days</strong><span>Calories per day</span></figcaption>`+
  `<div class="week-chart-plot">${targetLine}${columns}<div class="week-chart-tip" hidden><strong></strong><span></span></div></div>`+
  `<div class="week-chart-axis" aria-hidden="true">${axis}</div>`+
  `<details class="week-chart-table"><summary>Show as table</summary><table><thead><tr><th scope="col">Day</th><th scope="col">Calories</th><th scope="col">Protein (g)</th></tr></thead><tbody>${rows}</tbody></table></details></figure>`;
}

// Hover and keyboard focus show the same tooltip; the column slot is the hit target, not just the bar.
// The tooltip sits beside the column, inside the plot, so it never covers the bar or the caption.
export function installWeekChartTips(root){
 const show=column=>{
  const tip=root.querySelector('.week-chart-tip');if(!tip)return;
  tip.querySelector('strong').textContent=column.dataset.kcal;tip.querySelector('span').textContent=column.dataset.detail;
  tip.hidden=false;
  const plot=column.parentElement.getBoundingClientRect(),box=column.getBoundingClientRect();
  const right=box.right-plot.left+6,left=box.left-plot.left-tip.offsetWidth-6;
  tip.style.left=(right+tip.offsetWidth<=plot.width||left<0?Math.min(right,plot.width-tip.offsetWidth):left)+'px';
 };
 const hide=()=>{const tip=root.querySelector('.week-chart-tip');if(tip)tip.hidden=true;};
 root.addEventListener('pointerover',event=>{const column=event.target.closest?.('.week-chart-col');if(column)show(column);});
 root.addEventListener('pointerleave',hide);
 root.addEventListener('focusin',event=>{const column=event.target.closest?.('.week-chart-col');if(column)show(column);});
 root.addEventListener('focusout',hide);
}
