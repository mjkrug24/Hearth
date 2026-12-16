// Today page: one timeline of events and meals, a to-do list, and summary cards.
import {dateKey,parseDay,addDays,escapeHTML as esc,occursOn,friendlyDay} from './calendar-model.js';
import {workoutFocusNames} from './workout-board.js';
import {macroNames,macroCalories,dayCalories,dayMacros} from './nutrition.js';
import {normalizeProfile,normalizeSessions,recommendSchedule,sessionSets} from './workout-model.js';
import {recipeFor,useSoon,quantity} from './household-model.js';
import {dayNutrition} from './meal-week.js';
import {thawReminders} from './leftovers.js';

export function createTodayBoard({state,$,read,homeItems,displayEvents,allRecipes,chip,cookingRows,mealActions,renderRegion,macroLogs,macroTargets,mealSlot,slotLabel,button,icon,today}){
 const slotMinutes={breakfast:8*60,lunch:12*60,dinner:18*60};
 const eventMinutes=event=>event.allDay||!event.time?-1:Number(event.time.slice(0,2))*60+Number(event.time.slice(3,5));
 const clockText=minutes=>{const h=Math.floor(minutes/60),m=minutes%60;return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h<12?' am':' pm');};
 function workoutToday(date){
  const stored=read('hearth-workouts-'+state.homeAccount,{}),profile=normalizeProfile(stored?.profile);
  const schedule=recommendSchedule(profile,normalizeSessions(stored?.sessions),date),next=schedule.find(day=>day.type==='planned');
  return {stored,profile,schedule,next};
 }
 function dailyProgress(date,{stored,profile,schedule,next}){
  const logs=macroLogs().filter(entry=>entry.date===date),totals=dayMacros(logs,date),targets=macroTargets();
  const calories=dayCalories(logs,date),goal=targets?macroCalories(targets):null;
  const energy=goal?`<p class="summary-figure">${calories.toLocaleString()} <small>/ ${goal.toLocaleString()} kcal</small></p><progress value="${Math.min(calories,goal)}" max="${goal}" aria-label="Today's calorie progress"></progress>`:`<p class="summary-figure">${calories.toLocaleString()} <small>kcal logged</small></p>`;
  // Meals planned for today that have no food log entry yet: one serving each, so the card can say what is still coming.
  const recipes=allRecipes(),logged=new Set(macroLogs().map(entry=>entry.mealId).filter(Boolean)),upcoming=dayNutrition(homeItems('meals').filter(meal=>meal.due===date&&!logged.has(meal.id)),meal=>recipeFor(meal,recipes));
  const planned=upcoming.counted?`<p class="summary-planned">${upcoming.calories.toLocaleString()}${upcoming.counted<upcoming.total?'+':''} kcal still planned${goal?` · ${Math.max(0,goal-calories-upcoming.calories).toLocaleString()} left`:''}</p>`:'';
  const macroSummary=macroNames.map(name=>`${quantity(totals[name])} g ${name}`).join(' · ');
  const workoutText=!stored?.profile?'Plan strength sessions around your week.':next?`${next.date===date?'Today':parseDay(next.date).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})} · about ${profile.minutes} min`:schedule[0]?.reason||'Your recent workouts meet your current plan.';
  // Wide screens (wide-home.css) show the week's training days here, since To do already holds today's session.
  const sessions=normalizeSessions(stored?.sessions).filter(s=>s.date<=date),trained=new Set(sessions.filter(s=>s.date>=dateKey(addDays(parseDay(date),-6))).map(s=>s.date)).size;
  const weekNote=next?.date===date?(sessions[0]?'Last workout '+parseDay(sessions[0].date).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}):'Today’s session is on your to-do list'):next?'Next '+workoutText:workoutText;
  // A workout logged today is acknowledged before the next session.
  const setsToday=sessions.filter(s=>s.date===date).reduce((sum,s)=>sum+sessionSets(s).length,0);
  const doneNote=setsToday?`<p class="workout-done-home">${icon('check')}<span><strong>Done today</strong> · ${setsToday} ${setsToday===1?'set':'sets'}</span></p>`:'';
  const workoutWeek=stored?.profile?`<div class="workout-week-summary" hidden><p class="summary-figure">${trained} <small>/ ${profile.days} training days</small></p><progress value="${Math.min(trained,profile.days)}" max="${profile.days}" aria-label="Training days in the last 7 days"></progress><p class="muted">${esc(weekNote)}</p></div>`:'';
  return `<article class="summary-card" id="homeMacroSummary"><h2>Nutrition</h2>${energy}${planned}<p class="muted">${macroSummary}</p>${button('Open food log','data-go="meals" data-go-section="today"','text-button')}</article>
   <article class="summary-card" id="homeWorkoutSummary"><h2>Workouts</h2>${workoutWeek}${doneNote}<p class="workout-next muted">${esc(setsToday&&next&&next.date!==date?'Next '+workoutText:workoutText)}</p>${button(!stored?.profile?'Set up workouts':setsToday?'Open workouts':'Log workout','data-home-workout','text-button')}</article>`;
 }
 function dashboard(){
  const dashboard=$('#dashboard');
  if(state.app!=='home'){renderRegion(dashboard,'');return;}
  const day=today(),workout=workoutToday(day);
  const events=displayEvents().filter(e=>!state.hidden.includes(e.googleCalendarId||'local')&&occursOn(e,day));
  const meals=homeItems('meals').filter(meal=>meal.due===day);
  const timeline=[
   ...events.map(event=>({at:eventMinutes(event),html:`<li class="timeline-item timeline-event"><span class="timeline-time">${event.allDay||!event.time?'All day':clockText(eventMinutes(event))}</span><div class="timeline-body">${chip({...event,allDay:true},day)}</div></li>`})),
   ...meals.map(meal=>{
    const recipe=recipeFor(meal,allRecipes());
    return {at:slotMinutes[mealSlot(meal)]??slotMinutes.dinner,html:`<li class="timeline-item timeline-meal"><span class="timeline-time">${slotLabel(meal)}</span><div class="timeline-body dinner-preview">${recipe?.image?`<img src="${esc(recipe.image)}" alt="" class="dinner-thumb">`:''}<div><strong>${esc(meal.name)}</strong>${mealActions(meal,{withSlot:false})}</div></div></li>`};
   })
  ].sort((a,b)=>a.at-b.at).map(row=>row.html).join('');
  const tasks=homeItems('tasks').filter(t=>!t.done&&(!t.due||t.due<=day)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
  const later=homeItems('tasks').filter(t=>!t.done&&t.due>day).length;
  const taskRows=tasks.slice(0,6).map(task=>`<li><label class="todo-task"><input type="checkbox" data-check="${esc(task.id)}" data-kind="tasks" aria-label="Complete ${esc(task.name)}"><span>${esc(task.name)}${task.due&&task.due<day?`<small class="error">${esc(friendlyDay(task.due,day))}</small>`:''}</span></label></li>`).join('');
  const workoutRow=workout.stored?.profile&&workout.next?.date===day?`<li class="todo-workout"><div><strong>${esc((workoutFocusNames[workout.profile.focus]||'Full body')+' strength')}</strong><small class="muted">${workout.next.workout.exercises.length} exercises · about ${workout.profile.minutes} min</small></div>${button('Start workout','data-home-workout','button')}</li>`:'';
  const thawRows=thawReminders(homeItems('meals'),day).map(meal=>`<li class="todo-thaw"><div><strong>Thaw tomorrow’s ${esc(mealSlot(meal))}</strong><small class="muted">Move the ${esc(recipeFor(meal,allRecipes())?.name||meal.name)} from the freezer to the fridge tonight.</small></div></li>`).join('');
  const groceries=homeItems('groceries').filter(item=>!item.done).length,expiring=useSoon(homeItems('pantry')).length;
  const remaining=tasks.length-6;
  // Wide screens show two upcoming meals and link to the week plan for the rest.
  const cooking=cookingRows(day),cookingMore=(cooking.match(/class="upcoming-meal"/g)||[]).length-2;
  renderRegion(dashboard,`
   <div class="today-main">
    <section class="today-section today-plan" aria-labelledby="todayPlanHeading"><h2 id="todayPlanHeading">Today’s plan</h2>
     ${timeline?`<ol class="day-timeline">${timeline}</ol>`:'<p class="muted">Nothing on the calendar and no meals planned.</p>'}
     <div class="today-actions">${button(icon('plus')+' Plan a meal',`data-plan-day="${day}"`,'text-button')}${button('Open calendar '+icon('next'),'data-go="calendar"','text-button')}</div>
    </section>
    <section class="today-section today-todo" aria-labelledby="todayTodoHeading"><h2 id="todayTodoHeading">To do</h2>
     ${workoutRow||thawRows||taskRows?`<ul class="todo-list">${workoutRow}${thawRows}${taskRows}</ul>`:'<p class="muted">Nothing due today.</p>'}
     <div class="today-actions">${button((remaining>0?remaining+' more · ':'')+(later?`${later} upcoming · `:'')+'All tasks '+icon('next'),'data-go="tasks"','text-button')}</div>
    </section>
   </div>
   <div class="today-side" role="complementary" aria-label="Summaries">
    ${dailyProgress(day,workout)}
    <article class="summary-card today-shopping"><h2>Shopping</h2><p class="summary-figure">${groceries} <small>${groceries===1?'item':'items'} to buy</small></p>
     ${expiring?`<p class="muted">${expiring} pantry ${expiring===1?'item':'items'} to use soon</p>`:''}${button('Open shopping list '+icon('next'),'data-go="shopping" data-go-section="list"','text-button')}</article>
    <article class="summary-card home-cooking"><h2>Coming up</h2>${cooking}${button((cookingMore>0?cookingMore+' more · ':'')+'Week plan '+icon('next'),'data-go="meals" data-go-section="week" hidden','text-button home-week-link')}</article>
   </div>`,$('[data-app=home]'));
 }
 return {render:dashboard};
}
