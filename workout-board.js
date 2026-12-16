import {escapeHTML as esc,parseDay} from './calendar-model.js';
import {exerciseName,sessionSets} from './workout-model.js';

export const workoutFocusNames={full:'Full body',upper:'Upper body',lower:'Lower body',core:'Core'};
const dateFormat=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'short',day:'numeric'});
const weekdayFormat=new Intl.DateTimeFormat(undefined,{weekday:'short'});
const dateTitle=(date,today)=>date===today?'Today':dateFormat.format(parseDay(date));
const wordCount=(count,word)=>`${count} ${word}${count===1?'':'s'}`;
const dayTypes={done:'Completed',planned:'Strength',recovery:'Recovery',unavailable:'Unavailable',limited:'No match'};

function startActions(day,today,canSchedule,doneToday=null){
 const label=day.date===today?'Start workout':'Use this workout today';
 // After today's workout, a later session is a preview, not the next thing to do.
 return `<button type="button" class="${doneToday&&day.date!==today?'button':'primary'}" data-workout-start="${day.date}">${label}</button>${canSchedule?`<button type="button" class="button" data-workout-schedule="${day.date}">Find calendar time</button>`:''}`;
}

const check='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';
function doneTodayNote(day){
 if(!day)return '';
 const sets=day.sessions.reduce((sum,session)=>sum+sessionSets(session).length,0),last=day.sessions.at(-1);
 return `<p class="workout-done-today">${check}<span><strong>Done for today</strong> · ${wordCount(sets,'set')} logged</span>${last?`<button type="button" class="text-button" data-workout-edit="${esc(last.id)}">Review log</button>`:''}</p>`;
}

function renderSession({next,today,variant,shorter,focusOptions,canSchedule,recovery,renderExercises,doneToday}){
 if(!next)return `<section class="card workout-next workout-no-session">${doneTodayNote(doneToday)}<h2>No session scheduled</h2><p class="muted">${esc(recovery||'Check your training days or start a routine.')}</p></section>`;
 const {workout,minutes,focus,short}=variant;
 const totalSets=workout.exercises.reduce((sum,item)=>sum+item.sets,0);
 const easyNote=recovery&&workout.light?`${recovery.replace(/\.$/,'')}, so this session uses lighter volume.`
  :recovery||(workout.light?'Lighter volume after recent hard sets.':'');
 const shortAction=shorter?`<button type="button" class="text-button" data-workout-short="${next.date}">${short?'Use full workout':next.date===today?'Shorten today':'Shorten workout'}</button>`:'';
 const focusControl=focusOptions.length>1?`<label class="workout-once-focus">Session focus<select data-workout-focus-once="${next.date}">
  ${focusOptions.map(id=>`<option value="${id}" ${id===focus?'selected':''}>${workoutFocusNames[id]}</option>`).join('')}
 </select></label>`:'';
 return `<section class="card workout-next workout-day workout-day-planned" aria-labelledby="nextWorkoutHeading">
  <div class="workout-session-banner">
   ${doneTodayNote(doneToday)}
   <div class="workout-session-title"><p>${esc(next.date===today?'Today’s session':'Next session · '+dateTitle(next.date,today))}</p><h2 id="nextWorkoutHeading">${workoutFocusNames[focus]} strength</h2></div>
   <dl class="workout-session-stats"><div><dt>Time</dt><dd>About ${minutes} min</dd></div><div><dt>Exercises</dt><dd>${workout.exercises.length}</dd></div><div><dt>Sets</dt><dd>${totalSets}</dd></div></dl>
   <div class="workout-start-actions">${startActions(next,today,canSchedule,doneToday)}</div>
   ${shortAction||focusControl?`<div class="workout-session-adjust">${focusControl}${shortAction}</div>`:''}
   ${easyNote?`<p class="workout-easy-note">${esc(easyNote)}</p>`:''}
  </div>
  <div class="workout-session-preview"><h3>Exercises</h3>${renderExercises(workout,next.date)}</div>
 </section>`;
}

function renderSelectedDay(day,{next,today,canSchedule,renderExercises}){
 const heading=`<h3>${esc(dateTitle(day.date,today))}</h3>`;
 if(day.type==='done')return `${heading}${day.sessions.map(session=>`<div class="workout-schedule-log"><span>${wordCount(sessionSets(session).length,'set')} logged</span><button type="button" class="text-button" data-workout-edit="${esc(session.id)}">Review log</button></div>`).join('')}`;
 if(day.type==='planned'&&day.date!==next?.date)return `${heading}<p class="muted">${wordCount(day.workout.exercises.length,'exercise')}</p>
  <div class="workout-start-actions">${startActions(day,today,canSchedule)}</div>
  <details><summary data-workout-day-summary="${day.date}">Workout preview</summary>${renderExercises(day.workout,day.date)}</details>`;
 if(day.type==='planned')return `${heading}<p class="muted">Your next session is ready.</p>`;
 return `${heading}<p class="muted">${esc(day.reason||'Outside your training days.')}</p>`;
}

function renderSchedule(options){
 const {schedule,selected,trainingDays,target}=options;
 return `<section class="card workout-week" aria-labelledby="workoutWeekHeading">
  <h2 id="workoutWeekHeading">Schedule</h2>
  <div class="workout-date-strip" role="group" aria-label="Next seven days">${schedule.map(day=>{
   const date=parseDay(day.date),label=`${dateFormat.format(date)}, ${dayTypes[day.type]}`;
   return `<button type="button" class="workout-date" data-workout-preview-day="${day.date}" data-training-state="${day.type}" aria-pressed="${day.date===selected.date}" aria-label="${esc(label)}">
    <span>${esc(weekdayFormat.format(date))}</span><strong>${date.getDate()}</strong><i aria-hidden="true"></i>
   </button>`;
  }).join('')}</div>
  <div class="workout-day workout-selected-day" data-workout-day="${selected.date}">${renderSelectedDay(selected,options)}</div>
  <div class="workout-week-target"><span>Last 7 days</span><strong>${trainingDays} / ${target} training days</strong><progress value="${Math.min(trainingDays,target)}" max="${target}" aria-label="Training days this week"></progress></div>
 </section>`;
}

function renderQuickStarts(templates,recent){
 return `<section class="card workout-quick-starts" aria-labelledby="workoutQuickStartsHeading"><div class="workout-card-title"><h2 id="workoutQuickStartsHeading">Quick start</h2><button type="button" class="text-button" data-workout-jump="library">Routines</button></div>
  ${recent?`<button type="button" class="workout-quick-item" data-workout-repeat="${esc(recent.id)}"><strong>Repeat last workout</strong><small>${esc(recent.entries.map(exerciseName).slice(0,2).join(' · '))}</small></button>`:''}
  ${templates.slice(-2).reverse().map(template=>`<button type="button" class="workout-quick-item" data-workout-start-routine="${esc(template.id)}"><strong>${esc(template.name)}</strong><small>${wordCount(template.entries.length,'exercise')}</small></button>`).join('')}
  ${!recent&&!templates.length?'<button type="button" class="workout-quick-item" data-workout-new-routine><strong>Create a routine</strong></button>':''}
 </section>`;
}

export function workoutBoard(options){
 const {templates,recent,notices,schedule=[],today}=options;
 const doneToday=schedule.find(day=>day.date===today&&day.type==='done'&&day.sessions?.length)||null;
 return `${notices?`<div class="workout-plan-notices">${notices}</div>`:''}${renderSession({...options,doneToday})}<div class="workout-board-side">${renderSchedule(options)}${renderQuickStarts(templates,recent)}</div>`;
}
