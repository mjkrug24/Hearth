// Today page: one timeline of events and meals, a to-do list, and summary cards.
import {escapeHTML as esc,occursOn,friendlyDay,parseDay,addDays,dateKey} from './calendar-model.js';
import {macroCalories,dayCalories,dayMacros} from './nutrition.js';
import {listName,recipeFor,useSoon} from './household-model.js';
import {buyingText,packFor} from './purchase-sizes.js';
import {caloriesLeft,macroRings} from './macro-rings.js';
import {dayNutrition,plannedPortions} from './meal-week.js';
import {thawReminders} from './leftovers.js';

export function createTodayBoard({state,$,read,homeItems,displayEvents,allRecipes,chip,cookingRows,mealActions,renderRegion,nutrition,mealSlot,slotLabel,button,icon,today,taskGroups}){
 const slotMinutes={breakfast:8*60,lunch:12*60,dinner:18*60};
 const eventMinutes=event=>event.allDay||!event.time?-1:Number(event.time.slice(0,2))*60+Number(event.time.slice(3,5));
 const clockText=minutes=>{const h=Math.floor(minutes/60),m=minutes%60;return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h<12?' am':' pm');};
 function progress(date){
  const people=nutrition();
  // Meals planned for the day that have no food log entry yet, shared out so the card can say what is still coming.
  const plans=plannedPortions({meals:homeItems('meals').filter(meal=>meal.due===date),slotOf:mealSlot,
   people:people.map(({logs,targets},index)=>({eats:index===0||!!targets,logged:new Set(logs.map(entry=>entry.mealId).filter(Boolean))}))});
  return {people,days:people.map((person,index)=>personProgress(person,date,plans[index]))};
 }
 function dailyProgress(date){
  const {people,days}=progress(date);
  return `<article class="summary-card" id="homeMacroSummary"><h2>Nutrition</h2>${people.length>1?`<div class="summary-people">${days.map((day,index)=>`<section aria-labelledby="summaryPerson${index}"><div class="summary-person"><h3 id="summaryPerson${index}">${esc(people[index].label)}</h3>${day.note}</div>${day.rings}</section>`).join('')}</div>`:days[0].rings+days[0].note}${button('Open food log','data-go="meals" data-go-section="today"','text-button')}</article>`;
 }
 function personProgress({logs:all,targets},date,planned){
  const logs=all.filter(entry=>entry.date===date),totals=dayMacros(logs,date);
  const calories=dayCalories(logs,date),goal=targets?macroCalories(targets):null;
  const recipes=allRecipes(),upcoming=dayNutrition(planned,meal=>recipeFor(meal,recipes));
  const note=upcoming.counted?`${upcoming.calories.toLocaleString()}${upcoming.counted<upcoming.total?'+':''} kcal still planned${goal?` · ${Math.max(0,goal-calories-upcoming.calories).toLocaleString()} left`:''}`:goal?caloriesLeft(calories,goal):'';
  return {rings:macroRings({calories,totals,targets}),note:note?`<p class="macro-note">${note}</p>`:''};
 }
 // To do comes first, then as much of the shopping list as fits. On wide screens the two share a column beside
 // Today's plan and Nutrition: tasks past the first few, then items to buy, show only while that column has room,
 // so neither makes the row taller. Smaller screens stack the cards and show a short list.
 const perGroup=4,stackedItems=5,wide=matchMedia('(min-width:1100px)');
 function fitCards(){
  const column=$('#dashboard .today-tasks');if(!column?.checkVisibility())return;
  const [todo,shopping]=column.children,items=[...shopping.querySelectorAll('.shop-list>li')],groups=[...todo.querySelectorAll('.todo-group')].map(group=>[...group.querySelectorAll('li')]);
  const show=(row,shown)=>row.classList.toggle('hidden',!shown);
  for(const rows of groups)rows.forEach((row,index)=>show(row,index<perGroup));
  items.forEach((row,index)=>show(row,!wide.matches&&index<stackedItems));
  if(wide.matches){
   const room=column.clientHeight,gap=parseFloat(getComputedStyle(column).rowGap)||0;
   column.classList.add('fitting');
   const fits=()=>todo.offsetHeight+gap+shopping.offsetHeight<=room+1;
   for(let index=perGroup;groups.some(rows=>rows.length>index);index++){
    const next=groups.map(rows=>rows[index]).filter(Boolean);
    next.forEach(row=>show(row,true));if(!fits()){next.forEach(row=>show(row,false));break;}
   }
   for(const row of items){show(row,true);if(!fits()){show(row,false);break;}}
   column.classList.remove('fitting');
  }
  const waiting=rows=>rows.filter(row=>row.classList.contains('hidden')).length,more=(card,rows)=>{const count=waiting(rows);card.querySelector('[data-more]').textContent=count&&count<rows.length?`+${count} more · `:'';};
  // With no items showing, the count beside the heading already says how many there are.
  more(todo,groups.flat());more(shopping,items);
 }
 new ResizeObserver(fitCards).observe($('#dashboard'));
 // The seven days after today, for wide screens; smaller ones keep the Coming up card instead.
 function weekAhead(day){
  const events=displayEvents().filter(e=>!state.hidden.includes(e.googleCalendarId||'local')),recipes=allRecipes();
  const columns=Array.from({length:7},(_,i)=>{
   const date=addDays(parseDay(day),i+1),key=dateKey(date),label=date.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'}),weekday=date.toLocaleDateString(undefined,{weekday:'short'});
   const meals=homeItems('meals').filter(meal=>meal.due===key).sort((a,b)=>(slotMinutes[mealSlot(a)]??0)-(slotMinutes[mealSlot(b)]??0));
   const plans=[
    ...events.filter(e=>occursOn(e,key)).sort((a,b)=>eventMinutes(a)-eventMinutes(b)).map(event=>chip(event,key)),
    ...homeItems('tasks').filter(task=>!task.done&&task.due===key).map(task=>button(esc(task.name),'data-go="tasks"','week-task'))
   ];
   const shown=plans.length>4?plans.slice(0,3):plans;
   const mealRows=meals.map(meal=>{const recipe=recipeFor(meal,recipes);return button(`${recipe?.image?`<img src="${esc(recipe.image)}" alt="">`:''}<span>${esc(meal.name)}</span>`,`data-start-meal="${esc(meal.id)}" aria-label="${esc(slotLabel(meal))}: ${esc(meal.name)}"`,'week-meal');}).join('');
   return `<li class="week-day">${button(`<span>${esc(weekday)}</span> <strong>${date.getDate()}</strong>`,`data-go="calendar" data-day="${key}" aria-label="${esc(weekday)} ${date.getDate()}, open in the calendar"`,'week-date')}
    ${shown.join('')}${plans.length>shown.length?button(`+${plans.length-shown.length} more`,`data-go="calendar" data-day="${key}"`,'week-more'):''}
    ${mealRows||button(icon('plus')+' Plan a meal',`data-plan-day="${key}" aria-label="Plan a meal for ${esc(label)}"`,'week-plan-meal')}</li>`;
  }).join('');
  return `<section class="today-section today-week" aria-labelledby="todayWeekHeading"><h2 id="todayWeekHeading">The week ahead</h2><ol class="week-ahead">${columns}</ol></section>`;
 }
 function dashboard(){
  const dashboard=$('#dashboard');
  if(state.app!=='home'){renderRegion(dashboard,'');return;}
  const day=today();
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
  // Under a heading per person, then the household; a long list shows its first few and links to the rest.
  const todoRow=task=>`<li><label class="todo-task"><input type="checkbox" data-check="${esc(task.id)}" data-kind="tasks" aria-label="Complete ${esc(task.name)}"><span>${esc(task.name)}${task.due&&task.due<day?`<small class="error">${esc(friendlyDay(task.due,day))}</small>`:''}</span></label></li>`;
  const groups=taskGroups(tasks);
  const taskRows=groups.map(({label,tasks:own},index)=>`<section class="todo-group" aria-labelledby="todoGroup${index}"><h3 id="todoGroup${index}">${esc(label)}</h3><ul class="todo-list">${own.map(todoRow).join('')}</ul></section>`).join('');
  const thawRows=thawReminders(homeItems('meals'),day).map(meal=>`<li class="todo-thaw"><div><strong>Thaw tomorrow’s ${esc(mealSlot(meal))}</strong><small class="muted">Move the ${esc(recipeFor(meal,allRecipes())?.name||meal.name)} from the freezer to the fridge tonight.</small></div></li>`).join('');
  const pantry=homeItems('pantry'),groceries=homeItems('groceries').filter(item=>!item.done),expiring=useSoon(pantry).length;
  const shopRows=groceries.map(item=>`<li><span>${esc(listName(item.name))}</span><small>${esc(buyingText(item,packFor(item,pantry)).buy||'')}</small></li>`).join('');
  // Wide screens show two upcoming meals and link to the week plan for the rest.
  const cooking=cookingRows(day),cookingMore=(cooking.match(/class="upcoming-meal"/g)||[]).length-2;
  renderRegion(dashboard,`
   <div class="today-main">
    <section class="today-section today-plan" aria-labelledby="todayPlanHeading"><h2 id="todayPlanHeading">Today’s plan</h2>
     ${timeline?`<ol class="day-timeline">${timeline}</ol>`:'<p class="muted">Nothing on the calendar and no meals planned.</p>'}
     <div class="today-actions">${button(icon('plus')+' Plan a meal',`data-plan-day="${day}"`,'text-button')}${button('Open calendar '+icon('next'),'data-go="calendar"','text-button')}</div>
    </section>
    <div class="today-tasks">
    <section class="today-section today-todo" aria-labelledby="todayTodoHeading"><h2 id="todayTodoHeading">To do</h2>
     ${thawRows||taskRows?`${thawRows?`<ul class="todo-list">${thawRows}</ul>`:''}<div class="todo-groups">${taskRows}</div>`:'<p class="muted">Nothing due today.</p>'}
     <div class="today-actions">${button('<span data-more></span>'+(later?`${later} upcoming · `:'')+'All tasks '+icon('next'),'data-go="tasks"','text-button')}</div>
    </section>
    <article class="summary-card today-shopping"><div class="shop-heading"><h2>Shopping</h2><p class="muted">${groceries.length?`${groceries.length} to buy`:'Nothing to buy'}</p></div>${shopRows?`<ul class="shop-list">${shopRows}</ul>`:''}
     ${expiring?`<p class="muted">${expiring} pantry ${expiring===1?'item':'items'} to use soon</p>`:''}${button('<span data-more></span>Open shopping list '+icon('next'),'data-go="shopping" data-go-section="list"','text-button')}</article>
    </div>
   </div>
   <div class="today-side" role="complementary" aria-label="Summaries">
    ${dailyProgress(day)}
    <article class="summary-card home-cooking"><h2>Coming up</h2>${cooking}${button((cookingMore>0?cookingMore+' more · ':'')+'Week plan '+icon('next'),'data-go="meals" data-go-section="week" hidden','text-button home-week-link')}</article>
   </div>
   ${weekAhead(day)}`,$('[data-app=home]'));
  fitCards();
 }
 // One person's tasks and nutrition for today, for the page the wall display shows when it sees them (person-page.js).
 const names=()=>nutrition().map(person=>person.label);
 function person(label){
  const day=today(),{people,days}=progress(day),index=people.findIndex(row=>row.label===label);if(index<0)return null;
  const open=homeItems('tasks').filter(task=>!task.done&&(!task.due||task.due<=day)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
  const groups=taskGroups(open),own=groups.find(group=>group.label.toLowerCase()===label.toLowerCase()),shared=groups.find(group=>group.label==='Household');
  const row=task=>({id:task.id,name:task.name,late:task.due&&task.due<day?friendlyDay(task.due,day):''});
  const eats=!!people[index].targets||people[index].logs.some(entry=>entry.date===day);
  return {label,tasks:(own?.tasks||[]).map(row),household:(shared?.tasks||[]).map(row),nutrition:eats?days[index].rings+days[index].note:''};
 }
 return {render:dashboard,names,person};
}
