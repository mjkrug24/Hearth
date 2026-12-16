import {escapeHTML as esc} from './calendar-model.js';
import {addDay,dayKey,exerciseHistory,exerciseKey,exerciseName,getExercise,sessionSets} from './workout-model.js';
import {columnChartHTML,installColumnChartTips} from './column-chart.js';

const dateText=(date,options)=>new Date(`${date}T12:00:00`).toLocaleDateString(undefined,options);
const shortDate=date=>dateText(date,{month:'short',day:'numeric'});
const fullDate=date=>dateText(date,{weekday:'long',month:'short',day:'numeric'});
const count=(number,unit)=>`${number} ${unit}${number===1?'':'s'}`;

export function trainingFrequency(sessions,today){
 const dates=new Set(sessions.map(session=>session.date).filter(date=>date<=today));
 const weekday=new Date(`${today}T12:00:00`).getDay();
 const monday=addDay(today,-((weekday+6)%7));
 return [-21,-14,-7,0].map(offset=>{
  const start=addDay(monday,offset);
  const days=Array.from({length:7},(_,index)=>addDay(start,index));
  return {start,days:days.filter(day=>dates.has(day)).length};
 });
}

export function exerciseHighlights(sessions,key,today){
 const matching=sessions.filter(session=>session.date<=today).flatMap(session=>session.entries.filter(entry=>exerciseKey(entry)===key).map(entry=>({date:session.date,entry})));
 if(!matching.length)return null;
 const first=matching[0].entry,timed=(getExercise(first.exerciseId)?.measure||first.measure)==='seconds';
 const byDate=new Map();
 for(const {date,entry} of matching){
  if(!byDate.has(date))byDate.set(date,[]);
  for(const set of entry.sets)byDate.get(date).push(set);
 }
 const sets=[...byDate.values()].flat();
 const weighted=!timed&&sets.some(set=>set.load>0);
 const better=(a,b)=>weighted?b.load-a.load||b.reps-a.reps:b.reps-a.reps||b.load-a.load;
 const days=[...byDate].sort(([a],[b])=>b.localeCompare(a));
 const bestIn=entries=>entries.reduce((best,set)=>!best||better(set,best)<0?set:best,null);
 const performance=days.map(([date,entries])=>({date,set:bestIn(entries)}));
 const best=performance.reduce((record,day)=>!record||better(day.set,record.set)<0?day:record,null);
 return {timed,recordLabel:timed?'Longest hold':weighted?'Heaviest set':'Most reps',latest:performance[0],previous:performance[1],best};
}

// The exercise's last training days, oldest first: heaviest weight for a weighted exercise,
// otherwise most reps or longest hold. A trend needs at least two days.
export function exerciseTrendHTML(history,{timed,weighted},days=8){
 const recent=history.slice(0,days).reverse();
 if(recent.length<2)return '';
 const unit=weighted?'lb':timed?'sec':'reps',value=day=>weighted?day.load:day.reps;
 const amount=day=>`${value(day)} ${unit==='reps'&&value(day)===1?'rep':unit}`;
 return columnChartHTML({
  title:`Last ${recent.length} training days`,subtitle:weighted?'Heaviest weight, lb':timed?'Longest hold, seconds':'Most reps in a set',
  columns:recent.map((day,index)=>({axis:dateText(day.date,{month:'numeric',day:'numeric'}),value:value(day),mark:String(value(day)),tip:amount(day),
   detail:`${dateText(day.date,{weekday:'short',month:'short',day:'numeric'})} · ${count(day.count,'set')}`,
   aria:`${fullDate(day.date)}: ${amount(day)}, ${count(day.count,'set')}`,selected:index===recent.length-1}))
 });
}

function setText(set,timed){
 const duration=timed?`${set.reps} sec`:count(set.reps,'rep');
 return set.load>0?`${set.load} lb × ${duration}`:duration;
}

function frequencyMarkup(sessions,today){
 const weeks=trainingFrequency(sessions,today),days=weeks.reduce((sum,week)=>sum+week.days,0);
 return `<h3 id="workoutFrequencyTitle">Training frequency</h3>
  <p class="workout-frequency-total"><strong>${days}</strong> <span>${days===1?'training day':'training days'} across four weeks</span></p>
  <ol class="workout-frequency-chart" aria-label="Training days by week">${weeks.map((week,index)=>`<li>
   <span class="workout-frequency-value" aria-hidden="true">${week.days}</span><span class="sr-only">${count(week.days,'training day')}</span>
   <span aria-hidden="true" class="workout-frequency-track"><span class="workout-frequency-bar" style="--chart-fill:${week.days/7*100}%"></span></span>
   <time datetime="${week.start}">${index===3?'This week':esc(shortDate(week.start))}</time>
  </li>`).join('')}</ol>`;
}

function historyMarkup(session){
 const {id,date,entries}=session,sets=sessionSets(session);
 return `<details class="workout-history-session">
  <summary data-workout-history-details="${esc(id)}">
   <span class="workout-history-summary"><strong>${esc(fullDate(date))}</strong><small>${esc(entries.map(exerciseName).join(' · '))}</small></span>
   <small class="workout-history-count">${count(sets.length,'set')}</small>
  </summary>
  <ul class="workout-history-sets">${entries.map(entry=>{
   const timed=(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds';
   return `<li><strong>${esc(exerciseName(entry))}</strong><div>${entry.sets.map(set=>`<span>${esc(setText(set,timed))}${rated(set.effort)?`<small>Effort ${set.effort}/10</small>`:''}</span>`).join('')}</div></li>`;
  }).join('')}</ul>
  <div class="workout-history-actions">
   <button type="button" class="button" data-workout-repeat="${esc(id)}">Repeat workout</button>
   <button type="button" class="text-button" data-workout-save-routine="${esc(id)}">Save as routine</button>
   <button type="button" class="text-button" data-workout-edit="${esc(id)}">Edit log</button>
  </div>
 </details>`;
}

const rated=value=>Number.isFinite(value)&&value>=1&&value<=10;

export function installWorkoutProgress({history,getScope,focusReference,availableFocus}){
 history.insertAdjacentHTML('beforebegin',`<div class="workout-progress-overview">
  <section class="workout-progress-frequency" id="workoutFrequency" aria-labelledby="workoutFrequencyTitle"></section>
  <section class="workout-progress-exercise hidden" id="workoutExerciseProgress" aria-labelledby="workoutExerciseProgressTitle">
   <div class="workout-progress-exercise-heading"><h3 id="workoutExerciseProgressTitle">Exercise performance</h3><label>Exercise<select id="workoutTrendExercise"></select></label></div>
   <dl id="workoutTrendHighlights" class="workout-progress-highlights"></dl>
   <div id="workoutTrendChart"></div>
   <details class="workout-trends" id="workoutTrends"><summary>Recent training days</summary><div id="workoutTrendTable"></div></details>
  </section>
 </div>
 <div class="workout-history-header"><h3>Workout log</h3><div class="workout-history-filters">
  <label>Find a workout<input id="workoutHistorySearch" type="search" autocomplete="off" placeholder="Exercise or date" aria-controls="workoutHistory"></label>
  <label>Date range<select id="workoutHistoryRange" aria-controls="workoutHistory"><option value="all">All dates</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>
 </div></div>`);
 const $=selector=>history.parentElement.querySelector(selector);
 const search=$('#workoutHistorySearch'),range=$('#workoutHistoryRange'),exercise=$('#workoutTrendExercise');
 const cache=new WeakMap();
 let account,sessions=[],limit=12,today=dayKey(new Date());

 function update(region,markup,{restore=false}={}){
  if(cache.get(region)===markup)return;
  const active=restore&&region.contains(document.activeElement)?focusReference(document.activeElement):null;
  const expanded=restore?[...region.querySelectorAll('details[open] > summary')].map(focusReference):[];
  region.innerHTML=markup;
  cache.set(region,markup);
  for(const reference of expanded){
   const summary=reference?.selector&&region.querySelector(reference.selector);
   if(summary)summary.parentElement.open=true;
  }
  if(active)(availableFocus(active,region)||search).focus({preventScroll:true});
 }

 function renderExercise(){
  const highlights=$('#workoutTrendHighlights'),table=$('#workoutTrendTable'),chart=$('#workoutTrendChart');
  const progress=exerciseHighlights(sessions,exercise.value,today);
  if(!progress){update(highlights,'');update(table,'');update(chart,'');return;}
  const {latest,previous,best,recordLabel,timed}=progress;
  update(highlights,[['Latest day',latest],['Previous day',previous],[recordLabel,best]].map(([label,day])=>`<div>
   <dt>${label}</dt><dd>${day?esc(setText(day.set,timed)):'—'}</dd>${day?`<time datetime="${day.date}">${esc(shortDate(day.date))}</time>`:''}
  </div>`).join(''));
  const history=exerciseHistory(sessions,exercise.value).filter(day=>day.date<=today),trainingDays=history.filter(day=>day.date>=addDay(today,-29)).length;
  update(chart,exerciseTrendHTML(history,{timed,weighted:recordLabel==='Heaviest set'}));
  update(table,`<p class="muted">${count(trainingDays,'training day')} in the past 30 days</p>
   <div class="workout-history-table"><table aria-label="Recent exercise trends"><thead><tr><th scope="col">Date</th><th scope="col">Sets</th><th scope="col">${timed?'Longest hold':'Most reps'}</th><th scope="col">Highest weight</th><th scope="col">Avg. effort</th></tr></thead><tbody>
   ${history.slice(0,8).map(day=>`<tr><th scope="row">${esc(fullDate(day.date))}</th><td>${day.count}</td><td>${day.reps}${timed?' sec':''}</td><td>${day.load>0?`${day.load} lb`:'—'}</td><td>${rated(day.effort)?`${day.effort.toFixed(1)}/10`:'—'}</td></tr>`).join('')}</tbody></table></div>`);
 }

 function renderLog(){
  const term=search.value.toLowerCase().trim(),threshold=range.value==='all'?'':addDay(today,1-Number(range.value));
  const matches=sessions.filter(session=>session.date>=threshold&&`${session.date} ${fullDate(session.date)} ${session.entries.map(exerciseName).join(' ')}`.toLowerCase().includes(term));
  const more=matches.length>limit?'<button type="button" class="button" data-workout-more>Show earlier workouts</button>':'';
  const empty=sessions.length?'No workouts match these filters.':'No completed workouts yet.';
  update(history,matches.length?matches.slice(0,limit).map(historyMarkup).join('')+more:`<p class="muted">${empty}</p>`,{restore:true});
 }

 installColumnChartTips($('#workoutTrendChart'));
 search.oninput=renderLog;
 range.onchange=renderLog;
 exercise.onchange=renderExercise;

 return {render(nextSessions,nextLimit){
  const scope=getScope();
  if(scope!==account){
   account=scope;
   search.value='';range.value='all';exercise.value='';$('#workoutTrends').open=false;
   history.replaceChildren();cache.delete(history);
  }
  today=dayKey(new Date());
  sessions=nextSessions.filter(session=>session.date<=today);
  limit=nextLimit;
  const selected=exercise.value,entries=new Map();
  for(const session of sessions)for(const entry of session.entries){
   const key=exerciseKey(entry);
   if(!entries.has(key))entries.set(key,entry);
  }
  update(exercise,[...entries].map(([key,entry])=>`<option value="${esc(key)}">${esc(exerciseName(entry))}${(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds'?' (timed)':''}</option>`).join(''));
  if(entries.has(selected))exercise.value=selected;
  else if(exercise.options.length)exercise.selectedIndex=0;
  $('#workoutExerciseProgress').classList.toggle('hidden',!entries.size);
  const filters=search.closest('.workout-history-filters');
  filters.classList.toggle('hidden',!sessions.length);
  update($('#workoutFrequency'),frequencyMarkup(sessions,today));
  renderExercise();renderLog();
 }};
}
