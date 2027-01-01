import {installCookingMode} from './cooking-mode.js';
import {createTodayBoard} from './today-board.js';
import {dateKey,isDateKey,parseDay,addDays,escapeHTML as esc,friendlyDay,dateRange} from './calendar-model.js';
import {recipes,hasIngredient,recipeSourceUrl} from './recipes.js';
import {installShopping} from './shopping-ui.js';
import {canLogPantry,installPantryLog} from './pantry-log-ui.js';
import {installScanFoodLog,rememberScanned} from './scan-food-log.js';
import {rememberedProduct} from './remembered-products.js';
import {buyAgain as packageToBuy,buyingText,kitchenAmount,packFor} from './purchase-sizes.js';
import {installTaskChecklists} from './task-checklist-ui.js';
import {completedByName,cleanPeople,taskColumn,taskColumns,taskOwner} from './task-people.js';
import {caloriesLeft,macroRings} from './macro-rings.js';
import {entriesOf,forPerson,nameList,nutritionPeople,targetsOf,whoAteField,withTargets} from './nutrition-people.js';
import {installMealTools} from './meal-tools-ui.js';
import {dayNutrition,weekNutrition,repeatWeekPlan} from './meal-week.js';
import {recentDays,weekChartHTML,copyDayEntries} from './macro-history.js';
import {installColumnChartTips} from './column-chart.js';
import {normalizeBodyWeights,recordWeight,weightTrendHTML,installWeightTrend} from './body-weight.js';
import {clearDayPlan,remainingLeftovers,prepPortions,reservedServings,prepBatchIssue,mealPrepPlan,mealPrepSettings,freezeDays,portionPlan} from './leftovers.js';
import {settingsEqual} from './settings-merge.js';
import {basicFoodNames,basicFoodUnits,basicNutrition} from './food-nutrition.js';
import {recipeIngredientNutrition,ingredientUnits,macroNames,normalizeMacros,normalizeMacroLogs,recipeMacros,macroCalories,dayCalories,dayMacros,remainingMacros,mealEffect,sharedMealFit,nutritionDescription,nutritionProvenance,tidyFood} from './nutrition.js';
import {unreachable} from './offline.js';
import {stableUUID,normalizedFood} from './planning.js';
import {itemPicture,photosByFood} from './food-pictures.js';
import {kinds,mealSlots,recipeFor,migrateMeals,plannedShoppingChanges,clearListChanges,shoppingPreview,cookingPreview,applyChanges,fingerprint,itemSignature,reverseFoodChanges,advanceChore,useSoon,ingredientKey,quantity,listName,ingredientLine} from './household-model.js';
import {aisleFor,aisleOf,aisles} from './food-aisles.js';

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const paths={check:'m5 12.5 4.5 4.5L19 7',home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',calendar:'M4 5h16v16H4ZM8 2v6m8-6v6M4 10h16',tasks:'m3 6 2 2 4-4m3 2h9M3 14l2 2 4-4m3 2h9M12 21h9',meals:'M5 2v7m3-7v7M2 2v7q0 4 6 4V22M18 2v20m0-20q-6 5 0 11',shopping:'m2 3 3 1 3 13h11l3-10H6M9 21h.01M18 21h.01',edit:'m4 16 12-12 4 4L8 20H4ZM13 7l4 4',close:'m6 6 12 12M6 18 18 6',next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',settings:'M10 2h4l.5 3 2 1.2 2.8-1.1 2 3.5-2.3 2v2.8l2.3 2-2 3.5-2.8-1.1-2 1.2-.5 3h-4l-.5-3-2-1.2-2.8 1.1-2-3.5 2.3-2v-2.8l-2.3-2 2-3.5 2.8 1.1 2-1.2ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',theme:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11',menu:'M3 6h18M3 12h18M3 18h18',star:'m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',plus:'M12 4v16M4 12h16',stock:'M3 12h17m-6-6 6 6-6 6',account:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 22v-3a8 8 0 0 1 16 0v3'};
paths.media='M3 5h18v14H3zM10 9l5 3-5 3z';
paths.security='M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4';
paths.book='M12 6C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2v15';
paths.film='M3 4h18v16H3zm4 0v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4';
paths.series='M3 5h18v13H3zm4 16h10M8 1l4 4 4-4';
const destinations=['home','calendar','tasks','meals','shopping','security','media'];
// The bar shows five places: Tasks and Shopping share Lists, and Security and Media sit in the header.
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||paths.plus}"/></svg>`;
const button=(label,attrs='',style='button')=>`<button type="button" class="${style}" ${attrs}>${label}</button>`;
const today=()=>dateKey(new Date());
const options=(list,value='')=>list.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x)}</option>`).join('');

export function installHousehold(ctx){
 const {state,settings,read,write,homeItems,homeChange,allRecipes,outbox,enqueue,flushQueue,loadHome,toast,person,chip,displayEvents,openCustomRecipeModal,sync}=ctx;
 const cooking=installCookingMode();
 let selectedRecipe=null,selectedMeal=null,pickerDay=today(),preview=null,macroEditor=null,deletedMacro=null,macroTargetsDirty=false,macroTargetsBefore=null,autoShoppingSignature='',autoShoppingBusy=false;
 let recipeIntent='plan',viewAccount=state.homeAccount,weekDay=today(),cookingMeal=null,foodUndoBusy=false,recipePlanBefore=null;
 const sections={meals:'today',shopping:'list'},scrollPositions=new Map();
 const currentHome=()=>Object.fromEntries(kinds.map(k=>[k,homeItems(k)]));
 const foodScope=()=>state.shared?[state.homeAccount,ctx.householdScope?.()||'']:['device'];
 const activityKey=()=> 'hearth-food-activity-'+JSON.stringify(foodScope());
 const sameScope=scope=>scope===activityKey();
 const members=()=>state.shared?state.members:['device'];
 const favorites=()=>read('hearth-favorites-'+(state.shared?state.homeAccount:'device'),[]);
 // Built-in recipes can't be deleted from the app's library, so deleting one hides it for this account.
 const hiddenRecipes=()=>read('hearth-hidden-recipes-'+(state.shared?state.homeAccount:'device'),[]);
 const visibleRecipes=()=>{const hidden=new Set(hiddenRecipes());return allRecipes().filter(recipe=>!hidden.has(recipe.id));};
 // Recipes with every ingredient at home in the amounts needed, as Can make now counts them.
 function makeableRecipes(){
  const pantry=homeItems('pantry').filter(item=>item.amount>0),groceries=homeItems('groceries'),day=dateKey(new Date());
  return visibleRecipes().filter(recipe=>{
   const stock=Array.isArray(recipe.portions)?shoppingPreview([{recipeSnapshot:recipe,servings:recipe.servings,due:day}],[],pantry,groceries):[];
   return stock.length>0&&stock.every(row=>row.owned>=row.required);
  });
 }
 // After a Walmart order goes into the pantry, point to what it can now cook.
 function orderSaved(){
  const count=makeableRecipes().length;if(!count)return;
  toast(`Walmart order is in your pantry. You have everything for ${count} ${count===1?'recipe':'recipes'}.`,{actionLabel:'Show recipes',action(){
   $('#recipePantry').checked=true;sections.meals='recipes';navigate('meals');
  }});
 }
 function saveHiddenRecipes(next){if(write('hearth-hidden-recipes-'+state.homeAccount,next)===false)return false;ctx.syncSettingsToPocketBase?.({hiddenRecipes:next});return true;}
 const macroKey=part=>'hearth-macro-'+part+'-'+state.homeAccount;
 const macroLogs=()=>normalizeMacroLogs(read(macroKey('logs'),[]));
 // Everyone's food is in one log; the page shows one person's trends and targets at a time, remembered on this device.
 const eaters=()=>nutritionPeople({myName:ctx.myName?.(),people:settings.people});
 const personKey=()=>'hearth-nutrition-person-'+state.homeAccount;
 const currentPerson=()=>{const saved=read(personKey(),'');return eaters().some(person=>person.id===saved)?saved:'';};
 const personLabel=id=>eaters().find(person=>person.id===id)?.label||id;
 const forWhom=who=>eaters().length>1?' for '+nameList(who.map(personLabel)):'';
 const logsOf=id=>entriesOf(macroLogs(),id);
 const macroTargets=(id=currentPerson())=>{try{const value=id?targetsOf(read('hearth-people-targets-'+state.homeAccount,{}),id):read(macroKey('targets'),null);const target=normalizeMacros(value,{optional:true});return target&&macroNames.every(name=>target[name]>0)?target:null;}catch{return null;}};
 const safeRecipeMacros=recipe=>{try{return normalizeMacros(recipe?.macros,{optional:true});}catch{return null;}};
 const nutritionSummary=(values,source={})=>`${macroCalories(values)} kcal · ${macroNames.map(name=>values[name]+' g '+name).join(' · ')} per serving. ${nutritionDescription({...source,macros:values})}.`;
 function logNutritionSource(original,values,source){
  const sameMacros=original&&macroNames.every(name=>values[name]===original[name]);
  const sameCalories=original&&values.calories===original.calories;
  if(sameMacros&&sameCalories)return nutritionProvenance(source);
  return {macroSource:sameMacros?source.macroSource||'entered':'entered',
   ...(sameCalories&&source.calorieSource?{calorieSource:source.calorieSource}:{})};
 }
 const macroDate=()=>$('#macroDate').value||today();
 const bodyWeights=(id=currentPerson())=>normalizeBodyWeights(id?entriesOf(read('hearth-people-weights-'+state.homeAccount,[]),id):read('hearth-body-weights-'+state.homeAccount,[]));
 function saveBodyWeights(next){
  const id=currentPerson(),key=(id?'hearth-people-weights-':'hearth-body-weights-')+state.homeAccount;
  if(id){const own=new Set(entriesOf(read(key,[]),id));next=[...read(key,[]).filter(entry=>!own.has(entry)),...next.map(entry=>forPerson(entry,id))];}
  if(write(key,next)===false)throw Error('Could not save your weight. Device storage is full or unavailable.');
  ctx.syncSettingsToPocketBase?.({[id?'peopleWeights':'bodyWeights']:next});
 }
 // Undo for food log entries just added or edited: puts back what was there, unless an entry changed since.
 function undoLog(added,previous=null){
  const account=state.homeAccount,stamp=row=>row?.updatedAt||row?.createdAt,entries=[added].flat();
  return {action:()=>{
   if(account!==state.homeAccount)return;
   const logs=macroLogs();
   if(entries.some(entry=>stamp(logs.find(row=>row.id===entry.id))!==stamp(entry)))return toast('That food log entry changed since, so it was left as it is.');
   saveMacro('logs',previous?logs.map(row=>row.id===entries[0].id?previous:row):logs.filter(row=>!entries.some(entry=>entry.id===row.id)));
   toast(previous?'Change undone.':'Removed from the food log.');
  }};
 }
 function choosePerson(id){
  if(id===currentPerson())return;
  write(personKey(),id);macroTargetsDirty=false;
 }
 // Adds one entry for each person who ate it. This device then stays with that person, unless several shared it.
 function logFood(entry,who){
  const added=who.map((id,index)=>forPerson(index?{...entry,id:crypto.randomUUID()}:entry,id));
  if(who.length===1)choosePerson(who[0]);
  $('#macroDate').value=entry.date;saveMacro('logs',[...macroLogs(),...added]);
  return added;
 }
 function saveMacro(part,value){
  const id=part==='targets'?currentPerson():'',key=id?'hearth-people-targets-'+state.homeAccount:macroKey(part);
  if(id)value=withTargets(read(key,{}),id,value);
  if(write(key,value)===false)throw Error('Could not save the food log. Device storage is full or unavailable.');ctx.syncSettingsToPocketBase?.({[id?'peopleTargets':part==='logs'?'macroLogs':'macroTargets']:value});renderMacros();recipeCards();renderWeek();dashboard();}
 const taskPeople=()=>taskColumns({members:members(),me:ctx.currentMember?.()||'device',myName:ctx.myName?.(),people:settings.people,tasks:homeItems('tasks')});
 const ownerOptions=value=>taskPeople().toReversed().map(({id,label})=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`).join('');
 function savePeople(value){
  const people=cleanPeople(value);
  settings.people=people;if(write('hearth-settings',settings)===false)return toast('Could not save on this device.');
  ctx.syncSettingsToPocketBase?.({people});render();
 }
 const addPerson=name=>savePeople([...cleanPeople(settings.people),name]);
 function removePerson(name){
  if(confirm(`Remove ${name}? Their food log, targets and weight are kept, and come back if you add the same name again. Open tasks stay with them.`))savePeople(cleanPeople(settings.people).filter(other=>other!==name));
 }
 const longDate=()=>new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
 const label=name=>name[0].toUpperCase()+name.slice(1);

 // Reuse the existing forms and their accessible labels in focused destinations.
 $('.app-tabs').innerHTML=['home','calendar','tasks','meals','lists'].map(n=>n==='lists'?
  button(icon('shopping')+'<span>Shopping</span>','data-nav="lists" aria-label="Shopping"','nav-item'):
  button(icon(n)+`<span>${label(n)}</span>${n==='tasks'?' <b class="tasks-due hidden" id="tasksDue"></b>':''}`,`data-app="${n}"`,'nav-item')).join('');
 $('#pbAccountBtn').insertAdjacentHTML('beforebegin',button(icon('security'),'data-app="security" aria-label="Security" title="Security"','icon nav-media')+button(icon('media'),'data-app="media" aria-label="Media" title="Media"','icon nav-media'));
 $('#homeWorkspace .home-heading').insertAdjacentHTML('afterend','<nav id="listSections" class="section-tabs list-sections hidden" role="tablist" aria-label="Shopping"></nav>');
 $$('[data-media-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.mediaIcon);});
 $('.brand').innerHTML='<img src="/icon.svg" alt="" width="38" height="38">Hearth';
 $('.brand').onclick=e=>{e.preventDefault();navigate('home');};
 const taskCard=$('#taskForm').closest('article'),groceryCard=$('#groceryForm').closest('article'),pantryCard=$('#pantryForm').closest('article'),recipeCard=$('#recipeList').closest('article');
 const calendarActions=document.createElement('div');calendarActions.className='calendar-actions';$('.calendar-create').before(calendarActions);calendarActions.append($('.calendar-create'));
 const taskFilter=document.createElement('div'),taskFilterLabel=$('#taskFilter').closest('label');taskFilter.className='task-filter';taskFilterLabel.replaceWith(taskFilter);taskFilter.append(taskFilterLabel,$('#clearTasks'));taskCard.querySelector('h2').className='sr-only';
 taskCard.id='tasksPanel';groceryCard.id='groceriesPanel';pantryCard.id='pantryPanel';recipeCard.id='recipesPanel';recipeCard.tabIndex=groceryCard.tabIndex=-1;
 taskCard.dataset.destination='tasks';groceryCard.dataset.destination='shopping';pantryCard.dataset.destination='shopping';recipeCard.dataset.destination='meals';
 $('.week-plan').dataset.destination='meals';$('#dashboard').dataset.destination='home';
 $('#macroDate').value=today();
 const mealNav=$('.meal-shortcuts');mealNav.className='section-tabs';mealNav.id='mealSections';mealNav.setAttribute('role','tablist');
 mealNav.innerHTML=[['today','Today','mealTodayPanel'],['week','Week','mealWeekPanel'],['recipes','Recipes','recipesPanel']].map(([view,label,panel])=>button(label,`id="mealTab-${view}" role="tab" data-meal-view="${view}" aria-controls="${panel}"`)).join('');
 const todayPanel=document.createElement('section');todayPanel.id='mealTodayPanel';todayPanel.dataset.destination='meals';todayPanel.tabIndex=-1;
 todayPanel.innerHTML='<div class="today-meal-heading"><h2 id="todayMealHeading">Today'+String.fromCharCode(8217)+'s meals</h2><button type="button" class="button" id="planTodayMeal">+ Plan meal</button></div><div id="todayMealList" class="today-meals"></div>';
 $('#macroTracker').before(todayPanel);todayPanel.querySelector('.today-meal-heading').prepend($('.macro-day-controls'));todayPanel.querySelector('#todayMealList').insertAdjacentHTML('afterend','<section id="upcomingCooking" class="card upcoming-cooking"><h2>Upcoming cooking</h2><div id="upcomingCookingList"></div></section>');todayPanel.append($('#macroTracker'));$('#macroTracker').removeAttribute('data-destination');
 // Today reads as two parts: the day's cooking on the left, what was eaten on the right with trends after it.
 const dayControls=$('.macro-day-controls'),dayLabel=dayControls.querySelector('label'),steps=dayControls.querySelector('div'),dayHeading=$('#todayMealHeading');
 dayLabel.firstChild.replaceWith(Object.assign(document.createElement('span'),{className:'sr-only',textContent:'Day'}));
 steps.classList.add('day-steps');$('#macroDayPrev').after(dayHeading);dayControls.prepend(steps);steps.after(dayLabel);dayLabel.after($('#macroDayToday'));
 $('#planTodayMeal').insertAdjacentHTML('beforebegin','<button type="button" class="button" id="draftTodayMeals">Plan 3 days</button>');
 $('#buildShopping').insertAdjacentHTML('beforebegin','<button type="button" class="button" id="draftWeekMeals">Plan 3 days</button>');
 $('#upcomingCooking').insertAdjacentHTML('afterend','<section id="leftoversPanel" class="card hidden"><h2>Leftovers</h2><div id="leftoverBatches"></div></section>');
 const mealsColumn=document.createElement('div');mealsColumn.id='todayMealsColumn';$('#todayMealList').before(mealsColumn);
 mealsColumn.append($('#todayMealList'),$('#upcomingCooking'),$('#leftoversPanel'));
 const trends=document.createElement('div');trends.className='macro-trends';trends.append($('#macroWeek'),$('#bodyWeight'));
 // With several people, each gets a column for the day, and tabs pick whose trends and targets show below.
 $('#macroProgress').before(Object.assign(document.createElement('div'),{id:'macroPeople',className:'macro-people hidden'}));
 const personTabs=Object.assign(document.createElement('nav'),{id:'macroPersonTabs',className:'section-tabs macro-person-tabs hidden'});personTabs.setAttribute('aria-label','Whose trends and targets');
 personTabs.onclick=event=>{const tab=event.target.closest('[data-nutrition-person]');if(!tab)return;choosePerson(tab.dataset.nutritionPerson);renderMacros();recipeCards();renderWeek();[...personTabs.children].find(button=>button.dataset.nutritionPerson===currentPerson())?.focus();};
 $('#macroTracker').append(personTabs,trends,$('#macroTargetsDetails'));$('#macroTargetsDetails').open=false;
 $('#macroTargetsForm').insertAdjacentHTML('afterend','<button type="button" class="button hidden" id="loadSyncedTargets">Load synced targets</button>');
 $('#mealWeekGrid').before(Object.assign(document.createElement('nav'),{id:'mealWeekDays',className:'week-day-selector'}));$('#mealWeekDays').setAttribute('aria-label','Choose a meal day');
 for(const [view,panel] of [['today',todayPanel],['week',$('#mealWeekPanel')],['recipes',recipeCard]]){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','mealTab-'+view);}
 // What to buy and what is at home: tabs on small screens, side by side on wide ones (wide.css).
 const shoppingNav=$('#listSections');shoppingNav.insertAdjacentHTML('beforeend',[['list','To buy','groceriesPanel'],['pantry','Pantry','pantryPanel']].map(([view,label,panel])=>button(label,`id="shoppingTab-${view}" role="tab" data-shopping-view="${view}" aria-controls="${panel}"`)).join(''));
 for(const [view,panel] of [['list',groceryCard],['pantry',pantryCard]]){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','shoppingTab-'+view);}

 $('#homeWorkspace').insertAdjacentHTML('beforeend','<details id="foodActivity" class="food-activity hidden"><summary id="foodActivityHeading">Recent food changes</summary><div id="foodActivityRows"></div></details>');
 $('#homeStatus').outerHTML='<button type="button" class="storage-badge" id="homeStatus" aria-label="Household sync details"></button>';
 $('#homeStatus').onclick=()=>{$('#syncDetailsButton').click();};
 $('#taskForm [name=due]').insertAdjacentHTML('beforebegin','<select name="assignedTo" id="createAssignee" aria-label="Whose task"></select>');
 $('#taskForm').insertAdjacentHTML('beforeend',`<details class="task-options"><summary>Priority & repeat</summary><div class="form-grid"><label>Priority<select name="priority">${options(['normal','high','low'])}</select></label><label>Repeat<select name="repeat">${options(['none','daily','weekly','biweekly','monthly']).replace('>biweekly<','>every other week<')}</select></label></div><fieldset id="createRotation"><legend>Alternate between members</legend></fieldset></details><p class="error" id="taskCreateError" role="alert"></p>`);
 $('#recipeList').insertAdjacentHTML('beforebegin',`<div class="recipe-filters"><input id="recipeSearch" type="search" aria-label="Search recipes" placeholder="Find a recipe or ingredient"><select id="recipeTime" aria-label="Preparation time"><option value="0">Any cook time</option><option value="15">15 minutes or less</option><option value="30">30 minutes or less</option><option value="45">45 minutes or less</option></select><select id="recipeSort" aria-label="Sort recipes"><option value="">Best match</option><option value="protein">Most protein</option><option value="calories">Fewest calories</option><option value="time">Quickest</option></select><span class="filter-checks"><label class="check"><input id="recipeFavorites" type="checkbox"> Favorites</label><label class="check" title="Recipes with every ingredient at home"><input id="recipePantry" type="checkbox"> Can make now</label><label class="check"><input id="recipeUseSoon" type="checkbox"> Use soon</label></span></div><div id="recipeImport"></div>`);
 $('#taskFields').insertAdjacentHTML('beforeend','<fieldset id="editRotation"><legend>Alternate between members</legend></fieldset>');
 $('#inventoryFields').insertAdjacentHTML('beforeend','<label>Expiration date<input id="itemExpires" type="date"></label><label>Category<input id="itemAisle" maxlength="60" list="aisles"></label><datalist id="aisles">'+aisles.map(aisle=>'<option>'+esc(aisle)+'</option>').join('')+'</datalist>');
 $('#itemUnit').innerHTML=options(ingredientUnits);
 const more=document.createElement('details');more.id='eventMore';more.innerHTML='<summary>More options</summary>';
 const location=$('#eventLocation').closest('label'),repeat=$('#eventRepeat').closest('.form-grid');location.before(more);more.append(location,$('#eventReminder').closest('label'),repeat,$('#eventNotes').closest('label'));
 $('#eventForm').addEventListener('invalid',e=>{if(more.contains(e.target))more.open=true;},true);
 $('#pickerFilters').innerHTML=$('.recipe-filters').outerHTML.replaceAll('recipeSearch','pickerSearch').replaceAll('recipeTime','pickerTime').replaceAll('recipeSort','pickerSort').replaceAll('recipeFavorites','pickerFavorites').replaceAll('recipePantry','pickerPantry').replaceAll('recipeUseSoon','pickerUseSoon').replaceAll('Search recipes','Search recipes to plan');
 $('#recipeDialog .dialog-actions').insertAdjacentHTML('afterbegin',button(icon('star')+' Favorite','id="favoriteRecipe"','button')+button('Print recipe','id="printRecipe"','button')+button('Already cooked','id="cookMeal"','button'));
 for(const [id,name] of Object.entries({menuBtn:'menu',settingsBtn:'settings',miniPrev:'prev',miniNext:'next',prevBtn:'prev',nextBtn:'next',mealWeekPrev:'prev',mealWeekNext:'next'}))$('#'+id).innerHTML=icon(name);
 $$('[data-close]').forEach(b=>{if(b.classList.contains('icon'))b.innerHTML=icon('close');});
 function collapseMacros(container,id,summaryId){const fields=container.querySelector('.macro-target-grid'),details=document.createElement('details');details.id=id;details.className='macro-edit-details';details.innerHTML='<summary>Adjust macro values</summary>';fields.before(Object.assign(document.createElement('p'),{id:summaryId,className:'muted macro-value-summary'}));fields.before(details);details.append(fields);}
 collapseMacros($('#macroEntryForm'),'macroEntryDetails','macroEntrySummary');collapseMacros($('#recipeLogFields'),'recipeMacroDetails','recipeMacroSummary');
 $('#recipeDialog .form-grid').id='recipePlanFields';
 $('#recipeDate').closest('label').insertAdjacentHTML('afterend','<label>Meal slot<select id="recipeSlot">'+mealSlots.map(slot=>`<option value="${slot}">${slot[0].toUpperCase()+slot.slice(1)}</option>`).join('')+'</select></label>');
 $('#recipeTitle').parentElement.after(Object.assign(document.createElement('nav'),{id:'recipeIntent',className:'section-tabs'}));$('#recipeIntent').setAttribute('aria-label','Recipe action');
 // Only the wall display shows this one (wide.css); everywhere else the photo stays with the ingredients.
 $('#recipeIntent').after(Object.assign(document.createElement('div'),{id:'recipePhoto',className:'recipe-photo'}));
 $('#recipeIntent').innerHTML=[['plan','Plan'],['cook','Cook'],['log','Log eaten']].map(([intent,label])=>button(label,`data-recipe-intent="${intent}" aria-pressed="false"`)).join('');
 $('#recipeLogServings').value='1';$('#recipeLogServings').required=true;$('#recipeLogDate').required=true;
 const recipeOptions=document.createElement('details');recipeOptions.id='recipeOptions';recipeOptions.className='recipe-options';recipeOptions.innerHTML='<summary>Recipe options</summary><div class="recipe-options-actions"></div>';$('#recipeDialog .dialog-actions').before(recipeOptions);for(const id of ['favoriteRecipe','printRecipe','editRecipeBtn','deleteRecipeBtn','addIngredients','cookMeal'])recipeOptions.lastElementChild.append($('#'+id));
 for(const [container,id,label] of [['#macroTargetsForm .macro-target-grid','macroTargetCalories','Daily calories (optional)'],['#macroManualForm .macro-target-grid','macroManualCalories','Calories (optional)'],['#recipeLogFields .macro-target-grid','recipeLogCalories','Calories per serving (optional)'],['#macroEntryForm .macro-target-grid','macroEntryCalories','Calories per serving (optional)']])$(container).insertAdjacentHTML('afterbegin','<label>'+label+'<input id="'+id+'" type="number" min="0" max="9000" step="1" placeholder="From macros"></label>');
 $('#macroManualForm .macro-target-grid').insertAdjacentHTML('afterend','<label class="food-log-source">Nutrition source<select id="macroManualSource"><option value="entered">Entered values</option><option value="label">Package label</option><option value="reference">Reference data</option><option value="estimate">Estimate</option></select></label>');
 const mobileAccount=$('#accountBtn');mobileAccount.innerHTML=icon('account')+'<span>Account</span>';

 const workspaces={calendar:$('#calendarWorkspace'),home:$('#homeWorkspace'),media:$('#mediaWorkspace'),security:$('#securityWorkspace')};
 const workspace=destination=>Object.hasOwn(workspaces,destination)?workspaces[destination]:workspaces.home;
 const scrollElement=destination=>destination==='calendar'?$('#calendarContent'):workspace(destination);
 const scrollKey=()=>state.app+'/'+(sections[state.app]||'');
 const rememberScroll=()=>scrollPositions.set(scrollKey(),scrollElement(state.app).scrollTop);
 const renderedRegions=new WeakMap();
 function renderRegion(target,markup,fallback){
  const scope=activityKey(),previous=renderedRegions.get(target),sameAccount=previous?.scope===scope;
  if(sameAccount&&previous.markup===markup){
   for(const checkbox of target.querySelectorAll('input[data-check]')){
    if(checkbox.checked!==checkbox.defaultChecked)checkbox.checked=checkbox.defaultChecked;
   }
   return;
  }
  const active=document.activeElement;
  const focus=sameAccount&&target.contains(active)?ctx.focusReference(active):null;
  const openMenus=sameAccount?[...target.querySelectorAll('details[open] > summary')].map(ctx.focusReference):[];
  const scroll=target.checkVisibility()?scrollElement(state.app):null,top=scroll?.scrollTop;
  target.innerHTML=markup;
  renderedRegions.set(target,{scope,markup});
  for(const menu of openMenus){
   const summary=ctx.availableFocus(menu,target);
   if(summary)summary.parentElement.open=true;
  }
  if(focus){
   const control=ctx.availableFocus(focus,target)||(fallback?.checkVisibility()?fallback:null);
   control?.focus({preventScroll:true});
  }
  if(scroll)scroll.scrollTop=top;
 }
 const sideBySide=matchMedia('(min-width:1200px)');sideBySide.addEventListener('change',()=>applySections());
 function applySections(){
  todayPanel.classList.toggle('hidden',state.app!=='meals'||sections.meals!=='today');$('#mealWeekPanel').classList.toggle('hidden',state.app!=='meals'||sections.meals!=='week');recipeCard.classList.toggle('hidden',state.app!=='meals'||sections.meals!=='recipes');
  for(const [panel,view] of [[groceryCard,'list'],[pantryCard,'pantry']])panel.classList.toggle('hidden',state.app!=='shopping'||sections.shopping!==view&&!sideBySide.matches);
  for(const [name,selector] of [['meals','[data-meal-view]'],['shopping','[data-shopping-view]']])for(const tab of $$(selector)){const active=state.app===name&&(tab.dataset.mealView||tab.dataset.shoppingView)===sections[name];tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;}
 }
 function chooseSection(name,view){if(!(['today','week','recipes'].includes(view)&&name==='meals'||['list','pantry'].includes(view)&&name==='shopping'))return;rememberScroll();sections[name]=view;applySections();renderFoodActivity();scrollElement(state.app).scrollTop=scrollPositions.get(scrollKey())||0;}
 for(const nav of [mealNav,shoppingNav])nav.addEventListener('keydown',event=>{const tabs=[...nav.querySelectorAll('[role=tab]')],index=tabs.indexOf(document.activeElement);if(index<0||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].click();tabs[next].focus();});
 function resetPersonalDrafts(){if(viewAccount===state.homeAccount)return;viewAccount=state.homeAccount;macroEditor=null;selectedMeal=null;selectedRecipe=null;recipeIntent='plan';macroTargetsDirty=false;deletedMacro=null;sections.meals='today';sections.shopping='list';scrollPositions.clear();if(state.app==='calendar')ctx.centerCalendar?.();else scrollElement(state.app).scrollTop=0;$('#macroManualForm').reset();manualWho.reset();$('#macroEntryForm').reset();$('#macroDate').value=today();$('#macroManualError').textContent='';shoppingUI.resetForms();$('#taskForm').reset();checklists.resetCreate();$('#taskFilter').value='upcoming';$('#recipeTime').value='0';$('#pickerTime').value='0';$('#recipeSort').value='';$('#pickerSort').value='';for(const id of ['recipeSearch','pickerSearch'])$('#'+id).value='';for(const id of ['recipeFavorites','recipePantry','recipeUseSoon','pickerFavorites','pickerPantry','pickerUseSoon'])$('#'+id).checked=false;}
 let opened=false;
 function navigate(destination,refresh=true){
  // Nothing has been shown yet when Hearth opens, so there is no position to come back to.
  if(opened)rememberScroll();opened=true;
  if(!destinations.includes(destination))destination='home';
  state.app=destination;settings.destination=destination;write('hearth-settings',settings);
  $$('[data-app]').forEach(b=>{b.classList.toggle('active',b.dataset.app===destination);if(b.dataset.app===destination)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  const inLists=destination==='shopping',listsTab=$('[data-nav=lists]');
  listsTab.classList.toggle('active',inLists);if(inLists)listsTab.setAttribute('aria-current','page');else listsTab.removeAttribute('aria-current');
  $('#listSections').classList.toggle('hidden',!inLists);
  const activeWorkspace=workspace(destination);
  for(const panel of Object.values(workspaces))panel.classList.toggle('hidden',panel!==activeWorkspace);
  $('#sidebar').classList.toggle('hidden',destination!=='calendar');$('#menuBtn').classList.toggle('menu-placeholder',destination!=='calendar');document.body.classList.remove('sidebar-open');
  $$('[data-destination]').forEach(el=>el.classList.toggle('hidden',el.dataset.destination!==destination));
  $('#homeWorkspace').dataset.screen=destination;
  // Home is titled with the date. The highlighted tab already names the other pages, so theirs is for screen readers only.
  const title=$('#homeWorkspace .home-heading h1');title.classList.toggle('sr-only',destination!=='home');
  if(activeWorkspace===workspaces.home)title.textContent=destination==='home'?longDate():label(destination);
  if(!['media','security'].includes(destination))render();
  // The calendar places its own first scroll position (the current month or hour), so only restore a remembered one.
  const savedScroll=scrollPositions.get(scrollKey());if(savedScroll!=null||destination!=='calendar')scrollElement(destination).scrollTop=savedScroll||0;
  if(destination!=='security')ctx.clearSecurity();
  if(refresh&&destination==='security')ctx.loadSecurity();
  else if(refresh&&destination==='media')ctx.loadMedia();
  else if(refresh){if(destination!=='calendar')loadHome();sync();}
 }
 $$('[data-app]').forEach(b=>b.onclick=()=>navigate(b.dataset.app));
 $('[data-nav=lists]').onclick=()=>navigate('shopping');
 function rotationFields(target,selected=[]){const list=members();$('#'+target).innerHTML='<legend>Alternate between members</legend>'+list.map(m=>`<label class="check"><input type="checkbox" value="${esc(m)}" ${selected.includes(m)?'checked':''}>${esc(person(m))}</label>`).join('');$('#'+target).classList.toggle('hidden',list.length<2);}
 function updateMembers(){
  const people=JSON.stringify(taskPeople()),list=members().join('|'),assignee=$('#createAssignee'),rotation=$('#createRotation');
  const names=cleanPeople(settings.people),me=eaters()[0].label;
  renderRegion($('#peopleList'),`<li><span>${esc(me)}</span><small class="muted">This account</small></li>`+names.map(name=>`<li><span>${esc(name)}</span>${button(icon('close'),`data-remove-person="${esc(name)}" aria-label="Remove ${esc(name)}"`,'icon')}</li>`).join(''),$('#personName'));
  if(assignee.dataset.people!==people){const value=assignee.value;assignee.innerHTML=ownerOptions('');assignee.dataset.people=people;if([...assignee.options].some(option=>option.value===value))assignee.value=value;}
  if(rotation.dataset.members!==list){rotationFields('createRotation',$$('#createRotation input:checked').map(input=>input.value));rotation.dataset.members=list;}
 }
 let editingTask=false,editingAisle='';
 // An action finishes with the item, so its editor closes and hands over.
 $('#itemActions').addEventListener('click',event=>{if(event.target.closest('button,a'))$('#itemDialog').close();});
 function prepareItem(item){$('#itemActions').innerHTML=itemActions(item);if(item.unit&&!Array.from($('#itemUnit').options).some(o=>o.value===item.unit))$('#itemUnit').insertAdjacentHTML('beforeend',options([item.unit],item.unit));$('#itemUnit').value=item.unit||'each';$('#itemExpires').value=item.expires||'';$('#itemAisle').value=$('#itemAisle').dataset.shown=aisleOf(item);editingAisle=aisleOf(item)===aisleFor(item.name,item.unit)?'':item.aisle;$('#itemAisle').closest('label').classList.toggle('hidden',!['groceries','pantry'].includes(item.kind));if(item.kind==='tasks')$('#itemAssignee').innerHTML=ownerOptions(taskColumn(item,taskPeople()).id);editingTask=item.kind==='tasks';rotationFields('editRotation',item.rotation||[]);shoppingUI.prepareEdit(item);checklists.prepareEdit(item);}
 // A category is saved only when someone picks it, so a renamed item still finds its own place.
 function chosenAisle(){const field=$('#itemAisle'),value=field.value.trim();return value===field.dataset.shown?editingAisle:value===aisleFor($('#itemName').value,$('#itemUnit').value)?'':value;}
 function itemFields(){return {expires:$('#itemExpires').value,aisle:chosenAisle(),rotation:$$('#editRotation input:checked').map(e=>e.value),...(editingTask?taskOwner($('#itemAssignee').value):{}),...shoppingUI.editFields(),...checklists.editFields()};}
 let itemPhotos=new Map();
 const shortDay=day=>{const text=friendlyDay(day,today()).replace(/^(Today|Tomorrow|Yesterday)$/,d=>d.toLowerCase());return Math.abs(parseDay(day)-parseDay(today()))<300*864e5?text.replace(/^\p{L}+, /u,'').replace(/, \d{4}$/,''):text;};
 // One line per item: tapping it opens the item, where every action lives (itemActions).
 function row(item,kind,note=''){
  // The list shows what to buy (1 half gallon) with what is needed underneath; the pantry shows what is left.
  const buying=kind==='groceries'?buyingText(item,packFor(item,homeItems('pantry'))):null;
  const amount=buying?buying.buy:kind!=='pantry'||item.amount==null?'':Number(item.amount)>0?kitchenAmount(item.amount,item.unit):'Used up';
  const details=[kind==='tasks'?friendlyDay(item.due,today()):'',buying?.need&&!item.done?'Need '+buying.need:'',item.quantity,item.priority==='high'?'High priority':'',item.repeat&&item.repeat!=='none'?'Repeats '+(item.repeat==='biweekly'?'every other week':item.repeat):'',item.expires?'Expires '+shortDay(item.expires):'',item.skipped?'Skipped':'',note].filter(Boolean).join(' · ');
  const buyAgain=kind==='pantry'&&!(Number(item.amount)>0)&&!isListed(item)?button('Buy again',`data-buy-again="${esc(item.id)}" aria-label="Buy again: ${esc(item.name)}"`,'text-button buy-again'):'';
  return `<div class="list-row ${item.done?'done':''} ${kind==='tasks'&&!item.done&&item.due&&item.due<today()?'overdue':''}">${kind!=='pantry'?`<label class="checkbox-target"><input type="checkbox" aria-label="Complete ${esc(item.name)}" data-check="${esc(item.id)}" data-kind="${kind}" ${item.done?'checked':''}></label>`:''}<button type="button" class="item-open" data-edit-item="${esc(item.id)}" data-kind="${kind}" title="Open ${esc(item.name)}">${kind==='tasks'?'':itemPicture(item,itemPhotos)}<span class="item-copy"><strong>${esc(kind==='tasks'?item.name:listName(kind==='groceries'?tidyFood(item.name,item.unit).name:item.name))}</strong>${item.pending?' <span class="pending-label">Waiting to sync</span>':''}${details?` <small>${esc(details)}</small>`:''}</span>${amount?` <span class="item-amount">${esc(amount)}</span>`:''}</button>${buyAgain}${kind==='tasks'?checklists.renderRow(item):''}</div>`;
 }
 const isListed=item=>homeItems('groceries').some(row=>!row.done&&normalizedFood(row.name)===normalizedFood(item.name));
 // What can be done with an item, shown at the top of its editor. Each button keeps the data attribute its handler looks for.
 function itemActions(item){
  const id=esc(item.id),act=(label,attribute,style='button')=>button(label,`${attribute}="${id}"`,style),actions=[];
  if(item.kind==='tasks'&&!item.done){
   actions.push(act('Postpone','data-postpone'));
   if(item.repeat&&item.repeat!=='none')actions.push(act('Skip','data-skip'));
   const people=taskPeople(),own=taskColumn(item,people);
   for(const column of people)if(column.id!==own.id)actions.push(button(column.id?'Give to '+esc(column.label):'Make it household',`data-give-task="${id}" data-owner="${esc(column.id)}"`,'button'));
  }
  if(item.kind==='groceries'){
   actions.push(act('Move to pantry','data-stock'));
   if(!item.done)actions.push(`<a href="https://www.walmart.com/search?q=${encodeURIComponent(item.name)}" target="_blank" rel="noopener" class="button">Find at Walmart</a>`);
  }
  if(item.kind==='pantry'){
   if(canLogPantry(item))actions.push(act('Log eaten','data-log-pantry'));
   if(!isListed(item))actions.push(act('Add to shopping list','data-buy-again'));
   if(Number(item.amount)>0)actions.push(act('Used up','data-used-up'));
  }
  actions.push(button('Delete',`data-delete-item="${id}" data-kind="${item.kind}"`,'button danger'));
  return actions.join('');
 }
 function renderTasks(){
  const filter=$('#taskFilter').value,all=homeItems('tasks'),columns=taskPeople(),me=columns[0];
  const tasks=all.filter(t=>filter==='all'||(filter==='done'?t.done:!t.done));
  tasks.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||({high:0,normal:1,low:2}[a.priority||'normal']-{high:0,normal:1,low:2}[b.priority||'normal']));
  const restoreTaskFocus=checklists.beforeRender();
  const group=t=>t.done?'Completed':t.due&&t.due<today()?'Overdue':t.due===today()?'Today':'Later';
  // One column per person, then the household. Each keeps its overdue tasks first.
  const markup=columns.filter(column=>filter!=='mine'||column===me).map((column,index)=>{
   const own=tasks.filter(task=>taskColumn(task,columns)===column),heading='taskColumn'+index;
   const groups=['Overdue','Today','Later','Completed'].map(name=>{const list=own.filter(task=>group(task)===name);return list.length?`<div class="task-group"><h4>${name}</h4>${list.map(task=>row(task,'tasks')).join('')}</div>`:'';}).join('');
   return `<section class="task-column" aria-labelledby="${heading}"><div class="task-column-heading"><h3 id="${heading}">${esc(column.label)}</h3>${own.length?`<span>${own.length}</span>`:''}${button(icon('plus'),`data-new-task="${esc(column.id)}" aria-label="Add a task for ${esc(column.id?column.label:'the household')}" title="Add a task"`,'icon')}</div>${groups||`<p class="muted">${filter==='done'?'Nothing completed.':'Nothing to do.'}</p>`}</section>`;
  }).join('');
  const alone=columns.length===2&&filter!=='mine'?`<form id="addPersonForm" class="task-column add-person"><label for="addPerson">Add a person</label><div><input id="addPerson" maxlength="40" required placeholder="Name" autocomplete="off"><button class="button">Add column</button></div><p class="muted">They don’t need a Hearth account.</p></form>`:'';
  // The Tasks tab counts what's due today or overdue.
  const due=homeItems('tasks').filter(t=>!t.done&&t.due&&t.due<=today()).length,badge=$('#tasksDue');
  badge.innerHTML=due?`${due}<span class="sr-only"> due</span>`:'';badge.classList.toggle('hidden',!due);
  renderRegion($('#taskList'),markup+alone,$('#taskForm [name=name]'));
  restoreTaskFocus();
 }
 function recentFoods(limit){
  const recent=new Map();
  const logs=macroLogs().sort((a,b)=>String(b.createdAt||b.date).localeCompare(String(a.createdAt||a.date)));
  for(const entry of logs){
   const key=entry.name.toLowerCase();
   if(!recent.has(key))recent.set(key,entry);
   if(recent.size===limit)break;
  }
  return [...recent.values()];
 }
 // On an empty day, offer the day before's food in one tap: handy when meals repeat, such as meal prep.
 function copyDayButton(date,id){
  const before=dateKey(addDays(parseDay(date),-1)),count=logsOf(id).filter(entry=>entry.date===before).length;if(!count)return '';
  const day=friendlyDay(before,today()),label=day==='Yesterday'?'yesterday':day==='Today'?'today':day;
  return button(`Copy ${esc(label)}’s food (${count} ${count===1?'item':'items'})`,`data-copy-food-day="${before}" data-person="${esc(id)}"`);
 }
 // One person's day: what was eaten against their targets, and the foods.
 function dayLog(id,date){
  const targets=macroTargets(id),entries=logsOf(id).filter(entry=>entry.date===date).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))),totals=dayMacros(entries,date);
  const calories=dayCalories(entries,date),calorieGoal=targets?macroCalories(targets):null;
  return {targets,entries,totals,calorieGoal,
   progress:`<div class="macro-day">${macroRings({calories,totals,targets})}${targets?`<p class="macro-note">${caloriesLeft(calories,calorieGoal)}</p>`:
    eaters().length>1?`<p class="macro-note"><button type="button" class="text-button" data-open-targets data-person="${esc(id)}">Set targets</button></p>`:
    `<p class="macro-note macro-targets-prompt">Set daily targets to see what's left each day and get recipe suggestions that fit. <button type="button" class="text-button" data-open-targets>Set targets</button></p>`}</div>`,
   foods:entries.map(entry=>`<div class="macro-log-row"><span><strong>${esc(entry.name)}</strong><small>${entry.servings?`${esc(entry.servings)} serving${entry.servings===1?'':'s'} · `:''}${macroCalories(entry.macros)} kcal · ${Math.round(entry.macros.protein*10)/10} g protein · ${Math.round(entry.macros.carbs*10)/10} g carbs · ${Math.round(entry.macros.fat*10)/10} g fat</small><small>${esc(nutritionDescription(entry))}</small></span><div class="macro-log-actions">${button(icon('edit'),`data-edit-macro="${esc(entry.id)}" aria-label="Edit ${esc(entry.name)} in food log"`,'icon')}${button(icon('close'),`data-delete-macro="${esc(entry.id)}" aria-label="Remove ${esc(entry.name)} from food log"`,'icon')}</div></div>`).join('')||'<p class="muted">No food logged for this day.</p>'+copyDayButton(date,id)};
 }
 let shownEaters='';
 function renderMacros(){
  const date=macroDate(),id=currentPerson(),people=eaters(),several=people.length>1,own=dayLog(id,date),{targets,entries,calorieGoal}=own;
  const accountChanged=$('#macroTargetsForm').dataset.account!==state.homeAccount;
  if(accountChanged||!macroTargetsDirty){
   $('#loadSyncedTargets').classList.add('hidden');
   for(const name of macroNames)$('#macroTarget'+name[0].toUpperCase()+name.slice(1)).value=targets?.[name]??'';
   $('#macroTargetCalories').value=targets?.calories??'';$('#macroTargetsForm').dataset.account=state.homeAccount;
  }
  if(accountChanged){macroTargetsDirty=false;deletedMacro=null;$('#macroTargetsDetails').open=false;}
  $('#macroTargetSummary').textContent=targets?`${targets.protein} P · ${targets.carbs} C · ${targets.fat} F`:'Not set';
  $('#macroUndo').classList.toggle('hidden',!deletedMacro||deletedMacro.account!==state.homeAccount);
  renderRegion($('#macroProgress'),several?'':own.progress);
  $('#macroPeople').classList.toggle('hidden',!several);$('.macro-log-head').classList.toggle('hidden',several);
  renderRegion($('#macroPeople'),several?people.map((person,index)=>{
   const day=person.id===id?own:dayLog(person.id,date);
   return `<section class="macro-person${person.id===id?' current':''}" aria-labelledby="macroPerson${index}"><div class="task-column-heading"><h3 id="macroPerson${index}">${esc(person.label)}</h3>${button(icon('plus'),`data-log-for="${esc(person.id)}" aria-label="Log food for ${esc(person.label)}" title="Log food"`,'icon')}</div>${day.progress}<div class="macro-person-foods">${day.foods}</div></section>`;
  }).join(''):'',$('#macroTracker'));
  // The add form follows the chosen person, and whoever joins or leaves the household.
  const eating=JSON.stringify([id,people]);if(eating!==shownEaters){shownEaters=eating;manualWho.reset();}
  $('#macroPersonTabs').classList.toggle('hidden',!several);
  renderRegion($('#macroPersonTabs'),several?people.map(person=>button(esc(person.label),`data-nutrition-person="${esc(person.id)}" aria-pressed="${person.id===id}"`)).join(''):'',$('#macroTracker'));
  renderRegion($('#macroWeek'),weekChartHTML(recentDays(logsOf(id),date),{selected:date,target:calorieGoal}),$('#macroProgress'));
  const weights=bodyWeights(),dayWeight=weights.find(entry=>entry.date===date),weightInput=$('#bodyWeightInput');
  $('#bodyWeightLabel').textContent=`Weight ${date===today()?'today':'on '+parseDay(date).toLocaleDateString(undefined,{month:'short',day:'numeric'})} (lb)`;
  $('#bodyWeightSave').textContent=dayWeight?'Update':'Save';
  if(document.activeElement!==weightInput)weightInput.value=dayWeight?String(dayWeight.weight):'';
  renderRegion($('#bodyWeightTrend'),weightTrendHTML(weights,date),$('#bodyWeightInput'));
  $('#macroLogCount').textContent=entries.length?`${entries.length} logged`:'';
  renderRegion($('#macroLogList'),several?'':own.foods,$('#macroTracker'));
  const recent=recentFoods(8);
  $('.macro-recent').classList.toggle('hidden',!recent.length);
  renderRegion($('#macroRecentFoods'),recent.map(entry=>button(esc(entry.name),`data-repeat-macro="${esc(entry.id)}"`)).join(''),$('.macro-manual summary'));
  renderRecipePeople();
 }
 // Recipes can be weighed for several people at once. Until someone is picked here, it follows the food log's person.
 const recipePeopleKey=()=>'hearth-recipe-people-'+state.homeAccount;
 function recipePeople(){
  const people=eaters(),saved=read(recipePeopleKey(),null);
  if(people.length<2)return people;
  if(!Array.isArray(saved))return people.filter(person=>person.id===currentPerson());
  const chosen=people.filter(person=>saved.includes(person.id));
  return chosen.length||!saved.length?chosen:people.filter(person=>person.id===currentPerson());
 }
 const personDay=(person,date)=>{const logs=logsOf(person.id);return {...person,targets:macroTargets(person.id),consumed:dayMacros(logs,date),calories:dayCalories(logs,date)};};
 function renderRecipePeople(){
  const date=macroDate(),people=eaters(),several=people.length>1,days=recipePeople().map(person=>personDay(person,date)),ready=days.filter(day=>day.targets),without=days.filter(day=>!day.targets);
  $('#recipeFor').classList.toggle('hidden',!several);
  renderRegion($('#recipeFor .who-ate-people'),several?people.map(person=>`<label><input type="checkbox" id="recipeFor-${esc(person.id)}" value="${esc(person.id)}" ${days.some(day=>day.id===person.id)?'checked':''}><span>${esc(person.label)}</span></label>`).join(''):'',$('#recipeSearch'));
  const friendly=friendlyDay(date,today()),when=/^(Today|Tomorrow|Yesterday)$/.test(friendly)?friendly.toLowerCase():friendly;
  const left=day=>{const remaining=remainingMacros(day.targets,day.consumed);return macroNames.every(name=>remaining[name]===0)?null:`${Math.round(remaining.protein)} g protein, ${Math.round(remaining.carbs)} g carbs, and ${Math.round(remaining.fat)} g fat`;};
  const text=[];
  if(!days.length)text.push('Pick who is eating to see how each recipe fits their macros.');
  else if(ready.length===1){const amounts=left(ready[0]);text.push(amounts?`Suggestions use ${several&&ready[0].id?ready[0].label+'’s':'your'} remaining ${amounts} for ${when}.`:'Daily macro targets reached.');}
  else if(ready.length)text.push(`Suggestions balance what ${nameList(ready.map(day=>day.label))} have left for ${when}. Each recipe shows what one serving would leave them.`);
  if(without.length)text.push(several?`${nameList(without.map(day=>day.label))} ${without.length>1||without[0].label==='Me'?'have':'has'} no macro targets yet.`:'Set daily targets for macro suggestions.');
  $('#recipeRecommendationHint').textContent=text.join(' ');
  $('#recipeSetTargets').classList.toggle('hidden',!without.length);$('#recipeSetTargets').dataset.person=without[0]?.id||'';
 }
 function openMacroEditor(id,repeat=false,source=null){
  const entry=source||macroLogs().find(row=>row.id===id);if(!entry)return;
  const servings=Number(entry.servings)>=0.25&&Number(entry.servings)<=20?Number(entry.servings):1;
  const perServing=safeRecipeMacros({macros:entry.perServing})||{...Object.fromEntries(macroNames.map(name=>[name,Math.round(entry.macros[name]/servings*10)/10])),...(entry.macros.calories!=null?{calories:Math.round(entry.macros.calories/servings)}:{})};
  macroEditor={entry,repeat,account:state.homeAccount,servings,perServing};
  $('#macroEntryTitle').textContent=repeat?'Log this food again':'Edit food log';$('#macroEntrySave').textContent=repeat?'Add to log':'Save changes';
  $('#macroEntryName').value=entry.name;$('#macroEntryDate').value=repeat?macroDate():entry.date;$('#macroEntryServings').value=servings;
  for(const name of macroNames)$('#macroEntry'+name).value=perServing[name];$('#macroEntryCalories').value=perServing.calories??'';
  entryWho.reset(repeat?{}:{chosen:[entry.person||''],single:true});
  $('#macroEntryError').textContent='';$('#macroEntryDetails').open=false;$('#macroEntrySummary').textContent=nutritionSummary(perServing,entry);$('#macroEntryDialog').showModal();
 }
 // Why a recipe matches Use soon: "today", "tomorrow", "Thu, Sep 17" or "date passed".
 const soonWhen=key=>key<dateKey(new Date())?'date passed':friendlyDay(key).replace(/^(Today|Tomorrow)$/,word=>word.toLowerCase());
 function recipeCards(prefix='recipe',target='#recipeList',picking=false){const q=$('#'+prefix+'Search').value.toLowerCase().trim(),max=Number($('#'+prefix+'Time').value),fav=favorites(),pantry=homeItems('pantry').filter(i=>i.amount>0),groceries=homeItems('groceries'),soon=useSoon(pantry);
  const several=eaters().length>1,days=recipePeople().map(person=>personDay(person,picking?pickerDay:macroDate())).filter(day=>day.targets),hasNeed=days.some(day=>macroNames.some(name=>remainingMacros(day.targets,day.consumed)[name]>0));
  if(prefix==='recipe'){const count=hiddenRecipes().length;$('#recipeRestore').classList.toggle('hidden',!count);$('#restoreRecipes').textContent=`Restore ${count} deleted ${count===1?'recipe':'recipes'}`;}
  const list=visibleRecipes().map(recipe=>{
   const r={...recipe,macros:safeRecipeMacros(recipe)};
   const stock=Array.isArray(r.portions)?shoppingPreview([{recipeSnapshot:r,servings:r.servings,due:picking?pickerDay:macroDate()}],[],pantry,groceries):[];
   return {...r,needed:stock.length||r.ingredients.length,owned:stock.filter(row=>row.owned>=row.required).length,soonItems:soon.filter(item=>r.ingredients.some(name=>hasIngredient([item],name))),
    listed:stock.filter(row=>row.owned<row.required&&!row.amount).length,fit:sharedMealFit(r,days)};
  }).filter(r=>(!q||(r.name+' '+r.ingredients.join(' ')).toLowerCase().includes(q))&&(!max||r.minutes<=max)&&(!$('#'+prefix+'Favorites').checked||fav.includes(r.id))&&(!$('#'+prefix+'Pantry').checked||r.owned===r.needed)&&(!$('#'+prefix+'UseSoon').checked||r.ingredients.some(i=>hasIngredient(soon,i)))).sort((a,b)=>{
   const by=$('#'+prefix+'Sort').value,protein=r=>r.macros?Number(r.macros.protein):-Infinity,kcal=r=>r.macros?macroCalories(r.macros):Infinity;
   if(by==='protein')return protein(b)-protein(a)||a.name.localeCompare(b.name);
   if(by==='calories')return kcal(a)-kcal(b)||a.name.localeCompare(b.name);
   if(by==='time')return (Number(a.minutes)||Infinity)-(Number(b.minutes)||Infinity)||a.name.localeCompare(b.name);
   const pantryFit=b.owned/Math.max(1,b.needed)-a.owned/Math.max(1,a.needed);
   return hasNeed&&(b.fit?.score??-Infinity)-(a.fit?.score??-Infinity)||pantryFit;
  });
  renderRegion($(target),list.map((r,index)=>`<button class="recipe-button" ${picking?'data-pick':'data-recipe'}="${esc(r.id)}"><span class="recipe-art">${r.image?`<img src="${esc(r.image)}" alt="" class="recipe-thumb" loading="lazy">`:icon('meals')}</span><span><strong>${esc(r.name)} ${r.custom?'<span class="custom-badge">Custom</span>':''}</strong><small class="recipe-meta">${r.minutes} min · ${r.servings} servings${r.macros?' · '+macroCalories(r.macros)+' kcal each':''}${fav.includes(r.id)?' · Favorite':''}</small>${r.macros?`<small class="recipe-macros">${Math.round(r.macros.protein)} g protein · ${Math.round(r.macros.carbs)} g carbs · ${Math.round(r.macros.fat)} g fat</small>`:''}<small class="recipe-stock">${r.owned===r.needed?'Everything at home':`${r.owned} of ${r.needed} ingredients at home`}${r.listed?` · ${r.listed} on your list`:''}</small>${r.soonItems.length?`<small class="recipe-soon">Use soon: ${r.soonItems.slice(0,2).map(item=>esc(item.name)+' ('+esc(soonWhen(item.expires))+')').join(', ')}${r.soonItems.length>2?` and ${r.soonItems.length-2} more`:''}</small>`:''}${hasNeed&&index<3&&r.fit?.score>0?`<small class="macro-fit">Good fit${esc(r.fit.reason?' · '+r.fit.reason:' for '+nameList(r.fit.fits.filter(fit=>fit.score>0).map(fit=>fit.label)))}</small>`:''}${r.macros?days.map(day=>`<small class="recipe-effect"><b>${several?esc(day.label)+' after a serving':'After a serving'}:</b> ${esc(mealEffect(r,day.targets,day.consumed,day.calories))}</small>`).join(''):''}</span>${icon('next')}</button>`).join('')||'<p class="empty">No matching recipes.</p>',$('#'+prefix+'Search'));
 }
 const locksCookedRecipe=meal=>!!meal?.leftoverSourceId||remainingLeftovers(meal)!==null;
 const countText=count=>count+' '+(count===1?'serving':'servings');
 const mealSlot=meal=>mealSlots.includes(meal.mealSlot)?meal.mealSlot:'dinner';
 const slotLabel=meal=>mealSlot(meal).replace(/^./,letter=>letter.toUpperCase());
 const prepDayText=date=>{const day=friendlyDay(date,today());return ['Today','Tomorrow','Yesterday'].includes(day)?day.toLowerCase():'on '+day;};
 // Where a cooked portion came from: "From Sunday’s dinner". Within a week the weekday is enough.
 const sourceText=source=>{
  const day=friendlyDay(source.due,today()),gap=Math.abs(parseDay(source.due)-parseDay(today()))/864e5;
  const name=['Today','Tomorrow','Yesterday'].includes(day)?day.toLowerCase():gap<7?parseDay(source.due).toLocaleDateString(undefined,{weekday:'long'}):parseDay(source.due).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  return `From ${name}’s ${mealSlot(source)}`;
 };
 const bySlot=(a,b)=>mealSlots.indexOf(mealSlot(a))-mealSlots.indexOf(mealSlot(b));
 // withSlot:false leaves out "Breakfast ·" where the slot is already shown, as on Home's timeline.
 function mealActions(meal,{withSlot=true}={}){
  const eaten=macroLogs().filter(entry=>entry.mealId===meal.id),count=eaten.reduce((total,entry)=>total+(Number(entry.servings)||1),0);
  const primary=meal.done?(count?button('Log more',`data-eaten-meal="${meal.id}" aria-label="Log another portion of ${esc(meal.name)}"`):button('Log eaten',`data-eaten-meal="${meal.id}"`,'primary')):button('Start cooking',`data-start-meal="${meal.id}"`,'primary');
  const meals=homeItems('meals'),source=meal.leftoverSourceId?meals.find(item=>item.id===meal.leftoverSourceId):null;
  const stage=meal.leftoverSourceId?(source&&!source.done?'From meal prep '+prepDayText(source.due):source?sourceText(source):'Leftovers'):meal.done?'Cooked':cookingMeal===meal.id?'Cooking':'Planned';
  const prepped=meal.leftoverSourceId?[]:prepPortions(meal,meals),preppedText=prepped.length?` · ${countText(reservedServings(meal,meals))} prepped for ${prepped.length} ${prepped.length===1?'meal':'meals'}`:'';
  const people=eaters(),shares=people.map(person=>[person.label,entriesOf(eaten,person.id).reduce((total,entry)=>total+(Number(entry.servings)||1),0)]).filter(([,share])=>share);
  const servingsText=share=>`${quantity(share)} ${share===1?'serving':'servings'}`;
  const logged=!count?'':`<small class="meal-eaten">${icon('check')} ${people.length>1&&shares.length?'Eaten by '+shares.map(([name,share])=>`${esc(name)} (${servingsText(share)})`).join(', '):'You ate '+servingsText(count)}</small>`;
  const warning=recipeFor(meal,allRecipes())?'':'<small class="error">Choose a replacement recipe.</small>';
  const remaining=remainingLeftovers(meal);
  const portionStatus=remaining===null?'':` · ${countText(remaining)} left`;
  const leftovers=meal.done&&!meal.leftoverSourceId?button('Count leftovers',`data-count-leftovers="${esc(meal.id)}"`,'text-button')+
   (remaining>=1?button('Plan leftovers',`data-plan-leftovers="${esc(meal.id)}"`,'text-button'):''):'';
  const remove=meal.leftoverSourceId?`data-remove-leftovers="${esc(meal.id)}"`:prepped.length?`data-delete-batch="${esc(meal.id)}"`:`data-delete-item="${esc(meal.id)}" data-kind="meals"`;
  const prepAction=!meal.done&&!meal.leftoverSourceId?button('Meal prep',`data-prep-meal="${esc(meal.id)}"`,'text-button'):'';
  return '<div class="meal-flow"><small class="meal-stage">'+(withSlot?slotLabel(meal)+' &middot; ':'')+stage+preppedText+portionStatus+'</small>'+logged+warning+'<div class="meal-flow-actions">'+primary+'<details class="meal-menu"><summary data-meal-menu="'+esc(meal.id)+'" aria-label="More actions for '+esc(meal.name)+'">'+icon('menu')+'</summary><div>'+button('Edit plan',`data-edit-meal="${meal.id}"`,'text-button')+button('Move to tomorrow',`data-move-meal="${meal.id}" title="Move to ${dateKey(addDays(parseDay(meal.due||today()),1))}"`,'text-button')+(!meal.done?button('Already cooked',`data-cook="${meal.id}"`,'text-button')+button('Log eaten',`data-eaten-meal="${meal.id}"`,'text-button'):'')+prepAction+leftovers+button('Remove from plan',remove,'text-button danger')+'</div></details></div></div>';
 }
 // A batch stays on or before its first prepped portion, and a portion on or after its batch.
 function mealMoveIssue(meal,due,meals){
  const batchIssue=prepBatchIssue(meal,{...meal,due},meals);if(batchIssue)return batchIssue;
  const source=meal.leftoverSourceId&&meals.find(item=>item.id===meal.leftoverSourceId);
  return source?.due&&due<source.due?`This portion comes from the batch on ${parseDay(source.due).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}. Plan it on or after that day.`:'';
 }
 async function moveMealTo(meal,due){
  const account=state.homeAccount,issue=mealMoveIssue(meal,due,homeItems('meals'));if(issue){toast(issue);return false;}
  try{await homeChange('meals',{...meal,due});if(account===state.homeAccount)toast('Meal moved to '+parseDay(due).toLocaleDateString(undefined,{month:'short',day:'numeric'}));return true;}
  catch(error){if(account===state.homeAccount)toast(error.message||'Could not move this meal.');return false;}
 }
 async function moveMealLater(button){
  const meal=homeItems('meals').find(item=>item.id===button.dataset.moveMeal);if(!meal)return;
  const account=state.homeAccount,due=dateKey(addDays(parseDay(meal.due||today()),1));
  if(mealMoveIssue(meal,due,homeItems('meals')))return moveMealTo(meal,due);
  button.disabled=true;
  try{await moveMealTo(meal,due);}
  finally{button.disabled=false;if(account===state.homeAccount){const summary=$$('[data-meal-menu]').find(item=>item.dataset.mealMenu===meal.id&&item.checkVisibility());(summary||$('#mealTab-'+sections.meals)).focus({preventScroll:true});}}
 }
 function plannedMealCard(meal){const image=(meal.recipeSnapshot||recipeFor(meal,allRecipes()))?.image;return '<div class="planned-meal'+(image?' has-photo':'')+'">'+(image?'<img class="planned-meal-photo" src="'+esc(image)+'" alt="" loading="lazy">':'')+button(esc(meal.name),`data-planned-meal="${meal.id}"`,'text-button')+'<small>'+esc(countText(Number(meal.servings)))+'</small>'+mealActions(meal)+'</div>';}
 function cookingRows(start){
  const end=dateKey(addDays(parseDay(start),2));
  const upcoming=homeItems('meals').filter(meal=>!meal.done&&meal.due>start&&meal.due<=end).sort((a,b)=>a.due.localeCompare(b.due)||bySlot(a,b));
  return upcoming.map(meal=>{
   const day=meal.due===today()?'Today':parseDay(meal.due).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
   return '<div class="upcoming-meal"><small>'+esc(day)+' &middot; '+slotLabel(meal)+'</small>'+button(esc(meal.name),`data-start-meal="${esc(meal.id)}" aria-label="Start cooking ${esc(meal.name)}"`,'text-button')+'</div>';
  }).join('')||'<p class="muted">Nothing else to cook in the next two days.</p>';
 }
 function renderToday(){
  const date=macroDate(),meals=homeItems('meals').filter(meal=>meal.due===date).sort(bySlot),tab=$('#mealTab-today');
  $('#macroDayToday').classList.toggle('hidden',date===today());
  $('#todayMealHeading').textContent=date===today()?"Today's meals":parseDay(date).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
  renderRegion($('#todayMealList'),meals.map(plannedMealCard).join('')||'<div class="today-empty card"><p>No meals planned'+(date===today()?' today':'')+'.</p><div>'+button('Plan a meal','data-plan-shown-day','button')+button('Log a food','id="jumpToFoodLog"','text-button')+'</div></div>',tab);
  const upcoming=cookingRows(date);renderRegion($('#upcomingCookingList'),upcoming,tab);
  // An empty Upcoming cooking card only repeats Home's Coming up, so it steps aside on Meals → Today.
  $('#upcomingCooking').classList.toggle('hidden',!upcoming.includes('class="upcoming-meal"'));
  renderLeftoverBatches();
 }
 function renderLeftoverBatches(){
  const batches=homeItems('meals').filter(meal=>remainingLeftovers(meal)>0).sort((a,b)=>String(b.due).localeCompare(String(a.due)));
  $('#leftoversPanel').classList.toggle('hidden',!batches.length);
  renderRegion($('#leftoverBatches'),batches.map(meal=>{
   const count=remainingLeftovers(meal);
   return `<div class="leftover-batch"><div><strong>${esc(meal.name)}</strong><small class="muted">${countText(count)} left</small></div><div>
    ${button('Update count',`data-count-leftovers="${esc(meal.id)}"`,'text-button')}
    ${count>=1?button('Plan leftovers',`data-plan-leftovers="${esc(meal.id)}"`,'button'):''}</div></div>`;
  }).join(''),$('#mealTab-today'));
 }
 function logMealEaten(meal){
  const recipe=recipeFor(meal,allRecipes());if(!recipe){openPicker(meal.due,meal);return;}
  const values=safeRecipeMacros(recipe),macros=values||{protein:0,carbs:0,fat:0};
  openMacroEditor(null,true,{name:meal.name,mealId:meal.id,recipeId:recipe.id,date:today(),servings:1,perServing:macros,macros,...nutritionProvenance(recipe)});
  $('#macroEntryTitle').textContent='Log your portion';$('#macroEntryDate').value=today();
  if(!values){$('#macroEntryDetails').open=true;$('#macroEntrySummary').textContent='Enter macros for this food before logging.';for(const name of macroNames)$('#macroEntry'+name).value='';}
 }
 function startMeal(meal){
  const recipe=recipeFor(meal,allRecipes());
  if(!recipe)return openPicker(meal.due,meal);
  const scope=activityKey();
  cooking.open(recipe,meal.servings,()=>{if(sameScope(scope))cook(meal,recipe);},portionPlan(meal,homeItems('meals')));
  cookingMeal=meal.id;
  renderWeek();dashboard();
 }
 $('#cookingDialog').addEventListener('close',()=>{if(cookingMeal){cookingMeal=null;renderWeek();dashboard();}});
 function renderWeek(){const first=state.mealWeek,dates=Array.from({length:7},(_,i)=>addDays(first,i));
  // Shopping needs come from meals still to cook this week; with none, the button would only say so.
  $('#buildShopping').classList.toggle('hidden',!homeItems('meals').some(meal=>!meal.done&&meal.due>=dateKey(first)&&meal.due<dateKey(addDays(first,7))));if(!dates.some(date=>dateKey(date)===weekDay))weekDay=dates.some(date=>dateKey(date)===today())?today():dateKey(first);$('#mealWeekTitle').textContent=dateRange(first,addDays(first,6));
  // Each day shows a dot per planned meal (up to three), so empty days stand out while planning.
  const plannedOn=key=>homeItems('meals').filter(meal=>meal.due===key).length;
  renderRegion($('#mealWeekDays'),dates.map(date=>{const key=dateKey(date),count=plannedOn(key);return button('<span>'+esc(date.toLocaleDateString(undefined,{weekday:'short'}))+'</span><strong>'+date.getDate()+'</strong><i class="week-day-dots" aria-hidden="true">'+'<b></b>'.repeat(Math.min(count,3))+'</i>',`data-week-day="${key}" aria-pressed="${key===weekDay}" aria-label="${esc(date.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'}))}, ${count?count+(count===1?' meal':' meals'):'nothing planned'}"`);}).join(''),$('#mealWeekPrev'));
  const lastWeek=new Set(dates.map(date=>dateKey(addDays(date,-7))));$('#repeatMealWeek').classList.toggle('hidden',!homeItems('meals').some(meal=>lastWeek.has(meal.due)));
  const recipes=allRecipes(),dayTotal=meals=>{const n=dayNutrition(meals,meal=>recipeFor(meal,recipes));return n.counted?`<small class="meal-day-total" title="One serving of each planned meal${n.counted<n.total?`; ${n.total-n.counted} without nutrition`:''}">${n.calories.toLocaleString()}${n.counted<n.total?'+':''} kcal · ${n.protein} g protein</small>`:'';};
  const planned=weekNutrition(dates.map(date=>homeItems('meals').filter(meal=>meal.due===dateKey(date))),meal=>recipeFor(meal,recipes)),targets=macroTargets(),goal=targets?macroCalories(targets):null;
  $('#mealWeekSummary').textContent=planned?`Planned meals average ${planned.calories.toLocaleString()} kcal · ${planned.protein} g protein a day over ${planned.days} ${planned.days===1?'day':'days'}.${goal?` ${eaters().length>1?personLabel(currentPerson())+'’s daily':'Daily'} target ${goal.toLocaleString()} kcal.`:''}`:'';
  $('#mealWeekSummary').classList.toggle('hidden',!planned);
  renderRegion($('#mealWeekGrid'),dates.map(date=>{const key=dateKey(date),meals=homeItems('meals').filter(meal=>meal.due===key).sort(bySlot);return `<section class="meal-day ${key===today()?'is-today':''} ${key===weekDay?'selected-day':''}" data-day="${key}"><strong>${esc(date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))}${dayTotal(meals)}</strong>${meals.map(meal=>plannedMealCard(meal).replace('<div class="planned-meal','<div draggable="true" data-drag-meal="'+esc(meal.id)+'" class="planned-meal')).join('')}${button(icon('plus')+' Plan',`data-plan-day="${key}"`)}${meals.length?button('Clear day',`data-clear-day="${key}" aria-label="Clear meals on ${esc(date.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'}))}"`,'text-button meal-day-clear'):''}</section>`;}).join(''),$('#mealTab-week'));
  renderToday();
 }
 // Today: one timeline for events and meals, a short to-do list, and quick summaries.
 const todayBoard=createTodayBoard({state,$,read,homeItems,displayEvents,allRecipes,chip,cookingRows,mealActions,renderRegion,nutrition:()=>eaters().map(person=>({label:person.label,logs:logsOf(person.id),targets:macroTargets(person.id)})),mealSlot,slotLabel,button,icon,today,taskGroups(tasks){
  const columns=taskPeople();
  return columns.map(column=>({label:column.label,tasks:tasks.filter(task=>taskColumn(task,columns)===column)})).filter(group=>group.tasks.length);
 }});
 function dashboard(){todayBoard.render();}
 function render(){resetPersonalDrafts();if(state.app==='home')$('#homeWorkspace .home-heading h1').textContent=longDate();queueMicrotask(syncPlannedShopping);updateMembers();const status=state.shared?(state.homeSyncError?(unreachable(state.homeSyncError)?(state.homePending?'Offline · changes will sync later':'Offline · showing what’s saved here'):'Sync needs attention: '+state.homeSyncError):state.homePending?'Changes waiting to sync':!state.homeReady?'Connecting to household…':'Household synced'):'Saved on this device';$('#homeStatus').textContent=status;$('#homeStatus').setAttribute('aria-label',status+', sync details');$('#homeStatus').classList.toggle('settled',!state.homeSyncError&&!state.homePending);renderTasks();itemPhotos=photosByFood([...homeItems('pantry'),...homeItems('groceries')]);shoppingUI.render();for(const [id,kind] of [['#clearTasks','tasks'],['#clearGroceries','groceries']])$(id).classList.toggle('hidden',!homeItems(kind).some(item=>item.done));renderWeek();renderMacros();recipeCards();dashboard();applySections();renderFoodActivity();if(state.app==='calendar')ctx.renderCalendar?.();$('#recipeImport').innerHTML=state.shared&&read('hearth-home',{}).recipes?.length?button('Import recipes from this device','id="importRecipes"','text-button'):'';}

 function openPicker(day,meal=null){pickerDay=day;selectedMeal=meal;$('#pickerDate').textContent='Planning for '+parseDay(day).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});recipeCards('picker','#pickerRecipes',true);$('#pickerDialog').showModal();$('#pickerSearch').focus();}
 function openRecipe(id,day=today(),meal=null,intent='plan'){
  const recipe=meal?.recipeSnapshot||allRecipes().find(row=>row.id===id)||recipeFor(meal||{recipeId:id},allRecipes());if(!recipe){openPicker(day,meal);toast('Choose a replacement recipe for this meal.');return;}
  selectedRecipe=recipe;selectedMeal=meal;recipeIntent=intent;$('#recipeTitle').textContent=recipe.name;$('#recipeServings').value=meal?.servings||recipe.servings;$('#recipeDate').value=day;
  $('#recipeSlot').value=meal?mealSlot(meal):'dinner';
  const prep=meal&&!meal.done&&!meal.leftoverSourceId?mealPrepSettings(meal,homeItems('meals')):null;
  prepDays=new Set(prep?.days||[]);$('#recipePrepSlot').value=prep?.mealSlot||'lunch';$('#recipePrepServings').value=String(prep?.servings||1);
  if(prep)$('#recipeServings').value=prep.cookDayServings;$('#recipePrep').open=!!prep;
  recipePlanBefore=meal?itemSignature(homeItems('meals').find(row=>row.id===meal.id)):null;
  const macros=safeRecipeMacros(recipe);$('#recipeLogCalories').value=macros?.calories??'';$('#recipeLogDate').value=today();$('#recipeLogServings').value='1';$('#recipeLogError').textContent='';for(const name of macroNames)$('#recipeLog'+name[0].toUpperCase()+name.slice(1)).value=macros?.[name]??'';
  $('#recipeMacroDetails').open=!macros;$('#recipeMacroSummary').textContent=macros?nutritionSummary(macros,recipe):'Enter the macros for this food before logging.';$('#recipeOptions').open=false;recipeWho.reset();$('#recipeDetails').replaceChildren();renderRecipe();$('#recipeDialog').showModal();
 }
 function openMeal(meal,intent='plan'){openRecipe(meal.recipeId,meal.due,meal,intent);}
 function setRecipeIntent(intent){if(!['plan','cook','log'].includes(intent))return;recipeIntent=intent;if(selectedMeal)$('#recipeServings').value=intent==='plan'&&prepDays.size?mealPrepSettings(selectedMeal,homeItems('meals'))?.cookDayServings??selectedMeal.servings:selectedMeal.servings;renderRecipe();}
 // Meal prep lives in the plan view: the batch's own servings plus one portion per chosen day.
 let prepDays=new Set();
 const canPrep=()=>recipeIntent==='plan'&&!selectedMeal?.done&&!selectedMeal?.leftoverSourceId;
 const slotPlural=(slot,count)=>count===1?slot:slot==='lunch'?'lunches':slot+'s';
 function prepState(){
  const servings=Number($('#recipePrepServings').value),days=canPrep()?[...prepDays].sort():[];
  return {days,servings:Number.isFinite(servings)&&servings>0?servings:1,mealSlot:$('#recipePrepSlot').value};
 }
 function renderPrep(){
  const visible=canPrep(),base=$('#recipeDate').value;
  $('#recipePrep').classList.toggle('hidden',!visible);
  if(!visible||!isDateKey(base))return;
  for(const day of prepDays)if(day<base)prepDays.delete(day);
  const slot=$('#recipePrepSlot').value,cookSlot=$('#recipeSlot').value;
  if(slot===cookSlot)prepDays.delete(base);
  $('#recipePrepDays').innerHTML=Array.from({length:8},(_,index)=>dateKey(addDays(parseDay(base),index))).map(day=>{
   const date=parseDay(day),blocked=day===base&&slot===cookSlot,label=friendlyDay(day,today());
   return `<button type="button" class="prep-day" data-prep-day="${day}" aria-pressed="${prepDays.has(day)}" ${blocked?'disabled title="The cooking day already has this meal"':''} aria-label="${esc(label)}"><small>${esc(date.toLocaleDateString(undefined,{weekday:'short'}))}</small><strong>${date.getDate()}</strong></button>`;
  }).join('');
  const {days,servings}=prepState(),own=Number($('#recipeServings').value)||1,total=own+servings*days.length;
  $('#recipeServingsLabel').textContent=days.length?'Servings on the cooking day':'Servings';
  const freeze=freezeDays(base,days),names=freeze.map(day=>parseDay(day).toLocaleDateString(undefined,{weekday:'long'})),list=names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0];
  $('#recipePrepFreeze').textContent=freeze.length?`Cooked food keeps 3–4 days in the fridge. Freeze ${freeze.length===1?'the portion':'the portions'} for ${list} on cooking day and thaw ${freeze.length===1?'it':'each one'} in the fridge the night before.`:'';
  $('#recipePrepFreeze').classList.toggle('hidden',!freeze.length);
  $('#recipePrepSummary').textContent=days.length?`Cooking ${quantity(total)} servings · ${days.length} ${slotPlural(slot,days.length)} prepped`:'Cook once, eat it on more days';
 }
 // Servings to cook: the planned meal plus any meal-prep portions.
 const recipeCount=recipe=>{const prepped=prepState();return Math.max(1,Math.min(20,(Number($('#recipeServings').value)||recipe.servings)+prepped.servings*prepped.days.length));};
 const ingredientItems=(recipe,count)=>recipe.portions.map(portion=>'<li>'+esc(ingredientLine(portion.amount*count/recipe.servings,portion.unit,portion.name))+'</li>').join('');
 // A wide window has room for the ingredients and method beside the plan, so they start open there.
 const wideRecipe=matchMedia('(min-width:901px)');
 function renderRecipe(){
  if(!selectedRecipe)return;renderPrep();const recipe=selectedRecipe,count=recipeCount(recipe),values=safeRecipeMacros(recipe),expanded=$('#recipeMethod')?.open;
  const macros=values?'<p class="recipe-macro-summary">'+esc(nutritionSummary(values,recipe))+'</p>':'<p class="muted">'+esc(nutritionDescription(recipe))+'. Enter values when you log a portion.</p>';
  const source=recipeSourceUrl(recipe.sourceUrl);
  const sourceLink=source?`<p><a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Original recipe</a></p>`:'';
  $('#recipePhoto').innerHTML=recipe.image?'<img src="'+esc(recipe.image)+'" alt="">':'';
  $('#recipeDetails').innerHTML=macros+sourceLink+'<details id="recipeMethod" '+(recipeIntent==='cook'||(expanded??wideRecipe.matches)?'open':'')+'><summary>Ingredients & method ('+count+' servings)</summary>'+(recipe.image?'<div class="recipe-hero"><img src="'+esc(recipe.image)+'" alt=""></div>':'')+(recipe.imagePage?'<p class="recipe-image-credit"><a href="'+esc(recipe.imagePage)+'" target="_blank" rel="noopener noreferrer">Photo: '+esc(recipe.imageCredit||'Wikimedia Commons')+'</a></p>':'')+'<div class="recipe-columns"><section><h3>Ingredients for '+count+'</h3><ul>'+ingredientItems(recipe,count)+'</ul></section><section><h3>Method</h3><p class="muted">Directions describe the original '+recipe.servings+' servings.</p><ol>'+recipe.steps.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol></section></div></details>';
  if(recipeIntent==='plan'&&!selectedMeal?.done){
   const stock=shoppingPreview([{recipeSnapshot:recipe,servings:count,due:$('#recipeDate').value}],[],homeItems('pantry'),homeItems('groceries'));
   const missing=stock.filter(row=>row.amount>0);
   const different=stock.filter(row=>row.warning);
   $('#recipeDetails').insertAdjacentHTML('afterbegin',`<p class="muted">${missing.length?`${missing.length} ingredients to add to shopping if these quantities are still missing.`:'Pantry and shopping list cover these servings.'}${different.length?' Check the units for '+esc(different.map(row=>row.name).join(', '))+'.':''}</p>`);
  }
  const editable=recipe.custom&&allRecipes().some(row=>row.id===recipe.id),builtIn=!recipe.custom&&recipes.some(row=>row.id===recipe.id)&&!hiddenRecipes().includes(recipe.id);$('#deleteRecipeBtn').classList.toggle('hidden',!editable&&!builtIn);$('#editRecipeBtn').classList.toggle('hidden',!editable);$('#favoriteRecipe').setAttribute('aria-pressed',String(favorites().includes(recipe.id)));$('#planRecipe').textContent=selectedMeal?'Save meal':'Plan this meal';
  $('#recipePlanFields').classList.toggle('hidden',recipeIntent==='log');$('#recipeDate').closest('label').classList.toggle('hidden',recipeIntent!=='plan');$('#recipeServings').disabled=locksCookedRecipe(selectedMeal)||recipeIntent==='cook'&&!!selectedMeal;
  $('#recipeSlot').closest('label').classList.toggle('hidden',recipeIntent!=='plan');
  $('#recipeLogFields').classList.toggle('hidden',recipeIntent!=='log');$('#recipeDetails').classList.toggle('hidden',recipeIntent==='log');$('#planRecipe').classList.toggle('hidden',recipeIntent!=='plan');$('#startCooking').classList.toggle('hidden',recipeIntent!=='cook'||!!selectedMeal?.done);$('#cookMeal').classList.toggle('hidden',recipeIntent!=='cook'||!selectedMeal||!!selectedMeal.done);
  for(const tab of $$('[data-recipe-intent]'))tab.setAttribute('aria-pressed',String(tab.dataset.recipeIntent===recipeIntent));
 }

 async function syncPlannedShopping(){
  if(autoShoppingBusy||!state.homeReady||$('#previewDialog').open||state.shared&&state.householdSyncBlocked)return;
  const signature=state.homeAccount+today()+JSON.stringify(['meals','pantry','groceries','recipes'].map(homeItems));
  if(signature===autoShoppingSignature)return;autoShoppingSignature=signature;
  const changes=plannedShoppingChanges(homeItems('meals'),allRecipes(),homeItems('pantry'),homeItems('groceries'));
  if(!changes.length)return;autoShoppingBusy=true;
  try{await saveFoodChange('Added missing ingredients to shopping',changes,{undoable:false});}catch(error){toast(error.message);}finally{autoShoppingBusy=false;queueMicrotask(syncPlannedShopping);}
 }
 function snapshot(){return kinds.flatMap(k=>homeItems(k).map(i=>({id:i.id,updated_at:i.updated_at||null}))).sort((a,b)=>a.id.localeCompare(b.id));}
 function foodActivity(){
  const entries=read(activityKey(),[]);
  return Array.isArray(entries)?entries:[];
 }
 function foodChangeDescription(before,after){
  const item=after||before;
  if(item.kind==='meals')return item.name+' · '+(item.done?'Cooked':countText(Number(item.servings))+' on '+item.due);
  const amount=row=>row?`${Number(row.amount)||0} ${row.unit||'each'}`:'—';
  return `${item.name} · ${item.kind==='pantry'?'Pantry':'Shopping'} · ${amount(before)} → ${amount(after)}`;
 }
 function acknowledgedRows(entry){
  if(entry.after)return entry.after;
  const result=entry.operationId&&ctx.householdOperationResult?.(entry.operationId);
  if(!result)return null;
  return entry.ids.map(id=>result.items.find(item=>item.id===id)||null);
 }
 function renderFoodActivity(){
  const panel=$('#foodActivity'),rows=$('#foodActivityRows'),entries=foodActivity();
  let acknowledged=false;
  for(const entry of entries){
   const result=entry.operationId&&ctx.householdOperationResult?.(entry.operationId);
   if(!result)continue;
   if(entry.before)entry.after=acknowledgedRows(entry);
   delete entry.operationId;acknowledged=true;
  }
  if(acknowledged)write(activityKey(),entries);
  const visible=['meals','shopping'].includes(state.app)&&entries.length>0;
  panel.classList.toggle('hidden',!visible);
  if(!visible){panel.open=false;rows.replaceChildren();return;}
  const latest=entries.find(entry=>entry.before)||entries[0],scope=activityKey();
  if(panel.dataset.scope!==scope){panel.open=false;panel.dataset.scope=scope;}
  const after=acknowledgedRows(latest);
  const pending=entries.some(entry=>entry.operationId&&ctx.householdOperationPending?.(entry.operationId));
  const markup=entries.map(entry=>{
   const date=new Date(entry.date).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
   const status=entry.operationId?(ctx.householdOperationPending?.(entry.operationId)?' · Check sync status':' · Sync result unavailable'):'';
   return `<article><strong>${esc(entry.title)}</strong><small>${esc(date+status)}</small><ul>${entry.details.map(line=>'<li>'+esc(line)+'</li>').join('')}</ul></article>`;
  }).join('')+
   (pending?button('View sync details','id="foodActivitySync"','text-button'):
    after&&latest.before&&!foodUndoBusy?button('Undo latest food change','id="foodActivityUndo"','button'):'');
  if(rows.dataset.markup===markup&&rows.firstElementChild)return;
  const focused=rows.contains(document.activeElement)?document.activeElement.id:null;
  rows.innerHTML=markup;rows.dataset.markup=markup;
  const undo=$('#foodActivityUndo');if(undo)undo.onclick=undoFoodChange;
  const syncButton=$('#foodActivitySync');if(syncButton)syncButton.onclick=()=>$('#syncDetailsButton').click();
  if(focused)(document.getElementById(focused)||$('#foodActivityHeading')).focus({preventScroll:true});
 }
 async function saveFoodChange(title,changes,{undoable=true,notes=[],expected=snapshot(),retireUndo=false}={}){
  if(!changes.length)return null;
  const scope=activityKey(),before=changes.map(({item})=>({item:homeItems(item.kind).find(row=>row.id===item.id)||null}));
  const result=await batch(title,changes,expected);
  if(!sameScope(scope))return null;
  const after=changes.map(({item,remove})=>remove?null:result?.result?.items?.find(row=>row.id===item.id)||homeItems(item.kind).find(row=>row.id===item.id)||item);
  const entry={title,date:Date.now(),details:[...changes.map((change,index)=>foodChangeDescription(before[index].item,after[index])),...notes]};
  if(result?.status==='pending')entry.operationId=result.operationId;
  if(undoable){entry.before=before;entry.ids=changes.map(({item})=>item.id);if(!entry.operationId)entry.after=after;}
  const history=foodActivity().slice(0,9).map(record=>{
   if(!undoable&&!retireUndo)return record;
   const {before,after,ids,...summary}=record;return summary;
  });
  const saved=write(scope,[entry,...history]);
  renderFoodActivity();
  return {pending:result?.status==='pending',activitySaved:saved!==false};
 }
 async function undoFoodChange(){
  if(foodUndoBusy)return;
  const scope=activityKey(),entry=foodActivity().find(record=>record.before);
  if(!entry?.before)return;
  foodUndoBusy=true;$('#foodActivityUndo').disabled=true;
  try{
   const after=acknowledgedRows(entry);
   if(!after||entry.operationId&&ctx.householdOperationPending?.(entry.operationId))throw Error('Wait for this change to sync before undoing it.');
   const home=currentHome(),changes=reverseFoodChanges(entry.before,after,home);
   if(!changes.some(({item})=>item.kind!=='groceries')){
    const revised=applyChanges(home,changes),keys=new Set(changes.map(({item})=>ingredientKey(item)));
    if(plannedShoppingChanges(revised.meals,allRecipes(),revised.pantry,revised.groceries).some(({item})=>keys.has(ingredientKey(item)))){
     throw Error('Planned meals still need these ingredients. Edit those plans to change what you need.');
    }
   }
   const result=await saveFoodChange('Undid '+entry.title,changes,{undoable:false,retireUndo:true});
   if(result&&sameScope(scope))toast(result.pending?'Undo queued for sync.':'Food change undone.');
  }catch(error){if(sameScope(scope))toast(error.message);}
  finally{
   foodUndoBusy=false;renderFoodActivity();
   if(sameScope(scope)){
    const undo=$('#foodActivityUndo');if(undo)undo.disabled=false;
    (undo||$('#foodActivityHeading')).focus({preventScroll:true});
   }
  }
 }
 async function batch(label,changes,expected=snapshot()){
  if(!changes.length){toast('Nothing to change.');return;}
  if(state.shared&&ctx.householdBatch)return ctx.householdBatch(label,changes,expected);
  if(state.shared&&state.homeAccount==='device')throw Error('Reconnect your Google account before changing shared items.');
  if(state.shared&&outbox.forAccount(state.homeAccount).some(o=>o.status==='failed'))throw Error('Open Sync details to discard the failed operation, then refresh and review again.');const actor=state.shared?state.homeAccount:'device';changes=changes.map(c=>({...c,item:{...c.item,createdBy:c.item.createdBy||actor,updatedBy:actor,completedBy:c.item.done?actor:null}}));
  if(!state.shared){const next=applyChanges(state.home,changes);localStorage.setItem('hearth-home',JSON.stringify(next));state.home=next;render();if(ctx.syncPocketBaseBatch)ctx.syncPocketBaseBatch(changes);return;}
  state.homeGeneration=(state.homeGeneration||0)+1;const op=enqueue({type:'batch',action:'apply',item:{name:label},changes,expected,account:state.homeAccount,shared:true});render();await flushQueue();const pending=outbox.rows.find(o=>o.id===op.id);if(pending?.status==='failed'){outbox.remove(op.id);render();throw Error(pending.error);}if(pending)toast('Saved offline · waiting to sync');
 }
 function showPreview(title,description,rows,build,warnings=[],afterSave=null,confirmLabel='Confirm changes'){preview={title,rows,build,afterSave,scope:activityKey(),fingerprint:fingerprint(currentHome()),warnings};$('#previewTitle').textContent=title;$('#confirmPreview').textContent=confirmLabel;$('#previewDescription').textContent=description;$('#previewError').textContent='';$('#previewWarnings').classList.toggle('hidden',!warnings.length);$('#previewWarnings').textContent=warnings.join(' ');// Rows with a group label (such as ingredients already covered) collapse under it; inputs keep their row index.
  const previewRow=(r,i)=>`<div class="preview-row"><span><strong>${esc(listName(r.name))}</strong><small>${esc(r.note||'')}${r.expires?' · Expires '+esc(r.expires):''}</small></span><span class="quantity-input"><input type="number" aria-label="${esc(r.name)} quantity" data-preview="${i}" min="0" max="${r.maximum??100000}" step="0.01" value="${r.amount}" required><span>${esc(r.unit||'each')}</span></span></div>`;
  const indexed=rows.map((r,i)=>[r,i]),groups=[...new Set(rows.map(r=>r.group).filter(Boolean))];
  $('#previewRows').innerHTML=(indexed.filter(([r])=>!r.group).map(([r,i])=>previewRow(r,i)).join('')+groups.map(label=>{const members=indexed.filter(([r])=>r.group===label);return `<details class="preview-group"><summary>${esc(label)} (${members.length})</summary>${members.map(([r,i])=>previewRow(r,i)).join('')}</details>`;}).join(''))||'<p class="muted">No pantry quantities to deduct. You can still mark this meal cooked.</p>';$('#confirmPreview').disabled=false;$('#previewDialog').showModal();}
 $('#previewDialog').addEventListener('close',()=>queueMicrotask(syncPlannedShopping));
 $('#previewForm').onsubmit=async event=>{
  event.preventDefault();const draft=preview,confirm=$('#confirmPreview'),dialog=$('#previewDialog');confirm.disabled=true;
  try{
   if(!draft||!sameScope(draft.scope)||draft.fingerprint!==fingerprint(currentHome()))throw Error('Food quantities or plans changed. Reopen this preview to review the latest values.');
   const rows=draft.rows.map((row,index)=>({...row,amount:$(`[data-preview="${index}"]`).valueAsNumber}));
   if(rows.some(row=>!Number.isFinite(row.amount)||row.amount<0||row.amount>(row.maximum??100000)))throw Error('Check the quantities.');
   const changes=draft.build(rows);
   if(!changes.length){$('#previewError').textContent='Enter a positive quantity to make a change.';return;}
   const result=await saveFoodChange(draft.title,changes,{notes:draft.warnings});
   if(!result||preview!==draft||!dialog.open)return;
   dialog.close();
   toast(`${draft.title}. ${result.pending?'Waiting to sync.':result.activitySaved?'See Recent food changes.':'Saved.'}`);
   draft.afterSave?.();
  }catch(error){if(preview===draft&&dialog.open)$('#previewError').textContent=error.message;}
  finally{if(preview===draft)confirm.disabled=false;}
 };
 async function cook(meal,startedRecipe=null){
  if(!meal)return;
  const current=homeItems('meals').find(row=>row.id===meal.id);
  if(current?.done)return toast('This meal is already marked cooked.');
  const recipe=current&&recipeFor(current,allRecipes());
  if(itemSignature(current)!==itemSignature(meal)||startedRecipe&&itemSignature(startedRecipe)!==itemSignature(recipe)){
   return toast('This meal changed while it was open. Reopen it to review the recipe and servings.');
  }
  try{
   const {rows,warnings}=cookingPreview(current,allRecipes(),homeItems('pantry'));
   const cooked={...current,done:true};
   // With nothing in the pantry to deduct there is nothing to review: mark it cooked and go on to logging.
   if(!rows.length){
    const title='Made '+current.name;let result;
    try{result=await saveFoodChange(title,[{item:cooked}],{notes:warnings});}catch(error){toast(error.message);return;}
    if(!result)return;
    toast(`${title}. Nothing in the pantry to deduct. ${result.pending?'Waiting to sync.':result.activitySaved?'See Recent food changes.':'Saved.'}`);
    logMealEaten(cooked);
    return;
   }
   showPreview('Made '+current.name,`Review pantry amounts for ${current.servings} servings. Stock with the earliest expiration comes first.`,
    rows.map(row=>({...row,note:'Available '+row.maximum+' '+row.unit})),
    adjusted=>[...adjusted.filter(row=>row.amount>0).map(row=>({item:{...homeItems('pantry').find(item=>item.id===row.id),amount:quantity(row.maximum-row.amount)}})),{item:cooked}],
    warnings,()=>logMealEaten(cooked));
  }catch(error){toast(error.message);openPicker(current.due,current);}
 }
 async function complete(kind,item,done,skipped=false){if(!item)return;try{if(kind==='tasks'&&done&&!item.done){const changes=(await advanceChore(item,skipped,ctx.currentMember?.())).filter((c,i)=>i===0||!homeItems('tasks').some(t=>t.id===c.item.id));await batch(skipped?'Skip chore':'Complete chore',changes);}else await homeChange(kind,{...item,done});}catch(e){toast(e.message);render();}}
 async function migrateLocal(){const old=read('hearth-home',{}),legacy=read('hearth-custom-recipes',[]);let changed=false;old.recipes||=[];for(const r of old.legacyRecipeMigrationComplete?[]:legacy){const id=await stableUUID('legacy-recipe|'+r.id);if(!old.recipes.some(x=>x.id===id)){old.recipes.push({...r,id,kind:'recipes'});changed=true;}}if(!old.legacyRecipeMigrationComplete){old.legacyRecipeMigrationComplete=true;changed=true;}for(const k of kinds){old[k]||=[];old[k]=old[k].map(item=>{if(!item.id){changed=true;return {...item,id:crypto.randomUUID(),kind:k};}return {...item,kind:k};});}const migrated=migrateMeals(old.meals,[...recipes,...old.recipes]);if(JSON.stringify(migrated)!==JSON.stringify(old.meals)){old.meals=migrated;changed=true;}if(changed)localStorage.setItem('hearth-home',JSON.stringify(old));if(!state.shared)state.home={...state.home,...old};}
 async function migrateShared(){if(!state.shared||outbox.forAccount(state.homeAccount).some(o=>o.type!=='event'))return;const meals=homeItems('meals'),migrated=migrateMeals(meals,allRecipes()),changes=migrated.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(meals[i])).map(item=>({item})).slice(0,200);if(changes.length)await batch('Update planned recipe references',changes);}
 async function importRecipes(){const local=read('hearth-home',{}).recipes||[],existing=homeItems('recipes');const changes=local.filter(r=>!existing.some(e=>e.id===r.id)).map(item=>({item}));try{await batch('Import device recipes',changes);toast(changes.length?'Device recipes imported':'These recipes are already in your household.');}catch(e){toast(e.message);}}

 $('#taskList').addEventListener('submit',e=>{if(e.target.id!=='addPersonForm')return;e.preventDefault();addPerson($('#addPerson').value);$('#taskForm [name=name]').focus();});
 $('#taskForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),rotation=$$('#createRotation input:checked').map(i=>i.value),repeat=f.get('repeat'),due=f.get('due'),name=f.get('name').trim();$('#taskCreateError').textContent='';if(repeat!=='none'&&!due){$('#taskCreateError').textContent='Add a due date for a recurring chore.';return;}const b=e.target.querySelector('button');b.disabled=true;try{await homeChange('tasks',{id:crypto.randomUUID(),name,due,scheduledDue:due,seriesAnchor:due,repeat,priority:f.get('priority'),rotation,...taskOwner(f.get('assignedTo')||rotation[0]||''),done:false,...checklists.createFields()});e.target.reset();checklists.resetCreate();}catch(err){$('#taskCreateError').textContent=err.message;}finally{b.disabled=false;}};
 function savePantryPreference(key,name,value){
  if(write('hearth-'+key+'-'+state.homeAccount,value)===false)throw Error('Could not save these pantry preferences on this device.');
  ctx.syncSettingsToPocketBase?.({[name]:value});
 }
 async function clearList(kind){
  const shopping=kind==='groceries',where=shopping?'shopping list':'pantry',home=currentHome(),scope=activityKey();
  const changes=clearListChanges(kind,home,allRecipes()),count=homeItems(kind).length;if(!count)return;
  const planned=shopping?changes.length>count:plannedShoppingChanges(home.meals,allRecipes(),[],home.groceries).length>0;
  const note=shopping?`${homeItems(kind).some(item=>item.done)?' Checked items will not go to the pantry.':''}${planned?' Ingredients for meals already planned will not be added back.':''}`
   :planned?' Ingredients that planned meals need will be added to your shopping list.':'';
  if(!confirm(`Clear the whole ${where}? This removes ${count===1?'the 1 item':`all ${count} items`} in it.${note}`))return;
  const buttonFor=$(shopping?'#clearShoppingList':'#clearPantry'),heading=buttonFor.closest('.card').querySelector('h2');
  buttonFor.disabled=true;
  try{
   let result;
   // The server takes up to 200 changes at a time.
   for(let i=0;i<changes.length;i+=200){result=await saveFoodChange(`Cleared the ${where}`,changes.slice(i,i+200));if(!result||!sameScope(scope))return;}
   heading.tabIndex=-1;heading.focus({preventScroll:true});
   const undoable=changes.length<=200&&result.activitySaved&&!result.pending;
   toast(`${shopping?'Shopping list':'Pantry'} cleared.${result.pending?' Waiting to sync.':''}`,undoable?{action:undoFoodChange}:{});
  }catch(error){if(sameScope(scope))toast(error.message);}finally{buttonFor.disabled=false;}
 }
 const saveGroceries=changes=>batch('Update shopping list',changes);
 const shoppingUI=installShopping({homeItems,homeChange,allRecipes,showPreview,renderRow:row,renderRegion,button,icon,toast,getScope:activityKey,saveGroceries,clearList,onOrderSaved:orderSaved,
  readProducts:()=>savedProducts(),
  saveProducts:products=>savePantryPreference('remembered-products','rememberedProducts',products),
  ready:()=>state.homeReady&&(!$('#authOverlay')||$('#authOverlay').classList.contains('hidden')),
  readWalmart:()=>read('hearth-walmart-products-'+state.homeAccount,[]),
  saveWalmart:products=>savePantryPreference('walmart-products','walmartProducts',products),
  readRules:()=>read('hearth-staple-rules-'+state.homeAccount,[]),
  saveRules:rules=>savePantryPreference('staple-rules','stapleRules',rules)});
 const whoField=(id,before)=>whoAteField({id,before,people:eaters,current:currentPerson});
 const manualWho=whoField('macroManualWho',$('#macroManualError')),recipeWho=whoField('recipeLogWho',$('#recipeLogError')),entryWho=whoField('macroEntryWho',$('#macroEntryError'));
 const checklists=installTaskChecklists({homeItems,scope:activityKey,save:item=>batch('Update chore checklist',[{item}]),person:(email,item)=>completedByName(email,item,taskPeople(),members())||person(email),render:renderTasks,toast});
 const pantryLog=installPantryLog({homeItems,scope:activityKey,saveStock:saveFoodChange,toast,saveLog:logFood,whoField});
 const savedProducts=()=>read('hearth-remembered-products-'+state.homeAccount,[]);
 const scanFood=installScanFoodLog({scope:activityKey,findProduct:code=>rememberedProduct(code,savedProducts()),
  saveProduct:(code,product)=>savePantryPreference('remembered-products','rememberedProducts',rememberScanned(savedProducts(),code,product)),
  saveLog:logFood,whoField,
  toast:(entries,who)=>toast(`Logged ${entries[0].name}${forWhom(who)}.`,undoLog(entries))});
 installColumnChartTips($('#macroWeek'));
 $('#printMealWeek').onclick=()=>print();
 installWeightTrend($('#bodyWeightTrend'));
 $('#bodyWeightForm').onsubmit=event=>{
  event.preventDefault();
  try{const date=macroDate(),updating=bodyWeights().some(entry=>entry.date===date);saveBodyWeights(recordWeight(bodyWeights(),date,$('#bodyWeightInput').valueAsNumber));$('#bodyWeightInput').blur();renderMacros();toast(updating?'Weight updated.':'Weight saved.');}
  catch(error){toast(error.message);}
 };
 $('#bodyWeightTrend').addEventListener('click',event=>{
  const button=event.target.closest('[data-delete-weight]');if(!button)return;
  const entry=bodyWeights().find(row=>row.id===button.dataset.deleteWeight);if(!entry)return;
  if(!confirm(`Delete the weight for ${parseDay(entry.date).toLocaleDateString(undefined,{month:'short',day:'numeric'})}?`))return;
  try{saveBodyWeights(bodyWeights().filter(row=>row.id!==entry.id));renderMacros();toast('Weight deleted.');}catch(error){toast(error.message);}
 });
 // Desktop week view: drag a meal onto another day. Move to tomorrow and Edit plan stay the keyboard and touch way.
 const weekGrid=$('#mealWeekGrid');let draggedMeal='';
 const clearDrop=()=>{for(const day of weekGrid.querySelectorAll('.drop-target'))day.classList.remove('drop-target');};
 weekGrid.addEventListener('dragstart',event=>{const card=event.target.closest?.('[data-drag-meal]');if(!card)return;draggedMeal=card.dataset.dragMeal;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',card.querySelector('[data-planned-meal]')?.textContent||'');card.classList.add('is-dragging');});
 weekGrid.addEventListener('dragend',event=>{event.target.closest?.('[data-drag-meal]')?.classList.remove('is-dragging');clearDrop();draggedMeal='';});
 weekGrid.addEventListener('dragover',event=>{const day=event.target.closest('[data-day]');if(!draggedMeal||!day)return;event.preventDefault();event.dataTransfer.dropEffect='move';if(!day.classList.contains('drop-target')){clearDrop();day.classList.add('drop-target');}});
 weekGrid.addEventListener('dragleave',event=>{const day=event.target.closest('[data-day]');if(day&&!day.contains(event.relatedTarget))day.classList.remove('drop-target');});
 weekGrid.addEventListener('drop',async event=>{const day=event.target.closest('[data-day]'),id=draggedMeal;if(!id||!day)return;event.preventDefault();clearDrop();draggedMeal='';
  const meal=homeItems('meals').find(item=>item.id===id);if(!meal||meal.due===day.dataset.day)return;
  await moveMealTo(meal,day.dataset.day);});
 document.addEventListener('click',async event=>{
  // Used up: the item stays in the pantry at zero (keeping its nutrition) and goes back on the
  // shopping list unless it is already there. Both changes are one entry in Recent food changes.
  // Buy again only adds it to the list.
  const usedUp=event.target.closest('[data-used-up]'),buyAgain=event.target.closest('[data-buy-again]');
  if(usedUp||buyAgain){
   const id=usedUp?.dataset.usedUp||buyAgain.dataset.buyAgain,item=homeItems('pantry').find(row=>row.id===id);if(!item)return;
   const name=listName(item.name),listed=isListed(item);
   const changes=usedUp?[{item:{...item,amount:0,expires:''}}]:[];
   if(!listed)changes.push({item:{id:crypto.randomUUID(),kind:'groceries',...packageToBuy(item),done:false,aisle:aisleOf(item)}});
   if(!changes.length)return toast(`${name} is already on your shopping list.`);
   try{
    const result=await saveFoodChange(usedUp?'Used up '+name:'Buy '+name+' again',changes);
    if(result)toast(!usedUp?`${name} is on your shopping list.`:listed?`${name} is used up. It's already on your shopping list.`:`${name} is used up and on your shopping list.`);
   }catch(error){toast(error.message);}
   return;
  }
  const trigger=event.target.closest('[data-log-pantry]');
  if(!trigger)return;
  const item=homeItems('pantry').find(row=>row.id===trigger.dataset.logPantry);
  if(item)pantryLog.open(item);
 });
 $('#taskFilter').onchange=renderTasks;
 for(const prefix of ['recipe','picker'])for(const suffix of ['Search','Time','Sort','Favorites','Pantry','UseSoon'])$('#'+prefix+suffix).addEventListener(suffix==='Search'?'input':'change',()=>recipeCards(prefix,prefix==='picker'?'#pickerRecipes':'#recipeList',prefix==='picker'));
 $('#macroDate').onchange=()=>{renderMacros();renderToday();recipeCards();};
 for(const [id,offset] of [['macroDayPrev',-1],['macroDayNext',1],['macroDayToday',0]])$('#'+id).onclick=()=>{$('#macroDate').value=offset?dateKey(addDays(parseDay(macroDate()),offset)):today();renderMacros();renderToday();recipeCards();};
 $('#macroTargetsForm').oninput=()=>{if(!macroTargetsDirty)macroTargetsBefore=macroTargets();macroTargetsDirty=true;};
 $('#loadSyncedTargets').onclick=()=>{macroTargetsDirty=false;renderMacros();$('#macroTargetProtein').focus();};
 $('#macroTargetsForm').onsubmit=event=>{
  event.preventDefault();
  try{
   if(macroTargetsDirty&&!settingsEqual(macroTargetsBefore,macroTargets())){
    $('#loadSyncedTargets').classList.remove('hidden');
    throw Error('Daily targets changed on another device. Load the synced targets before editing them again.');
   }
   const inputs=Object.fromEntries(macroNames.map(name=>[name,$('#macroTarget'+name[0].toUpperCase()+name.slice(1)).value]));
   const values=normalizeMacros({...inputs,calories:$('#macroTargetCalories').value});
   if(macroNames.some(name=>values[name]<=0)||values.calories!=null&&values.calories<=0)throw Error('Daily targets must be greater than zero.');
   saveMacro('targets',values);macroTargetsDirty=false;$('#macroTargetsDetails').open=false;toast('Daily macro targets saved');
  }catch(error){toast(error.message);}
 };
 // The food form sits under the meters and body weight; this opens it and brings it into view.
 $('#macroLogShortcut').onclick=()=>{const form=$('.macro-manual');form.open=true;form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});$('#macroManualName').focus({preventScroll:true});};
 $('#macroManualForm').onsubmit=event=>{
  event.preventDefault();$('#macroManualError').textContent='';
  try{
   const food=$('#macroManualName').value.trim();if(!food)throw Error('Name the food or meal.');
   const size=$('#macroPortion').dataset.food?` (${quantity($('#macroPortionAmount').value)} ${$('#macroPortionUnit').value})`:'',name=food.slice(0,100-size.length)+size;
   const macros=normalizeMacros({...Object.fromEntries(macroNames.map(part=>[part,$('#macroManual'+part[0].toUpperCase()+part.slice(1)).value])),calories:$('#macroManualCalories').value});
   const entry={id:crypto.randomUUID(),date:macroDate(),name,servings:1,perServing:macros,macros,macroSource:$('#macroManualSource').value,createdAt:new Date().toISOString()};
   const who=manualWho.read(),added=logFood(entry,who);event.target.reset();manualWho.reset();$('#macroManualHint').textContent='';toast(`Added to food log${forWhom(who)}.`,undoLog(added));
  }catch(error){$('#macroManualError').textContent=error.message;}
 };
 // Foods logged before are suggested by name; picking one fills its last nutrition into the empty fields.
 const manualName=$('#macroManualName');
 manualName.setAttribute('list','macroManualRecent');
 manualName.insertAdjacentHTML('afterend','<datalist id="macroManualRecent"></datalist>');
 $('#macroManualForm .food-log-source').insertAdjacentHTML('afterend','<p id="macroManualHint" class="muted" role="status"></p>');
 const pastFoods=()=>{
  const latest=new Map();
  for(const entry of [...macroLogs()].sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.createdAt||'').localeCompare(String(a.createdAt||''))))
   if(entry.name&&!latest.has(entry.name.trim().toLowerCase()))latest.set(entry.name.trim().toLowerCase(),entry);
  return latest;
 };
 // A basic food (chicken breast, tomatoes) asks how much and works out its own calories and macros.
 manualName.closest('label').insertAdjacentHTML('afterend','<div id="macroPortion" class="macro-portion hidden"><label>Amount<input id="macroPortionAmount" type="number" min="0.01" max="100000" step="any" value="1"></label><label>Unit<select id="macroPortionUnit"></select></label></div>');
 const portionRow=$('#macroPortion'),macroField=part=>$('#macroManual'+part[0].toUpperCase()+part.slice(1));
 function fillPortion(){
  const amount=$('#macroPortionAmount').valueAsNumber,unit=$('#macroPortionUnit').value,{macros}=recipeIngredientNutrition([{name:manualName.value,amount,unit}],1);
  for(const part of [...macroNames,'calories'])macroField(part).value=macros?.[part]??'';
  $('#macroManualHint').textContent=macros?basicNutrition(manualName.value,unit).reference:'';
 }
 function hidePortion(){portionRow.classList.add('hidden');delete portionRow.dataset.food;}
 function offerPortion(){
  const units=basicFoodUnits(manualName.value),food=units.length?basicNutrition(manualName.value,'g').reference:'';
  if(!food){
   // The name changed to something else, so the last food's numbers no longer apply.
   if(portionRow.dataset.food)for(const part of [...macroNames,'calories'])macroField(part).value='';
   return hidePortion();
  }
  if(portionRow.dataset.food===food)return;
  if(!portionRow.dataset.food&&macroNames.some(part=>macroField(part).value!==''))return;
  $('#macroPortionUnit').innerHTML=options(units,units[0]);$('#macroPortionAmount').value=['g'].includes(units[0])?100:units[0]==='oz'?4:1;
  portionRow.dataset.food=food;portionRow.classList.remove('hidden');$('#macroManualSource').value='reference';fillPortion();
 }
 portionRow.addEventListener('input',fillPortion);
 // Typing a number replaces the built-in values, so the amount and the USDA note no longer describe them.
 for(const part of [...macroNames,'calories'])macroField(part).addEventListener('input',()=>{
  if(!portionRow.dataset.food)return;
  hidePortion();$('#macroManualHint').textContent='';
  const source=$('#macroManualSource');source.value=([...source.options].find(option=>option.defaultSelected)||source.options[0]).value;
  if(part!=='calories')macroField('calories').value='';
 });
 $('#macroManualForm').addEventListener('reset',hidePortion);
 manualName.addEventListener('focus',()=>{const past=[...pastFoods().values()].slice(0,30).map(entry=>entry.name);$('#macroManualRecent').innerHTML=[...new Set([...past,...basicFoodNames()])].map(name=>'<option value="'+esc(name)+'"></option>').join('');});
 manualName.addEventListener('input',()=>{
  if(!pastFoods().has(manualName.value.trim().toLowerCase()))return offerPortion();
  const entry=pastFoods().get(manualName.value.trim().toLowerCase());
  $('#macroManualHint').textContent='';
  if(!entry)return;
  const per=entry.perServing||entry.macros||{};let filled=false;
  for(const part of [...macroNames,'calories']){
   const field=$('#macroManual'+part[0].toUpperCase()+part.slice(1));
   if(field&&field.value===''&&per[part]!=null&&Number.isFinite(Number(per[part]))){field.value=quantity(Number(per[part]));filled=true;}
  }
  if(!filled)return;
  if([...$('#macroManualSource').options].some(option=>option.value===entry.macroSource))$('#macroManualSource').value=entry.macroSource;
  const day=friendlyDay(entry.date),when=/^(Today|Yesterday)$/.test(day)?day.toLowerCase():'on '+day;
  $('#macroManualHint').textContent='Filled in from what you logged '+when+'. Check the amounts.';
 });
 $('#logRecipeBtn').onclick=()=>{
  for(const input of $$('#recipeLogFields input'))if(!input.reportValidity())return;
  try{
   const recipe=selectedRecipe;if(!recipe)throw Error('Choose a recipe first.');
   const date=$('#recipeLogDate').value,servings=Number($('#recipeLogServings').value);
   if(!isDateKey(date))throw Error('Choose a date eaten.');
   if(!Number.isFinite(servings)||servings<0.25||servings>20)throw Error('Choose 0.25 to 20 servings eaten.');
   const perServing=normalizeMacros({...Object.fromEntries(macroNames.map(name=>[name,$('#recipeLog'+name[0].toUpperCase()+name.slice(1)).value])),calories:$('#recipeLogCalories').value});
   const entry={id:crypto.randomUUID(),date,name:recipe.name,recipeId:recipe.id,...(selectedMeal?{mealId:selectedMeal.id}:{}),
    servings,perServing,macros:recipeMacros({macros:perServing},servings),...logNutritionSource(safeRecipeMacros(recipe),perServing,recipe),createdAt:new Date().toISOString()};
   const who=recipeWho.read(),added=logFood(entry,who);$('#recipeDialog').close();toast(`Meal added to food log${forWhom(who)}.`,undoLog(added));
  }catch(error){$('#recipeLogError').textContent=error.message;}
 };
 $('#macroEntryForm').onsubmit=e=>{e.preventDefault();try{
  if(!macroEditor||macroEditor.account!==state.homeAccount)throw Error('Your account changed. Reopen this food log.');
  const {entry,repeat}=macroEditor,logs=macroLogs(),name=$('#macroEntryName').value.trim(),date=$('#macroEntryDate').value,servings=Number($('#macroEntryServings').value);
  if(!name||!isDateKey(date))throw Error('Enter a name and valid date.');
  if(!Number.isFinite(servings)||servings<0.25||servings>20)throw Error('Choose 0.25 to 20 servings eaten.');
  if(!repeat&&JSON.stringify(logs.find(row=>row.id===entry.id))!==JSON.stringify(entry))throw Error('This log changed. Close and reopen it before editing.');
  const perServing=normalizeMacros({...Object.fromEntries(macroNames.map(part=>[part,$('#macroEntry'+part).value])),calories:$('#macroEntryCalories').value}),unchanged=perServing.calories===macroEditor.perServing.calories&&servings===macroEditor.servings&&macroNames.every(part=>perServing[part]===macroEditor.perServing[part]);
  const {macroSource,calorieSource,...savedEntry}=entry;
  const updated={...savedEntry,id:repeat?crypto.randomUUID():entry.id,name,date,servings,perServing,
   macros:unchanged?entry.macros:recipeMacros({macros:perServing},servings),...logNutritionSource(macroEditor.perServing,perServing,{macroSource,calorieSource}),
   createdAt:repeat?new Date().toISOString():entry.createdAt,updatedAt:new Date().toISOString()};
  const who=entryWho.read();let changed;
  if(repeat)changed=logFood(updated,who);
  else{changed=forPerson(updated,who[0]);$('#macroDate').value=date;saveMacro('logs',[...logs.filter(row=>row.id!==entry.id),changed]);}
  $('#macroEntryDialog').close();toast(repeat?`Logged ${quantity(servings)} ${servings===1?'serving':'servings'} of ${name}${forWhom(who)} · ${macroCalories(updated.macros)} kcal.`:'Food log updated.',undoLog(changed,repeat?null:entry));
 }catch(error){$('#macroEntryError').textContent=error.message;}};
 $('#undoMacroDelete').onclick=()=>{try{if(!deletedMacro||deletedMacro.account!==state.homeAccount)return;const entry=deletedMacro.entry,logs=macroLogs();if(!logs.some(row=>row.id===entry.id))saveMacro('logs',[...logs,entry]);deletedMacro=null;renderMacros();toast('Food restored');}catch(error){toast(error.message);}};
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.mealView)chooseSection('meals',b.dataset.mealView);if(b.dataset.shoppingView){if(state.app!=='shopping')navigate('shopping');chooseSection('shopping',b.dataset.shoppingView);}if(b.dataset.weekDay){weekDay=b.dataset.weekDay;renderWeek();$('#mealWeekDays [data-week-day="'+weekDay+'"]')?.focus({preventScroll:true});}if(b.dataset.recipeIntent)setRecipeIntent(b.dataset.recipeIntent);if(b.dataset.editMeal){const meal=homeItems('meals').find(item=>item.id===b.dataset.editMeal);if(meal)openMeal(meal,'plan');}
  if(b.dataset.copyFoodDay){try{const date=macroDate(),own=logsOf(b.dataset.person),copied=copyDayEntries(own,b.dataset.copyFoodDay,date);if(!copied.length||own.some(entry=>entry.date===date))return;saveMacro('logs',[...macroLogs(),...copied]);toast(`Copied ${copied.length} ${copied.length===1?'item':'items'} to this day.`);}catch(error){toast(error.message);}}
  if(b.dataset.logFor!=null){manualWho.reset({chosen:[b.dataset.logFor]});$('#macroLogShortcut').click();}
  if(b.dataset.editMacro)openMacroEditor(b.dataset.editMacro);
  if(b.dataset.repeatMacro)openMacroEditor(b.dataset.repeatMacro,true);
  if(b.dataset.deleteMacro){try{const logs=macroLogs(),entry=logs.find(row=>row.id===b.dataset.deleteMacro);if(!entry)return;saveMacro('logs',logs.filter(row=>row.id!==entry.id));deletedMacro={entry,account:state.homeAccount};renderMacros();toast(`Removed ${entry.name} from the food log.`);}catch(error){toast(error.message);}}
 });
 // Set targets opens the targets form, switching to Today when asked from Recipes.
 const openTargets=()=>{if($('#mealTab-today').getAttribute('aria-selected')!=='true')$('#mealTab-today').click();$('#macroTargetsDetails').open=true;$('#macroTargetProtein').focus();};
 $('#macroProgress').addEventListener('click',event=>{if(event.target.closest('[data-open-targets]'))openTargets();});
 $('#macroPeople').addEventListener('click',event=>{const link=event.target.closest('[data-open-targets]');if(link){choosePerson(link.dataset.person);renderMacros();recipeCards();renderWeek();openTargets();}});
 $('#recipeSetTargets').onclick=event=>{choosePerson(event.currentTarget.dataset.person);renderMacros();recipeCards();renderWeek();openTargets();};
 $('#recipeFor').addEventListener('change',()=>{
  if(write(recipePeopleKey(),[...$('#recipeFor').querySelectorAll('input:checked')].map(input=>input.value))===false)toast('Could not save who the suggestions are for.');
  renderRecipePeople();recipeCards();
 });
 $('#planTodayMeal').onclick=()=>openPicker(macroDate());
 $('#todayMealList').addEventListener('click',event=>{
  if(event.target.closest('[data-plan-shown-day]'))$('#planTodayMeal').click();
  if(event.target.closest('#jumpToFoodLog')){$('.macro-manual').open=true;$('#macroManualName').focus();}
 });
 $('#recipeServings').oninput=renderRecipe;
 $('#recipePrepDays').addEventListener('click',event=>{const day=event.target.closest('[data-prep-day]');if(!day||day.disabled)return;const key=day.dataset.prepDay;if(prepDays.has(key))prepDays.delete(key);else prepDays.add(key);renderRecipe();$(`[data-prep-day="${key}"]`)?.focus();});
 for(const id of ['#recipePrepSlot','#recipePrepServings','#recipeSlot'])$(id).addEventListener('input',renderRecipe);
 $('#recipeDate').onchange=renderRecipe;
 // Print a clean copy of the open recipe: a page of its own outside the dialog, with the
 // ingredients for the servings chosen in the dialog.
 $('#printRecipe').onclick=()=>{
  const recipe=selectedRecipe;if(!recipe)return;
  const count=recipeCount(recipe),values=safeRecipeMacros(recipe),source=recipeSourceUrl(recipe.sourceUrl);
  document.querySelector('#printArea')?.remove();
  const area=document.createElement('article');area.id='printArea';area.className='print-recipe';
  area.innerHTML=`<h1>${esc(recipe.name)}</h1><p class="print-recipe-meta">${count} ${count===1?'serving':'servings'}${values?' · '+esc(nutritionSummary(values,recipe)):''}</p>`+
   `<h2>Ingredients</h2><ul>${ingredientItems(recipe,count)}</ul><h2>Method</h2>${count!==recipe.servings?`<p class="print-recipe-note">Directions describe the original ${recipe.servings} servings.</p>`:''}<ol>${recipe.steps.map(step=>'<li>'+esc(step)+'</li>').join('')}</ol>`+
   (source?`<p class="print-recipe-source">Original recipe: ${esc(source)}</p>`:'');
  document.body.append(area);document.body.classList.add('printing-recipe');
  addEventListener('afterprint',()=>{area.remove();document.body.classList.remove('printing-recipe');},{once:true});
  print();
 };
 $('#favoriteRecipe').onclick=()=>{const list=favorites(),id=selectedRecipe.id,next=list.includes(id)?list.filter(x=>x!==id):[...list,id];if(write('hearth-favorites-'+state.homeAccount,next)===false)return toast('Could not save the favorite.');ctx.syncSettingsToPocketBase?.({favorites:next});renderRecipe();recipeCards();};
 $('#planRecipe').onclick=async()=>{
  const servings=Number($('#recipeServings').value),due=$('#recipeDate').value,mealSlot=$('#recipeSlot').value;
  if(!isDateKey(due)||!Number.isFinite(servings)||servings<1||servings>20||!mealSlots.includes(mealSlot))return toast('Choose a date, meal slot, and between 1 and 20 servings.');
  const recipe=selectedRecipe,original=selectedMeal,scope=activityKey();$('#planRecipe').disabled=true;
  try{
   const allMeals=homeItems('meals');
   if(original&&itemSignature(allMeals.find(item=>item.id===original.id))!==recipePlanBefore)throw Error('This meal changed. Close and reopen it to review before saving.');
   if(locksCookedRecipe(original)&&(servings!==original.servings||itemSignature(recipe)!==itemSignature(recipeFor(original,allRecipes())))){
    throw Error('Move this meal to a new date or update its leftover count.');
   }
   const meal={...original,id:original?.id||crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:structuredClone(recipe),servings,due,mealSlot,done:original?.done||false};
   const prepping=canPrep()&&(prepDays.size>0||prepPortions(meal,allMeals).length>0),prep=prepState();
   let planned=meal,prepChanges=[];
   if(prepping)({batch:planned,changes:prepChanges}=mealPrepPlan(meal,{...prep,cookDayServings:servings},allMeals));
   else{const prepIssue=original?prepBatchIssue(original,meal,allMeals):'';if(prepIssue)throw Error(prepIssue);}
   if(original?.shoppingCleared&&(planned.servings!==original.servings||recipe.id!==original.recipeId)){planned={...planned};delete planned.shoppingCleared;}
   const shopping=plannedShoppingChanges([...allMeals.filter(item=>item.id!==planned.id),planned],allRecipes(),homeItems('pantry'),homeItems('groceries'));
   const result=await saveFoodChange((original?'Updated ':'Planned ')+meal.name,[{item:planned},...prepChanges,...shopping]);
   if(!result||!sameScope(scope))return;
   if(selectedRecipe===recipe&&selectedMeal===original)$('#recipeDialog').close();
   const preppedCount=prepping?prep.days.length:0;
   toast(`${original?'Meal updated.':'Meal planned.'}${preppedCount?` ${preppedCount} ${slotPlural(prep.mealSlot,preppedCount)} prepped.`:''} ${shopping.length?`Updated ${shopping.length} shopping ${shopping.length===1?'item':'items'}.`:'Ingredients are covered.'}${result.pending?' Waiting to sync.':''}`);
  }catch(error){if(sameScope(scope))toast(error.message);}finally{$('#planRecipe').disabled=false;}
 };
 $('#addIngredients').onclick=async()=>{try{await shoppingUI.previewNeeds([{recipeId:selectedRecipe.id,recipeSnapshot:selectedRecipe,servings:Number($('#recipeServings').value)||selectedRecipe.servings,due:$('#recipeDate').value}]);$('#recipeDialog').close();}catch(e){toast(e.message);}};
 $('#buildShopping').onclick=async()=>{try{await shoppingUI.previewNeeds(homeItems('meals').filter(m=>!m.done&&m.due>=dateKey(state.mealWeek)&&m.due<dateKey(addDays(state.mealWeek,7))));}catch(e){toast(e.message);}};
 $('#recipeDialog .dialog-actions').insertAdjacentHTML('afterbegin','<button type="button" class="primary" id="startCooking">Start cooking</button>');
 $('#startCooking').onclick=()=>{
  const recipe=selectedRecipe,meal=selectedMeal;
  if(meal){
   const current=homeItems('meals').find(item=>item.id===meal.id);
   if(!current||itemSignature(current)!==recipePlanBefore||itemSignature(recipeFor(current,allRecipes()))!==itemSignature(recipe))return toast('Save or reopen this meal before cooking it.');
   $('#recipeDialog').close();startMeal(current);return;
  }
  $('#recipeDialog').close();cooking.open(recipe,Number($('#recipeServings').value)||recipe.servings,null);
 };
 $('#cookMeal').onclick=()=>{const meal=selectedMeal;$('#recipeDialog').close();cook(meal);};
 $('#editRecipeBtn').onclick=()=>{const current=allRecipes().find(r=>r.id===selectedRecipe.id);$('#recipeDialog').close();openCustomRecipeModal(current);};
 $('#deleteRecipeBtn').onclick=async()=>{
  const recipe=selectedRecipe;if(!recipe)return;
  if(!recipe.custom){
   if(!confirm('Delete “'+recipe.name+'” from your recipes? Planned meals keep their recipe, and you can restore it from the Recipes list.'))return;
   if(!saveHiddenRecipes([...new Set([...hiddenRecipes(),recipe.id])]))return toast('Could not delete the recipe on this device.');
   $('#recipeDialog').close();recipeCards();toast('Recipe deleted.');return;
  }
  if(!confirm('Delete “'+recipe.name+'”? Planned meals keep their recipe.'))return;try{await homeChange('recipes',recipe,true);$('#recipeDialog').close();}catch{}
 };
 $('#restoreRecipes').onclick=()=>{const count=hiddenRecipes().length;if(!count||!saveHiddenRecipes([]))return;recipeCards();toast(count===1?'Recipe restored.':count+' recipes restored.');};
 let postponed=null;$('#postponeForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('.primary');b.disabled=true;try{await homeChange('tasks',{...postponed,due:$('#postponeDate').value,scheduledDue:postponed.scheduledDue||postponed.due});$('#postponeDialog').close();}catch(err){$('#postponeError').textContent=err.message;}finally{b.disabled=false;}};
 function openDashboardLink(link){openPlace(link.dataset.go,link.dataset.goSection);}
 function openPlace(go,goSection){
  if(goSection)sections[go]=goSection;
  if(goSection==='today')$('#macroDate').value=today();
  navigate(go);
  if(goSection==='today'){
   const tracker=$('#macroTracker');
   tracker.focus({preventScroll:true});
   tracker.scrollIntoView({block:'start'});
  }
  if(goSection==='list')(sideBySide.matches?groceryCard:$('#shoppingTab-list')).focus({preventScroll:true});
 }
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.go)openDashboardLink(b);if(b.dataset.pick){const id=b.dataset.pick,meal=selectedMeal;$('#pickerDialog').close();openRecipe(id,pickerDay,meal?{...meal,recipeSnapshot:null}:null);}if(b.dataset.startMeal){const meal=homeItems('meals').find(m=>m.id===b.dataset.startMeal);if(meal)startMeal(meal);}if(b.dataset.eatenMeal){const meal=homeItems('meals').find(m=>m.id===b.dataset.eatenMeal);if(meal)logMealEaten(meal);}if(b.dataset.moveMeal)await moveMealLater(b);if(b.dataset.cook)cook(homeItems('meals').find(m=>m.id===b.dataset.cook));if(b.dataset.changeMeal){const m=homeItems('meals').find(m=>m.id===b.dataset.changeMeal);openPicker(m.due,m);}if(b.dataset.postpone){postponed=homeItems('tasks').find(t=>t.id===b.dataset.postpone);$('#postponeDate').value=postponed.due||today();$('#postponeError').textContent='';$('#postponeDialog').showModal();}if(b.dataset.newTask!=null){$('#createAssignee').value=b.dataset.newTask;$('#taskForm [name=name]').focus();}if(b.dataset.giveTask){const task=homeItems('tasks').find(t=>t.id===b.dataset.giveTask);if(task)try{await homeChange('tasks',{...task,...taskOwner(b.dataset.owner)});}catch(error){toast(error.message);}}if(b.dataset.skip)await complete('tasks',homeItems('tasks').find(t=>t.id===b.dataset.skip),true,true);if(b.id==='importRecipes')await importRecipes();if(b.id==='findUseSoon'){$('#recipeUseSoon').checked=true;navigate('meals');chooseSection('meals','recipes');}});
 document.addEventListener('click',event=>{const menu=event.target.closest('.meal-menu');for(const other of $$('.meal-menu[open]'))if(other!==menu||event.target.closest('button'))other.open=false;});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const menu=event.target.closest('.meal-menu[open]');if(menu){event.preventDefault();menu.open=false;menu.querySelector('summary').focus();}});
 const tools=installMealTools({home:currentHome,recipes:allRecipes,hidden:hiddenRecipes,targets:()=>macroTargets(),logs:()=>logsOf(currentPerson()),favorites,scope:activityKey,save:saveFoodChange,planningEvents:ctx.planningEvents,toast});
 $('#draftTodayMeals').onclick=()=>tools.openDraft(macroDate());
 $('#draftWeekMeals').onclick=()=>tools.openDraft(weekDay);
 $('#repeatMealWeek').onclick=async()=>{
  const plan=repeatWeekPlan(dateKey(state.mealWeek),homeItems('meals'),{from:today()}),scope=activityKey(),count=plan.meals.length;
  if(!count)return toast(plan.conflicts?'Every meal from last week already has a planned slot this week.':plan.past?'Those days have already passed.':'Last week has no meals to repeat.');
  const skipped=plan.conflicts?` ${plan.conflicts} ${plan.conflicts===1?'meal goes':'meals go'} into slots you already planned, so ${plan.conflicts===1?'it is':'they are'} skipped.`:'';
  if(!confirm(`Copy ${count} ${count===1?'meal':'meals'} from last week into this week?${skipped}${plan.past?' Days before today are left out.':''}`))return;
  try{
   const additions=plannedShoppingChanges([...homeItems('meals'),...plan.meals],allRecipes(),homeItems('pantry'),homeItems('groceries'));
   if(count+additions.length>200)throw Error('Last week has too many meals to copy at once.');
   const result=await saveFoodChange('Repeated last week’s meals',[...plan.meals.map(item=>({item})),...additions]);
   if(result&&sameScope(scope))toast((result.pending?'Week planned. Waiting to sync.':additions.length?'Week planned and shopping list updated.':'Week planned.'));
  }catch(error){if(sameScope(scope))toast(error.message);}
 };
 // A recipe picture that fails to load (offline, or a host the app does not allow) is dropped, not shown broken.
 document.addEventListener('error',event=>{const image=event.target;if(!image?.matches?.('.planned-meal-photo,.dinner-thumb,.recipe-thumb'))return;image.closest('.has-photo')?.classList.remove('has-photo');image.remove();},true);
 document.addEventListener('click',async event=>{
  const prep=event.target.closest('[data-prep-meal]');
  if(prep){const meal=homeItems('meals').find(item=>item.id===prep.dataset.prepMeal);if(meal){openMeal(meal,'plan');$('#recipePrep').open=true;$('#recipePrep summary').focus();}return;}
  const clear=event.target.closest('[data-clear-day]');
  if(clear){
   const date=clear.dataset.clearDay,plan=clearDayPlan(date,homeItems('meals')),scope=activityKey();if(!plan.day.length)return;
   const label=new Date(date+'T12:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'}),count=plan.day.length;
   const extra=plan.linked.length?` This also removes ${plan.linked.length} prepped or leftover ${plan.linked.length===1?'meal':'meals'} on other days.`:'';
   if(!confirm(`Clear ${count} ${count===1?'meal':'meals'} planned for ${label}?${extra}`))return;
   try{const result=await saveFoodChange('Cleared meals for '+label,plan.changes);if(result&&sameScope(scope))toast('Day cleared.'+(result.pending?' Waiting to sync.':''));}
   catch(error){if(sameScope(scope))toast(error.message);}
   return;
  }
  const removal=event.target.closest('[data-delete-batch]');
  if(removal){
   const meals=homeItems('meals'),batch=meals.find(item=>item.id===removal.dataset.deleteBatch);if(!batch)return;
   const portions=prepPortions(batch,meals),scope=activityKey();
   if(!confirm(`Remove ${batch.name} and its ${portions.length} prepped ${portions.length===1?'meal':'meals'}?`))return;
   try{const result=await saveFoodChange('Removed '+batch.name+' meal prep',[batch,...portions].map(item=>({item,remove:true})));if(result&&sameScope(scope))toast('Meal prep removed.'+(result.pending?' Waiting to sync.':''));}
   catch(error){if(sameScope(scope))toast(error.message);}
   return;
  }
  const button=event.target.closest('[data-count-leftovers],[data-plan-leftovers],[data-remove-leftovers]');
  if(!button)return;
  const {countLeftovers,planLeftovers,removeLeftovers}=button.dataset;
  const meal=homeItems('meals').find(item=>item.id===(countLeftovers||planLeftovers||removeLeftovers));
  if(meal)tools.openLeftovers(meal,countLeftovers?'count':planLeftovers?'plan':'remove');
 });
 function quickAddActions(){
  const account=activityKey();
  const recipes=visibleRecipes().map(recipe=>({type:'recipe',title:recipe.name,detail:recipe.minutes?recipe.minutes+' min':'',select:()=>{
   if(!sameScope(account))throw Error('Your account changed. Open Quick Add again.');
   if(!allRecipes().some(item=>item.id===recipe.id))throw Error('This recipe is no longer available.');
   openRecipe(recipe.id,today());
  }}));
  const foods=recentFoods(30).map(entry=>({type:'food',title:entry.name,detail:macroCalories(entry.macros)+' kcal',select:()=>{
   if(!sameScope(account))throw Error('Your account changed. Open Quick Add again.');
   const current=macroLogs().find(item=>item.id===entry.id);
   if(!current)throw Error('This food is no longer in your log.');
   const {mealId, ...values}=current;
   openMacroEditor(null,true,{...values,date:today()});
   $('#macroEntryDate').value=today();
  }}));
  return [...recipes,...foods];
 }
 return {addPerson,removePerson,navigate,render,renderMacros,dashboard,renderWeek,prepareItem,itemFields,rememberPantryEdit:shoppingUI.rememberEdit,openPicker,openMeal,openRecipe,renderRecipe,shopping:shoppingUI.previewNeeds,transfer:shoppingUI.transfer,complete,migrateLocal,migrateShared,quickAddActions,scanFood:scanFood.open,saveGroceries,getShoppingScope:activityKey,openPlace,restoreItems:changes=>batch('Restore from backup',changes)};
}
