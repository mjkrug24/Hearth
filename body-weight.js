import {addDays,dateKey,isDateKey,parseDay} from './calendar-model.js';

// Body weight in pounds, one entry per day. Entries keep an id so syncing merges them like food logs.
export const weightLimits={min:50,max:1000};

export function normalizeBodyWeights(value){
 const byDate=new Map();
 for(const entry of Array.isArray(value)?value:[]){
  const weight=Number(entry?.weight);
  if(typeof entry?.id!=='string'||!entry.id||!isDateKey(entry.date)||!Number.isFinite(weight)||weight<weightLimits.min||weight>weightLimits.max)continue;
  const current=byDate.get(entry.date);
  if(!current||String(entry.updatedAt||'')>=String(current.updatedAt||''))byDate.set(entry.date,{id:entry.id,date:entry.date,weight:Math.round(weight*10)/10,...(entry.updatedAt?{updatedAt:String(entry.updatedAt)}:{})});
 }
 return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}

// Records a weight for a day, replacing that day's entry and keeping its id.
export function recordWeight(list,date,weight,{now=new Date(),newId=()=>crypto.randomUUID()}={}){
 const value=Number(weight);
 if(!isDateKey(date))throw Error('Choose a valid date.');
 if(!Number.isFinite(value)||value<weightLimits.min||value>weightLimits.max)throw Error(`Enter a weight between ${weightLimits.min} and ${weightLimits.max} lb.`);
 const entries=normalizeBodyWeights(list),existing=entries.find(entry=>entry.date===date);
 const entry={id:existing?.id||newId(),date,weight:Math.round(value*10)/10,updatedAt:now.toISOString()};
 return normalizeBodyWeights([...entries.filter(row=>row.date!==date),entry]);
}

// The latest weight on or before `end`, and the change since the first entry in the 30 days before it.
export function weightSummary(list,end,days=30){
 const entries=normalizeBodyWeights(list).filter(entry=>entry.date<=end);
 const latest=entries.at(-1);
 if(!latest)return null;
 const since=dateKey(addDays(parseDay(latest.date),-days));
 const recent=entries.filter(entry=>entry.date>=since);
 const from=recent.length>1?recent[0]:null;
 return {latest,from,change:from?Math.round((latest.weight-from.weight)*10)/10:null,recent};
}

const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const short=date=>parseDay(date).toLocaleDateString(undefined,{month:'short',day:'numeric'});
const pounds=weight=>`${weight.toLocaleString(undefined,{maximumFractionDigits:1})} lb`;

// A stat (latest weight and its 30-day change) with a sparkline over the same 30 days and a table
// view. The change is neutral text: whether down is good depends on the person's goal. The line is
// placed by date, so gaps between weigh-ins read as gaps; its range is the data's own, not zero-based.
export function weightTrendHTML(list,end,days=30){
 const summary=weightSummary(list,end,days);
 if(!summary)return '<p class="muted body-weight-empty">Log your weight to see your 30-day trend here.</p>';
 const {latest,from,change,recent}=summary;
 const sign=change>0?'+':change<0?'−':'±';
 const delta=change===null?'':`<p class="body-weight-change">${sign}${pounds(Math.abs(change))} since ${esc(short(from.date))}</p>`;
 let spark='';
 if(recent.length>1){
  const start=addDays(parseDay(latest.date),-days),span=days*864e5;
  const weights=recent.map(entry=>entry.weight),low=Math.min(...weights),high=Math.max(...weights),pad=Math.max((high-low)*.15,.5);
  const points=recent.map(entry=>({x:Math.round((parseDay(entry.date)-start)/span*1000)/10,y:Math.round((1-(entry.weight-low+pad)/(high-low+pad*2))*1000)/10,weight:pounds(entry.weight),date:short(entry.date)}));
  const end=points.at(-1);
  spark=`<div class="body-weight-spark" role="img" aria-label="${esc(`Body weight over the last ${days} days: ${points[0].weight} on ${points[0].date} to ${end.weight} on ${end.date}, ${recent.length} weigh-ins`)}" data-points="${esc(JSON.stringify(points))}">`+
   `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.map(point=>`${point.x},${point.y}`).join(' ')}" vector-effect="non-scaling-stroke"/></svg>`+
   `<span class="body-weight-dot" style="left:${end.x}%;top:${end.y}%"></span><span class="body-weight-hover" hidden></span><div class="body-weight-tip" hidden><strong></strong><span></span></div></div>`+
   `<div class="body-weight-axis" aria-hidden="true"><span>${esc(short(dateKey(start)))}</span><span>${esc(short(latest.date))}</span></div>`;
 }
 const rows=[...recent].reverse().map(entry=>`<tr><th scope="row">${esc(parseDay(entry.date).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))}</th><td>${esc(pounds(entry.weight))}</td><td><button type="button" class="text-button" data-delete-weight="${esc(entry.id)}" aria-label="Delete weight for ${esc(short(entry.date))}">Delete</button></td></tr>`).join('');
 return `<div class="body-weight-stat"><p class="body-weight-latest"><strong>${esc(pounds(latest.weight))}</strong><span>${esc(short(latest.date))}</span></p>${delta}</div>${spark}`+
  `<details class="column-chart-table"><summary>Show as table</summary><table><thead><tr><th scope="col">Day</th><th scope="col">Weight</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></details>`;
}

// Hover: a marker and readout follow the nearest weigh-in, so the pointer only has to be close.
// The readout sits beside the point, inside the line's own band, so it never covers the stat above.
export function installWeightTrend(root){
 root.addEventListener('pointermove',event=>{
  const spark=event.target.closest?.('.body-weight-spark');if(!spark)return;
  const points=JSON.parse(spark.dataset.points||'[]'),box=spark.getBoundingClientRect(),x=(event.clientX-box.left)/box.width*100;
  const point=points.reduce((best,next)=>Math.abs(next.x-x)<Math.abs(best.x-x)?next:best,points[0]);if(!point)return;
  const marker=spark.querySelector('.body-weight-hover'),tip=spark.querySelector('.body-weight-tip');
  marker.style.left=point.x+'%';marker.style.top=point.y+'%';marker.hidden=false;
  tip.querySelector('strong').textContent=point.weight;tip.querySelector('span').textContent=point.date;tip.hidden=false;
  const px=point.x/100*box.width,py=point.y/100*box.height,right=px+12,left=px-12-tip.offsetWidth;
  tip.style.left=(right+tip.offsetWidth<=box.width||left<0?Math.min(right,box.width-tip.offsetWidth):left)+'px';
  tip.style.top=Math.min(Math.max(py-tip.offsetHeight/2,-tip.offsetHeight/2),box.height-tip.offsetHeight/2)+'px';
 });
 root.addEventListener('pointerleave',()=>{for(const element of root.querySelectorAll('.body-weight-hover,.body-weight-tip'))element.hidden=true;},true);
}
