import {installCookingMode} from './cooking-mode.js';
import {dateKey,isDateKey,parseDay,addDays,escapeHTML as esc,occursOn} from './calendar-model.js';
import {recipes,hasIngredient,recipeSourceUrl} from './recipes.js';
import {installWorkouts} from './workout-ui.js';
import {installMealTools} from './meal-tools-ui.js';
import {remainingLeftovers} from './leftovers.js';
import {settingsEqual} from './settings-merge.js';
import {macroNames,normalizeMacros,normalizeMacroLogs,recipeMacros,macroCalories,dayCalories,dayMacros,remainingMacros,mealFit,nutritionDescription,nutritionProvenance} from './nutrition.js';
import {normalizeProfile,normalizeSessions,recommendSchedule} from './workout-model.js';
import {stableUUID,normalizedFood} from './planning.js';
import {kinds,mealSlots,recipeFor,migrateMeals,plannedShoppingChanges,plannedGroceryAmount,plannedGrocerySources,shoppingReductions,shoppingPreview,cookingPreview,applyChanges,fingerprint,itemSignature,reverseFoodChanges,advanceChore,useSoon,aisleFor,foodKey,ingredientKey,quantity} from './household-model.js';

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const paths={home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',calendar:'M4 5h16v16H4ZM8 2v6m8-6v6M4 10h16',tasks:'m3 6 2 2 4-4m3 2h9M3 14l2 2 4-4m3 2h9M12 21h9',meals:'M5 2v7m3-7v7M2 2v7q0 4 6 4V22M18 2v20m0-20q-6 5 0 11',shopping:'m2 3 3 1 3 13h11l3-10H6M9 21h.01M18 21h.01',edit:'m4 16 12-12 4 4L8 20H4ZM13 7l4 4',close:'m6 6 12 12M6 18 18 6',next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',settings:'M10 2h4l.5 3 2 1.2 2.8-1.1 2 3.5-2.3 2v2.8l2.3 2-2 3.5-2.8-1.1-2 1.2-.5 3h-4l-.5-3-2-1.2-2.8 1.1-2-3.5 2.3-2v-2.8l-2.3-2 2-3.5 2.8 1.1 2-1.2ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',theme:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11',menu:'M3 6h18M3 12h18M3 18h18',star:'m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',plus:'M12 4v16M4 12h16',stock:'M3 12h17m-6-6 6 6-6 6',account:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 22v-3a8 8 0 0 1 16 0v3'};
paths.workouts='M3 8v8m3-10v12m3-8h6m3-4v12m3-10v8';
paths.media='M3 5h18v14H3zM10 9l5 3-5 3z';
paths.book='M12 6C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2v15';
paths.film='M3 4h18v16H3zm4 0v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4';
paths.series='M3 5h18v13H3zm4 16h10M8 1l4 4 4-4';
const destinations=['home','calendar','tasks','meals','shopping','workouts','media'];
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||paths.plus}"/></svg>`;
const button=(label,attrs='',style='button')=>`<button type="button" class="${style}" ${attrs}>${label}</button>`;
const today=()=>dateKey(new Date());
const unitOptions=['each','pack','bag','box','bottle','carton','can','lb','oz','g','kg','ml','l','cup','tbsp','tsp','clove','fillet','pinch'];
const options=(list,value='')=>list.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x)}</option>`).join('');

export function installHousehold(ctx){
 const {state,settings,read,write,homeItems,homeChange,allRecipes,outbox,post,enqueue,flushQueue,cacheAccount,loadHome,toast,person,chip,displayEvents,openCustomRecipeModal,sync}=ctx;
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
 const macroKey=part=>'hearth-macro-'+part+'-'+state.homeAccount;
 const macroLogs=()=>normalizeMacroLogs(read(macroKey('logs'),[]));
 const macroTargets=()=>{try{const value=read(macroKey('targets'),null);const target=normalizeMacros(value,{optional:true});return target&&macroNames.every(name=>target[name]>0)?target:null;}catch{return null;}};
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
 function saveMacro(part,value){if(write(macroKey(part),value)===false)throw Error('Could not save the food log. Device storage is full or unavailable.');ctx.syncSettingsToPocketBase?.({[part==='logs'?'macroLogs':'macroTargets']:value});renderMacros();recipeCards();renderWeek();dashboard();}
 const memberOptions=(value='')=>'<option value="">Anyone</option>'+members().map(m=>`<option value="${esc(m)}" ${m===value?'selected':''}>${esc(person(m))}</option>`).join('');
 const headings={home:'Home',tasks:'Tasks',meals:'Meals',shopping:'Shopping'};

 // Reuse the existing forms and their accessible labels in focused destinations.
 $('.app-tabs').innerHTML=destinations.map(n=>button(icon(n)+`<span>${n[0].toUpperCase()+n.slice(1)}</span>`,`data-app="${n}" aria-label="${n[0].toUpperCase()+n.slice(1)}"`,'nav-item')).join('');
 $$('[data-media-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.mediaIcon);});
 $('.brand').innerHTML='<img src="/icon.svg" alt="" width="38" height="38">Hearth';
 $('.brand').onclick=e=>{e.preventDefault();navigate('home');};
 const grid=$('.home-grid'),taskCard=$('#taskForm').closest('article'),groceryCard=$('#groceryForm').closest('article'),pantryCard=$('#pantryForm').closest('article'),recipeCard=$('#recipeList').closest('article'),balanceCard=$('#mealForm').closest('article');
 taskCard.id='tasksPanel';groceryCard.id='groceriesPanel';pantryCard.id='pantryPanel';recipeCard.id='recipesPanel';recipeCard.tabIndex=-1;
 taskCard.dataset.destination='tasks';groceryCard.dataset.destination='shopping';pantryCard.dataset.destination='shopping';recipeCard.dataset.destination='meals';
 $('.week-plan').dataset.destination='meals';$('#dashboard').dataset.destination='home';
 $('#macroDate').value=today();
 const balance=document.createElement('details');balance.className='card meal-balance';balance.dataset.destination='meals';balance.innerHTML='<summary>Explore meal balance</summary>';balance.append(balanceCard);grid.append(balance);
 const mealNav=$('.meal-shortcuts');mealNav.className='section-tabs';mealNav.id='mealSections';mealNav.setAttribute('role','tablist');
 mealNav.innerHTML=[['today','Today','mealTodayPanel'],['week','Week','mealWeekPanel'],['recipes','Recipes','recipesPanel']].map(([view,label,panel])=>button(label,`id="mealTab-${view}" role="tab" data-meal-view="${view}" aria-controls="${panel}"`)).join('');
 const todayPanel=document.createElement('section');todayPanel.id='mealTodayPanel';todayPanel.dataset.destination='meals';todayPanel.tabIndex=-1;
 todayPanel.innerHTML='<div class="today-meal-heading"><h2 id="todayMealHeading">Today'+String.fromCharCode(8217)+'s meals</h2><button type="button" class="button" id="planTodayMeal">+ Plan meal</button></div><div id="todayMealList" class="today-meals"></div>';
 $('#macroTracker').before(todayPanel);todayPanel.querySelector('.today-meal-heading').prepend($('.macro-day-controls'));todayPanel.querySelector('#todayMealList').insertAdjacentHTML('afterend','<section id="upcomingCooking" class="card upcoming-cooking"><h2>Cook in the next 3 days</h2><div id="upcomingCookingList"></div></section>');todayPanel.append($('#macroTracker'));$('#macroTracker').removeAttribute('data-destination');
 $('#planTodayMeal').insertAdjacentHTML('beforebegin','<button type="button" class="button" id="draftTodayMeals">Plan 3 days</button>');
 $('#buildShopping').insertAdjacentHTML('beforebegin','<button type="button" class="button" id="draftWeekMeals">Plan 3 days</button>');
 $('#upcomingCooking').insertAdjacentHTML('afterend','<section id="leftoversPanel" class="card hidden"><h2>Leftovers</h2><div id="leftoverBatches"></div></section>');
 $('#macroHeading').textContent='Macros & food log';$('#macroHeading').nextElementSibling.textContent='Your personal portions, separate from household cooking.';
 $('#macroProgress').before($('#macroTargetsDetails'));$('#macroTargetsDetails').open=false;
 $('#macroTargetsForm').insertAdjacentHTML('afterend','<button type="button" class="button hidden" id="loadSyncedTargets">Load synced targets</button>');
 $('#mealWeekGrid').before(Object.assign(document.createElement('nav'),{id:'mealWeekDays',className:'week-day-selector'}));$('#mealWeekDays').setAttribute('aria-label','Choose a meal day');
 for(const [view,panel] of [['today',todayPanel],['week',$('#mealWeekPanel')],['recipes',recipeCard]]){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','mealTab-'+view);}
 const shoppingNav=document.createElement('nav');shoppingNav.id='shoppingSections';shoppingNav.className='section-tabs';shoppingNav.dataset.destination='shopping';shoppingNav.setAttribute('role','tablist');shoppingNav.setAttribute('aria-label','Shopping sections');shoppingNav.innerHTML=[['list','Shopping list','groceriesPanel'],['pantry','Pantry','pantryPanel']].map(([view,label,panel])=>button(label,`id="shoppingTab-${view}" role="tab" data-shopping-view="${view}" aria-controls="${panel}"`)).join('');grid.before(shoppingNav);
 for(const [view,panel] of [['list',groceryCard],['pantry',pantryCard]]){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','shoppingTab-'+view);}

 $('#homeWorkspace .home-heading').insertAdjacentHTML('afterend','<details id="foodActivity" class="food-activity hidden"><summary id="foodActivityHeading">Recent food changes</summary><div id="foodActivityRows"></div></details>');
 $('#homeStatus').outerHTML='<button type="button" class="storage-badge" id="homeStatus" aria-label="Household sync details"></button>';
 $('#homeStatus').onclick=()=>{$('#syncDetailsButton').click();};
 $('#taskForm').insertAdjacentHTML('beforeend',`<details class="task-options"><summary>Assignment & repeat</summary><div class="form-grid"><label>Assigned to<select name="assignedTo" id="createAssignee"></select></label><label>Priority<select name="priority">${options(['normal','high','low'])}</select></label><label>Repeat<select name="repeat">${options(['none','daily','weekly','monthly'])}</select></label></div><fieldset id="createRotation"><legend>Alternate between members</legend></fieldset></details><p class="error" id="taskCreateError" role="alert"></p>`);
 $('#pantryForm').insertAdjacentHTML('beforeend','<label class="compact-field">Expiration (optional)<input name="expires" type="date" aria-label="Pantry expiration date"></label>');
 $('#pantryList').insertAdjacentHTML('beforebegin','<div class="pantry-filters"><label>Search pantry<input id="pantrySearch" type="search" placeholder="Find an ingredient" aria-controls="pantryList"></label><label>Sort by<select id="pantrySort" aria-controls="pantryList"><option value="expires">Soonest expiration</option><option value="name">Name</option></select></label></div><p id="pantryCount" class="muted pantry-count" role="status"></p><div id="useSoon" class="notice hidden"></div>');
 $('#pantrySearch').oninput=renderShopping;$('#pantrySort').onchange=renderShopping;
 const groceryOptions=document.createElement('div');groceryOptions.className='grocery-options';groceryOptions.innerHTML=`<div class="grocery-fields"><label class="compact-field">Quantity<input name="amount" type="number" min="0" max="100000" step="0.01" placeholder="e.g. 2" aria-label="Grocery quantity"></label><label class="compact-field">Unit<select name="unit" aria-label="Grocery unit">${options(unitOptions,'each')}</select></label></div>`;
 const groceryNote=document.createElement('label');groceryNote.className='compact-field grocery-note';groceryNote.append('Notes (optional)', $('#groceryForm [name=quantity]'));
 const notes=document.createElement('details');notes.className='grocery-notes';notes.innerHTML='<summary>Notes (optional)</summary>';notes.append(groceryNote);groceryOptions.append(notes);$('#groceryForm').append(groceryOptions);
 $('#pantryForm [name=unit]').innerHTML=options(unitOptions,'each');
 $('#groceryList').insertAdjacentHTML('beforebegin',`<div class="shopping-tools">${button('Put purchased items in pantry','id="transferPurchased"')}${button('Review grocery changes','id="reviewGroceryChanges"','button hidden')}${button('Shop at Walmart','id="shopWalmart"')}<p id="shoppingProgress" class="muted" aria-live="polite"></p></div>`);
 $('#recipeList').insertAdjacentHTML('beforebegin',`<div class="recipe-filters"><input id="recipeSearch" type="search" aria-label="Search recipes" placeholder="Find a recipe or ingredient"><select id="recipeTime" aria-label="Preparation time"><option value="0">Any cook time</option><option value="15">15 minutes or less</option><option value="30">30 minutes or less</option><option value="45">45 minutes or less</option></select><label class="check"><input id="recipeFavorites" type="checkbox"> Favorites</label><label class="check"><input id="recipePantry" type="checkbox"> All ingredients at home</label><label class="check"><input id="recipeUseSoon" type="checkbox"> Use soon</label></div><div id="recipeImport"></div>`);
 $('#taskFields').insertAdjacentHTML('beforeend','<fieldset id="editRotation"><legend>Alternate between members</legend></fieldset>');
 $('#inventoryFields').insertAdjacentHTML('beforeend','<label>Expiration date<input id="itemExpires" type="date"></label><label>Aisle<input id="itemAisle" maxlength="60" list="aisles"></label><datalist id="aisles"><option>Produce</option><option>Dairy & eggs</option><option>Meat & seafood</option><option>Frozen</option><option>Pantry & other</option></datalist>');
 $('#itemUnit').innerHTML=options(unitOptions);
 const more=document.createElement('details');more.id='eventMore';more.innerHTML='<summary>More options</summary>';
 const location=$('#eventLocation').closest('label'),repeat=$('#eventRepeat').closest('.form-grid');location.before(more);more.append(location,$('#eventReminder').closest('label'),repeat,$('#eventNotes').closest('label'));
 $('#eventForm').addEventListener('invalid',e=>{if(more.contains(e.target))more.open=true;},true);
 document.body.insertAdjacentHTML('beforeend',`<dialog id="pickerDialog" aria-labelledby="pickerDialogHeading"><div class="dialog-heading"><h2 id="pickerDialogHeading">Choose something good</h2>${button(icon('close'),'data-close aria-label="Close recipe picker"','icon')}</div><p id="pickerDate" class="muted"></p><div id="pickerFilters"></div><div id="pickerRecipes"></div></dialog><dialog id="previewDialog" aria-labelledby="previewTitle"><form id="previewForm"><div class="dialog-heading"><h2 id="previewTitle"></h2>${button(icon('close'),'data-close aria-label="Close preview"','icon')}</div><p id="previewDescription" class="muted"></p><div id="previewWarnings" class="notice hidden"></div><div id="previewRows"></div><p id="previewError" class="error" role="alert"></p><div class="dialog-actions">${button('Cancel','data-close')}<button class="primary" id="confirmPreview">Confirm changes</button></div></form></dialog><dialog id="postponeDialog" aria-labelledby="postponeDialogHeading"><form id="postponeForm"><div class="dialog-heading"><h2 id="postponeDialogHeading">Postpone this task</h2>${button(icon('close'),'data-close aria-label="Close postpone"','icon')}</div><label>New due date<input id="postponeDate" type="date" required></label><p class="muted">The recurring schedule stays the same.</p><p id="postponeError" class="error" role="alert"></p><button class="primary">Save date</button></form></dialog>`);
 document.body.insertAdjacentHTML('beforeend',`<dialog id="macroEntryDialog" aria-labelledby="macroEntryTitle"><form id="macroEntryForm"><div class="dialog-heading"><h2 id="macroEntryTitle">Edit food log</h2>${button(icon('close'),'data-close aria-label="Close food log editor"','icon')}</div><label>Food or meal<input id="macroEntryName" required maxlength="100"></label><div class="form-grid"><label>Date eaten<input id="macroEntryDate" type="date" required></label><label>Servings eaten<input id="macroEntryServings" type="number" min="0.25" max="20" step="0.25" required></label></div><p class="muted">Amounts below are per serving. Changing servings recalculates the logged totals.</p><div class="macro-target-grid">${macroNames.map(name=>`<label>${name[0].toUpperCase()+name.slice(1)} per serving (g)<input id="macroEntry${name}" type="number" min="0" max="1000" step="0.1" required></label>`).join('')}</div><p id="macroEntryError" class="error" role="alert"></p><div class="dialog-actions">${button('Cancel','data-close')}<button class="primary" type="submit" id="macroEntrySave">Save changes</button></div></form></dialog>`);
 $('#pickerFilters').innerHTML=$('.recipe-filters').outerHTML.replaceAll('recipeSearch','pickerSearch').replaceAll('recipeTime','pickerTime').replaceAll('recipeFavorites','pickerFavorites').replaceAll('recipePantry','pickerPantry').replaceAll('recipeUseSoon','pickerUseSoon').replaceAll('Search recipes','Search recipes to plan');
 $('#recipeDialog .dialog-actions').insertAdjacentHTML('afterbegin',button(icon('star')+' Favorite','id="favoriteRecipe"','button')+button('Already cooked','id="cookMeal"','button'));
 for(const [id,name] of Object.entries({menuBtn:'menu',settingsBtn:'settings',miniPrev:'prev',miniNext:'next',prevBtn:'prev',nextBtn:'next',mealWeekPrev:'prev',mealWeekNext:'next'}))$('#'+id).innerHTML=icon(name);
 $$('[data-close]').forEach(b=>{if(b.classList.contains('icon'))b.innerHTML=icon('close');});
 function collapseMacros(container,id,summaryId){const fields=container.querySelector('.macro-target-grid'),details=document.createElement('details');details.id=id;details.className='macro-edit-details';details.innerHTML='<summary>Adjust macro values</summary>';fields.before(Object.assign(document.createElement('p'),{id:summaryId,className:'muted macro-value-summary'}));fields.before(details);details.append(fields);}
 collapseMacros($('#macroEntryForm'),'macroEntryDetails','macroEntrySummary');collapseMacros($('#recipeLogFields'),'recipeMacroDetails','recipeMacroSummary');
 $('#recipeDialog .form-grid').id='recipePlanFields';
 $('#recipeDate').closest('label').insertAdjacentHTML('afterend','<label>Meal slot<select id="recipeSlot">'+mealSlots.map(slot=>`<option value="${slot}">${slot[0].toUpperCase()+slot.slice(1)}</option>`).join('')+'</select></label>');
 $('#recipeTitle').parentElement.after(Object.assign(document.createElement('nav'),{id:'recipeIntent',className:'section-tabs'}));$('#recipeIntent').setAttribute('aria-label','Recipe action');
 $('#recipeIntent').innerHTML=[['plan','Plan'],['cook','Cook'],['log','Log eaten']].map(([intent,label])=>button(label,`data-recipe-intent="${intent}" aria-pressed="false"`)).join('');
 $('#recipeLogServings').value='1';$('#recipeLogServings').required=true;$('#recipeLogDate').required=true;
 const recipeOptions=document.createElement('details');recipeOptions.id='recipeOptions';recipeOptions.className='recipe-options';recipeOptions.innerHTML='<summary>Recipe options</summary><div class="recipe-options-actions"></div>';$('#recipeDialog .dialog-actions').before(recipeOptions);for(const id of ['favoriteRecipe','editRecipeBtn','deleteRecipeBtn','addIngredients','cookMeal'])recipeOptions.lastElementChild.append($('#'+id));
 for(const [container,id,label] of [['#macroTargetsForm .macro-target-grid','macroTargetCalories','Daily calories (optional)'],['#macroManualForm .macro-target-grid','macroManualCalories','Calories (optional)'],['#recipeLogFields .macro-target-grid','recipeLogCalories','Calories per serving (optional)'],['#macroEntryForm .macro-target-grid','macroEntryCalories','Calories per serving (optional)']])$(container).insertAdjacentHTML('afterbegin','<label>'+label+'<input id="'+id+'" type="number" min="0" max="9000" step="1" placeholder="Calculate from macros"></label>');
 $('#macroManualForm .macro-target-grid').insertAdjacentHTML('afterend','<label class="food-log-source">Nutrition source<select id="macroManualSource"><option value="entered">Entered values</option><option value="label">Package label</option><option value="reference">Reference data</option><option value="estimate">Estimate</option></select></label>');
 const mobileAccount=$('#accountBtn');mobileAccount.innerHTML=icon('account')+'<span>Account</span>';

 const workspaces={calendar:$('#calendarWorkspace'),home:$('#homeWorkspace'),workouts:$('#workoutWorkspace'),media:$('#mediaWorkspace')};
 const workspace=destination=>Object.hasOwn(workspaces,destination)?workspaces[destination]:workspaces.home;
 const scrollElement=destination=>destination==='calendar'?$('#calendarContent'):workspace(destination);
 const scrollKey=()=>state.app+'/'+(sections[state.app]||'');
 const rememberScroll=()=>scrollPositions.set(scrollKey(),scrollElement(state.app).scrollTop);
 function applySections(){
  todayPanel.classList.toggle('hidden',state.app!=='meals'||sections.meals!=='today');$('#mealWeekPanel').classList.toggle('hidden',state.app!=='meals'||sections.meals!=='week');recipeCard.classList.toggle('hidden',state.app!=='meals'||sections.meals!=='recipes');balance.classList.toggle('hidden',state.app!=='meals'||sections.meals!=='recipes');
  groceryCard.classList.toggle('hidden',state.app!=='shopping'||sections.shopping!=='list');pantryCard.classList.toggle('hidden',state.app!=='shopping'||sections.shopping!=='pantry');
  for(const [name,selector] of [['meals','[data-meal-view]'],['shopping','[data-shopping-view]']])for(const tab of $$(selector)){const active=(tab.dataset.mealView||tab.dataset.shoppingView)===sections[name];tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;}
 }
 function chooseSection(name,view){if(!(['today','week','recipes'].includes(view)&&name==='meals'||['list','pantry'].includes(view)&&name==='shopping'))return;rememberScroll();sections[name]=view;applySections();renderFoodActivity();scrollElement(state.app).scrollTop=scrollPositions.get(scrollKey())||0;}
 for(const nav of [mealNav,shoppingNav])nav.addEventListener('keydown',event=>{const tabs=[...nav.querySelectorAll('[role=tab]')],index=tabs.indexOf(document.activeElement);if(index<0||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].click();tabs[next].focus();});
 function resetPersonalDrafts(){if(viewAccount===state.homeAccount)return;viewAccount=state.homeAccount;macroEditor=null;selectedMeal=null;selectedRecipe=null;recipeIntent='plan';macroTargetsDirty=false;deletedMacro=null;sections.meals='today';sections.shopping='list';scrollPositions.clear();scrollElement(state.app).scrollTop=0;$('#macroManualForm').reset();$('#macroEntryForm').reset();$('#macroDate').value=today();$('#macroManualError').textContent='';for(const form of ['taskForm','groceryForm','pantryForm','mealForm'])$('#'+form).reset();$('#mealResult').textContent='';$('#taskFilter').value='upcoming';$('#recipeTime').value='0';$('#pickerTime').value='0';$('#pantrySort').value='expires';for(const id of ['recipeSearch','pickerSearch','pantrySearch'])$('#'+id).value='';for(const id of ['recipeFavorites','recipePantry','recipeUseSoon','pickerFavorites','pickerPantry','pickerUseSoon'])$('#'+id).checked=false;}
 function navigate(destination,refresh=true){
  rememberScroll();
  if(!destinations.includes(destination))destination='home';
  state.app=destination;settings.destination=destination;write('hearth-settings',settings);
  $$('[data-app]').forEach(b=>{b.classList.toggle('active',b.dataset.app===destination);if(b.dataset.app===destination)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  const activeWorkspace=workspace(destination);
  for(const panel of Object.values(workspaces))panel.classList.toggle('hidden',panel!==activeWorkspace);
  $('#sidebar').classList.toggle('hidden',destination!=='calendar');$('#menuBtn').classList.toggle('hidden',destination!=='calendar');document.body.classList.remove('sidebar-open');
  $$('[data-destination]').forEach(el=>el.classList.toggle('hidden',el.dataset.destination!==destination));
  $('#homeWorkspace').dataset.screen=destination;
  const heading=headings[destination];
  if(heading){
   $('#homeWorkspace .home-heading h1').textContent=heading;
   const subtitle=$('#homeWorkspace .workspace-subtitle');
   subtitle.classList.toggle('hidden',destination!=='home');
   if(destination==='home')subtitle.textContent=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  }
  if(destination!=='media'){render();if(destination==='workouts')workouts.render();}
  scrollElement(destination).scrollTop=scrollPositions.get(scrollKey())||0;
  if(refresh&&destination==='media')ctx.loadMedia();
  else if(refresh){if(destination!=='calendar'&&destination!=='workouts')loadHome();sync();}
 }
 $$('[data-app]').forEach(b=>b.onclick=()=>navigate(b.dataset.app));

 function rotationFields(target,selected=[]){const list=members();$('#'+target).innerHTML='<legend>Alternate between members</legend>'+list.map(m=>`<label class="check"><input type="checkbox" value="${esc(m)}" ${selected.includes(m)?'checked':''} ${list.length<2?'disabled':''}>${esc(person(m))}</label>`).join('')+(list.length<2?'<p class="muted">Available with two or more household members.</p>':'');}
 function updateMembers(){const key=members().join('|');if($('#createAssignee').dataset.members===key)return;const selected=$$('#createRotation input:checked').map(input=>input.value);$('#createAssignee').innerHTML=memberOptions($('#createAssignee').value);$('#createAssignee').dataset.members=key;rotationFields('createRotation',selected);}
 function prepareItem(item){if(item.unit&&!Array.from($('#itemUnit').options).some(o=>o.value===item.unit))$('#itemUnit').insertAdjacentHTML('beforeend',options([item.unit],item.unit));$('#itemUnit').value=item.unit||'each';$('#itemExpires').value=item.expires||'';$('#itemAisle').value=item.aisle||aisleFor(item.name);$('#itemAisle').closest('label').classList.toggle('hidden',item.kind!=='groceries');$('#itemAssignee').innerHTML=memberOptions(item.assignedTo);rotationFields('editRotation',item.rotation||[]);}
 function itemFields(){return {expires:$('#itemExpires').value,aisle:$('#itemAisle').value,rotation:$$('#editRotation input:checked').map(e=>e.value)};}
 function row(item,kind,note=''){return `<div class="list-row ${item.done?'done':''} ${kind==='tasks'&&!item.done&&item.due&&item.due<today()?'overdue':''}">${kind!=='pantry'?`<label class="checkbox-target"><input type="checkbox" aria-label="Complete ${esc(item.name)}" data-check="${esc(item.id)}" data-kind="${kind}" ${item.done?'checked':''}></label>`:icon('shopping')}<span class="item-copy"><strong>${esc(item.name)}</strong>${item.pending?'<span class="pending-label">Waiting to sync</span>':''}<small>${esc([item.due,item.amount!=null&&(kind!=='groceries'||Number(item.amount)>0)?item.amount+' '+(item.unit||'each'):'',item.quantity,item.assignedTo?person(item.assignedTo):'',item.priority==='high'?'High priority':'',item.repeat&&item.repeat!=='none'?'Repeats '+item.repeat:'',item.expires?'Expires '+item.expires:'',item.skipped?'Skipped':''].filter(Boolean).join(' · '))}</small>${note?'<small class="grocery-source">'+esc(note)+'</small>':''}</span>${kind==='tasks'?'<details class="meal-menu task-menu"><summary data-task-menu="'+esc(item.id)+'" aria-label="More actions for '+esc(item.name)+'">'+icon('menu')+'</summary>':''}<div class="row-actions">${kind==='tasks'&&!item.done?button('Postpone',`data-postpone="${item.id}"`,'text-button')+(item.repeat&&item.repeat!=='none'?button('Skip',`data-skip="${item.id}"`,'text-button'):''):''}${kind==='groceries'?button(icon('stock'),`data-stock="${item.id}" aria-label="Move ${esc(item.name)} to pantry"`,'icon'):''}${kind==='groceries'&&!item.done?`<a href="https://www.walmart.com/search?q=${encodeURIComponent(item.name)}" target="_blank" rel="noopener" class="text-button walmart-link">Walmart</a>`:''}${button(kind==='tasks'?'Edit':icon('edit'),`data-edit-item="${item.id}" data-kind="${kind}" aria-label="Edit ${esc(item.name)}"`,kind==='tasks'?'text-button':'icon')}${button(kind==='tasks'?'Delete':icon('close'),`data-delete-item="${item.id}" data-kind="${kind}" aria-label="Delete ${esc(item.name)}"`,kind==='tasks'?'text-button':'icon')}</div>${kind==='tasks'?'</details>':''}</div>`;}
 function renderTasks(){const filter=$('#taskFilter').value;let tasks=homeItems('tasks').filter(t=>filter==='all'||filter==='done'&&t.done||filter==='mine'&&!t.done&&t.assignedTo===(ctx.currentMember?.()||'device')||filter==='upcoming'&&!t.done);tasks.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||({high:0,normal:1,low:2}[a.priority||'normal']-{high:0,normal:1,low:2}[b.priority||'normal']));
  $('#taskList').innerHTML=['Overdue','Today','Later','Completed'].map(group=>{const list=tasks.filter(t=>(t.done?'Completed':t.due&&t.due<today()?'Overdue':t.due===today()?'Today':'Later')===group);return list.length?`<section class="list-group"><h3>${group}<span>${list.length}</span></h3>${list.map(t=>row(t,'tasks')).join('')}</section>`:'';}).join('')||'<div class="empty empty-illustrated"><img src="/images/empty-tasks.jpg" class="empty-art" alt=""><strong>A little breathing room.</strong><p>Add a task above when something needs doing.</p></div>';
 }
 function renderShopping(){const groceries=homeItems('groceries'),active=groceries.filter(i=>!i.done),done=groceries.filter(i=>i.done),aisles=[...new Set(active.map(i=>i.aisle||aisleFor(i.name)))].sort();
  const meals=homeItems('meals'),recipes=allRecipes(),reductions=shoppingReductions(meals,recipes,homeItems('pantry'),groceries);
  const review=$('#reviewGroceryChanges');review.classList.toggle('hidden',!reductions.length);
  review.textContent=`Review grocery changes (${reductions.length})`;
  const mealSources=plannedGrocerySources(meals,recipes);
  const groceryNote=item=>{
   if(!plannedGroceryAmount(item))return '';
   const sources=[...(mealSources.get(ingredientKey(item))||[])];
   return sources.length?'For '+sources.join(', '):'Added for meal plans';
  };
  $('#shoppingProgress').textContent=`${done.length} of ${groceries.length} picked up · ${active.length} remaining`;
  $('#transferPurchased').disabled=!done.length;$('#transferPurchased').classList.toggle('hidden',!done.length);$('#transferPurchased').textContent='Put away purchased items ('+done.length+')';
  $('#groceryList').innerHTML=aisles.map(a=>`<section class="list-group"><h3>${esc(a)}</h3>${active.filter(i=>(i.aisle||aisleFor(i.name))===a).map(i=>row(i,'groceries',groceryNote(i))).join('')}</section>`).join('')+(done.length?`<details class="purchased"><summary>Purchased (${done.length})</summary>${done.map(i=>row(i,'groceries')).join('')}</details>`:'')||'<div class="empty empty-illustrated"><img src="/images/empty-kitchen.jpg" class="empty-art" alt=""><strong>You’re all stocked up.</strong><p>Add an item or build a list from your meals.</p></div>';
  const pantry=homeItems('pantry'),query=$('#pantrySearch').value.trim().toLowerCase(),sort=$('#pantrySort').value;
  const filtered=pantry.filter(item=>String(item.name).toLowerCase().includes(query)).sort((a,b)=>(sort==='expires'?(Number(a.amount<=0)-Number(b.amount<=0))||(isDateKey(a.expires)?a.expires:'9999-12-31').localeCompare(isDateKey(b.expires)?b.expires:'9999-12-31'):0)||a.name.localeCompare(b.name));
  $('#pantryCount').textContent=pantry.length?(query?filtered.length+' of '+pantry.length:pantry.length)+' pantry items':'';
  $('#pantryList').innerHTML=filtered.map(i=>row(i,'pantry')).join('')||(query?'<p class="muted">No pantry items match this search.</p>':'<div class="empty empty-illustrated"><img src="/images/empty-kitchen.jpg" class="empty-art" alt=""><p class="muted">Add what’s in your kitchen to get useful meal matches.</p></div>');
  const soon=useSoon(pantry);$('#useSoon').classList.toggle('hidden',!soon.length);$('#useSoon').innerHTML='<strong>Use soon</strong><p>'+soon.map(i=>esc(i.name)+' · '+(i.expires<today()?'date passed':esc(i.expires))).join('<br>')+'</p>'+button('Find meals to use these','id="findUseSoon"','text-button');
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
 function renderMacros(){
  const targets=macroTargets(),date=macroDate(),entries=macroLogs().filter(entry=>entry.date===date).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))),totals=dayMacros(entries,date);
  const accountChanged=$('#macroTargetsForm').dataset.account!==state.homeAccount;
  if(accountChanged||!macroTargetsDirty){
   $('#loadSyncedTargets').classList.add('hidden');
   for(const name of macroNames)$('#macroTarget'+name[0].toUpperCase()+name.slice(1)).value=targets?.[name]??'';
   $('#macroTargetCalories').value=targets?.calories??'';$('#macroTargetsForm').dataset.account=state.homeAccount;
  }
  if(accountChanged){macroTargetsDirty=false;deletedMacro=null;$('#macroTargetsDetails').open=false;}
  $('#macroTargetSummary').textContent=targets?`${targets.protein} P · ${targets.carbs} C · ${targets.fat} F`:'';
  $('#macroUndo').classList.toggle('hidden',!deletedMacro||deletedMacro.account!==state.homeAccount);
  const calories=dayCalories(entries,date),calorieGoal=targets?macroCalories(targets):null;$('#macroProgress').innerHTML=targets?`<p class="macro-calories"><strong>${calories} kcal logged</strong><span>Label calories when entered; otherwise calculated from macros</span></p><div class="macro-progress-grid"><div class="macro-progress calorie-progress"><div><strong>Calories</strong><span>${calories} / ${calorieGoal} kcal</span></div><progress value="${Math.min(calories,calorieGoal)}" max="${calorieGoal}" aria-label="Calories progress"></progress><small>${Math.abs(calorieGoal-calories)} kcal ${calories>calorieGoal?'over target':'remaining'}</small></div>${macroNames.map(name=>{const value=Math.round(totals[name]*10)/10,target=targets[name],remaining=Math.round((target-value)*10)/10;return `<div class="macro-progress"><div><strong>${name[0].toUpperCase()+name.slice(1)}</strong><span>${value} / ${target} g</span></div><progress value="${Math.min(value,target)}" max="${target}" aria-label="${name} progress"></progress><small>${remaining>=0?remaining+' g remaining':Math.abs(remaining)+' g over target'}</small></div>`;}).join('')}</div>`:`<p class="macro-calories"><strong>${calories} kcal logged</strong><span>${Math.round(totals.protein*10)/10} g protein · ${Math.round(totals.carbs*10)/10} g carbs · ${Math.round(totals.fat*10)/10} g fat</span></p><p class="muted">Set your daily targets to see what remains and get meal suggestions.</p>`;
  $('#macroLogCount').textContent=entries.length?`${entries.length} logged`:'';
  $('#macroLogList').innerHTML=entries.map(entry=>`<div class="macro-log-row"><span><strong>${esc(entry.name)}</strong><small>${entry.servings?`${esc(entry.servings)} serving${entry.servings===1?'':'s'} · `:''}${Math.round(entry.macros.protein*10)/10} g protein · ${Math.round(entry.macros.carbs*10)/10} g carbs · ${Math.round(entry.macros.fat*10)/10} g fat · ${macroCalories(entry.macros)} kcal</small><small>${esc(nutritionDescription(entry))}</small></span><div class="macro-log-actions">${button(icon('edit'),`data-edit-macro="${esc(entry.id)}" aria-label="Edit ${esc(entry.name)} in macro log"`,'icon')}${button(icon('close'),`data-delete-macro="${esc(entry.id)}" aria-label="Remove ${esc(entry.name)} from macro log"`,'icon')}</div></div>`).join('')||'<p class="muted">Nothing logged for this day. Choose Log eaten on a meal, or add another food below.</p>';
  const recent=recentFoods(8);
  $('#macroRecentFoods').innerHTML=recent.map(entry=>button(esc(entry.name),`data-repeat-macro="${esc(entry.id)}"`)).join('')||'<p class="muted">Your logged foods will appear here so you can reuse their portions and macros.</p>';
  if(targets){const remaining=remainingMacros(targets,totals);$('#recipeRecommendationHint').textContent=macroNames.every(name=>remaining[name]===0)?'Daily macro targets reached. Choose a meal you enjoy; estimates may differ from what you eat.':`Suggestions use your remaining ${Math.round(remaining.protein)} g protein, ${Math.round(remaining.carbs)} g carbs, and ${Math.round(remaining.fat)} g fat for ${date}. Recipe amounts are estimates unless you entered them.`;}
  else $('#recipeRecommendationHint').textContent='Set daily macro targets to see suggestions based on what you have eaten. Recipes also match your pantry and groceries.';
 }
 function openMacroEditor(id,repeat=false,source=null){
  const entry=source||macroLogs().find(row=>row.id===id);if(!entry)return;
  const servings=Number(entry.servings)>=0.25&&Number(entry.servings)<=20?Number(entry.servings):1;
  const perServing=safeRecipeMacros({macros:entry.perServing})||{...Object.fromEntries(macroNames.map(name=>[name,Math.round(entry.macros[name]/servings*10)/10])),...(entry.macros.calories!=null?{calories:Math.round(entry.macros.calories/servings)}:{})};
  macroEditor={entry,repeat,account:state.homeAccount,servings,perServing};
  $('#macroEntryTitle').textContent=repeat?'Log this food again':'Edit food log';$('#macroEntrySave').textContent=repeat?'Add to log':'Save changes';
  $('#macroEntryName').value=entry.name;$('#macroEntryDate').value=repeat?macroDate():entry.date;$('#macroEntryServings').value=servings;
  for(const name of macroNames)$('#macroEntry'+name).value=perServing[name];$('#macroEntryCalories').value=perServing.calories??'';
  $('#macroEntryError').textContent='';$('#macroEntryDetails').open=false;$('#macroEntrySummary').textContent=nutritionSummary(perServing,entry);$('#macroEntryDialog').showModal();
 }
 function recipeCards(prefix='recipe',target='#recipeList',picking=false){const q=$('#'+prefix+'Search').value.toLowerCase().trim(),max=Number($('#'+prefix+'Time').value),fav=favorites(),pantry=homeItems('pantry').filter(i=>i.amount>0),groceries=homeItems('groceries'),soon=useSoon(pantry);
  const targets=macroTargets(),consumed=dayMacros(macroLogs(),picking?pickerDay:macroDate()),remaining=targets?remainingMacros(targets,consumed):null,hasNeed=remaining&&macroNames.some(name=>remaining[name]>0);
  const list=allRecipes().map(recipe=>{
   const r={...recipe,macros:safeRecipeMacros(recipe)};
   const stock=Array.isArray(r.portions)?shoppingPreview([{recipeSnapshot:r,servings:r.servings,due:picking?pickerDay:macroDate()}],[],pantry,groceries):[];
   return {...r,needed:stock.length||r.ingredients.length,owned:stock.filter(row=>row.owned>=row.required).length,
    listed:stock.filter(row=>row.owned<row.required&&!row.amount).length,fit:targets?mealFit(r,targets,consumed):null};
  }).filter(r=>(!q||(r.name+' '+r.ingredients.join(' ')).toLowerCase().includes(q))&&(!max||r.minutes<=max)&&(!$('#'+prefix+'Favorites').checked||fav.includes(r.id))&&(!$('#'+prefix+'Pantry').checked||r.owned===r.needed)&&(!$('#'+prefix+'UseSoon').checked||r.ingredients.some(i=>hasIngredient(soon,i)))).sort((a,b)=>{
   const pantryFit=b.owned/Math.max(1,b.needed)-a.owned/Math.max(1,a.needed);
   return hasNeed&&(b.fit?.score??-Infinity)-(a.fit?.score??-Infinity)||pantryFit;
  });
  $(target).innerHTML=list.map((r,index)=>`<button class="recipe-button" ${picking?'data-pick':'data-recipe'}="${esc(r.id)}"><span class="recipe-art">${r.image?`<img src="${esc(r.image)}" alt="" class="recipe-thumb" loading="lazy">`:icon('meals')}</span><span><strong>${esc(r.name)} ${r.custom?'<span class="custom-badge">Custom</span>':''}</strong><small>${r.minutes} min · ${r.servings} servings ${fav.includes(r.id)?' · Favorite':''}</small><small>${r.owned}/${r.needed} ingredient quantities at home · ${r.listed} covered by shopping</small>${r.macros?`<small>${macroCalories(r.macros)} kcal · ${Math.round(r.macros.protein)} g P · ${Math.round(r.macros.carbs)} g C · ${Math.round(r.macros.fat)} g F per serving</small>`:''}<small>${esc(nutritionDescription(r))}</small>${hasNeed&&index<3&&r.fit?.score>0?`<small class="macro-fit">Good fit · ${esc(r.fit.reason)}</small>`:''}</span>${icon('next')}</button>`).join('')||'<p class="empty">No matching recipes. Try another search or clear a filter.</p>';
 }
 const locksCookedRecipe=meal=>!!meal?.leftoverSourceId||remainingLeftovers(meal)!==null;
 const countText=count=>count+' '+(count===1?'serving':'servings');
 const mealSlot=meal=>mealSlots.includes(meal.mealSlot)?meal.mealSlot:'dinner';
 const slotLabel=meal=>mealSlot(meal).replace(/^./,letter=>letter.toUpperCase());
 const bySlot=(a,b)=>mealSlots.indexOf(mealSlot(a))-mealSlots.indexOf(mealSlot(b));
 function mealActions(meal){
  const eaten=macroLogs().filter(entry=>entry.mealId===meal.id),count=eaten.reduce((total,entry)=>total+(Number(entry.servings)||1),0);
  const primary=meal.done?button(count?'Log another portion':'Log eaten',`data-eaten-meal="${meal.id}"`,'primary'):button('Start cooking',`data-start-meal="${meal.id}"`,'primary');
  const stage=meal.leftoverSourceId?'Leftovers':meal.done?'Cooked':cookingMeal===meal.id?'Cooking':'Planned';
  const logged=count?` · Eaten: ${quantity(count)} servings logged by you`:'';
  const warning=recipeFor(meal,allRecipes())?'':'<small class="error">Choose a replacement recipe.</small>';
  const remaining=remainingLeftovers(meal);
  const portionStatus=remaining===null?'':` · ${countText(remaining)} left`;
  const leftovers=meal.done&&!meal.leftoverSourceId?button('Count leftovers',`data-count-leftovers="${esc(meal.id)}"`,'text-button')+
   (remaining>=1?button('Plan leftovers',`data-plan-leftovers="${esc(meal.id)}"`,'text-button'):''):'';
  const remove=meal.leftoverSourceId?`data-remove-leftovers="${esc(meal.id)}"`:`data-delete-item="${esc(meal.id)}" data-kind="meals"`;
  return '<div class="meal-flow"><small class="meal-stage">'+slotLabel(meal)+' &middot; '+stage+portionStatus+logged+'</small>'+warning+'<div class="meal-flow-actions">'+primary+'<details class="meal-menu"><summary data-meal-menu="'+esc(meal.id)+'" aria-label="More actions for '+esc(meal.name)+'">'+icon('menu')+'</summary><div>'+button('Edit plan',`data-edit-meal="${meal.id}"`,'text-button')+button('Move to tomorrow',`data-move-meal="${meal.id}" title="Move to ${dateKey(addDays(parseDay(meal.due||today()),1))}"`,'text-button')+(!meal.done?button('Already cooked',`data-cook="${meal.id}"`,'text-button')+button('Log eaten',`data-eaten-meal="${meal.id}"`,'text-button'):'')+leftovers+button('Remove from plan',remove,'text-button danger')+'</div></details></div></div>';
 }
 async function moveMealLater(button){
  const meal=homeItems('meals').find(item=>item.id===button.dataset.moveMeal);if(!meal)return;
  const account=state.homeAccount,due=dateKey(addDays(parseDay(meal.due||today()),1));button.disabled=true;
  try{await homeChange('meals',{...meal,due});if(account!==state.homeAccount)return;toast('Meal moved to '+parseDay(due).toLocaleDateString(undefined,{month:'short',day:'numeric'}));}
  catch(error){if(account===state.homeAccount)toast(error.message||'Could not move this meal.');}
  finally{button.disabled=false;if(account===state.homeAccount){const summary=$$('[data-meal-menu]').find(item=>item.dataset.mealMenu===meal.id&&item.checkVisibility());(summary||$('#mealTab-'+sections.meals)).focus({preventScroll:true});}}
 }
 function plannedMealCard(meal){return '<div class="planned-meal">'+button(esc(meal.name),`data-planned-meal="${meal.id}"`,'text-button')+'<small>'+meal.servings+' servings</small>'+mealActions(meal)+'</div>';}
 function cookingQueue(start){
  const end=dateKey(addDays(parseDay(start),2));
  return homeItems('meals').filter(meal=>!meal.done&&meal.due>=start&&meal.due<=end).sort((a,b)=>a.due.localeCompare(b.due)||bySlot(a,b));
 }
 function cookingRows(start){
  return cookingQueue(start).map(meal=>{
   const day=meal.due===today()?'Today':parseDay(meal.due).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
   return '<div class="upcoming-meal"><small>'+esc(day)+' &middot; '+slotLabel(meal)+'</small>'+button(esc(meal.name),`data-start-meal="${esc(meal.id)}" aria-label="Start cooking ${esc(meal.name)}"`,'text-button')+'</div>';
  }).join('')||'<p class="muted">Nothing left to cook for these three days.</p>';
 }
 function renderToday(){$('#upcomingCookingList').innerHTML=cookingRows(macroDate());const date=macroDate(),meals=homeItems('meals').filter(meal=>meal.due===date).sort(bySlot);$('#todayMealHeading').textContent=date===today()?"Today's meals":parseDay(date).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});$('#todayMealList').innerHTML=meals.map(plannedMealCard).join('')||'<div class="today-empty"><p class="muted">No meals planned for this day.</p>'+button('Log a food','id="jumpToFoodLog"','text-button')+'</div>';renderLeftoverBatches();}
 function renderLeftoverBatches(){
  const batches=homeItems('meals').filter(meal=>remainingLeftovers(meal)>0).sort((a,b)=>String(b.due).localeCompare(String(a.due)));
  $('#leftoversPanel').classList.toggle('hidden',!batches.length);
  $('#leftoverBatches').innerHTML=batches.map(meal=>{
   const count=remainingLeftovers(meal);
   return `<div class="leftover-batch"><div><strong>${esc(meal.name)}</strong><small class="muted">${countText(count)} left</small></div><div>
    ${button('Update count',`data-count-leftovers="${esc(meal.id)}"`,'text-button')}
    ${count>=1?button('Plan leftovers',`data-plan-leftovers="${esc(meal.id)}"`,'button'):''}</div></div>`;
  }).join('');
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
  cooking.open(recipe,meal.servings,()=>{if(sameScope(scope))cook(meal,recipe);});
  cookingMeal=meal.id;
  renderWeek();dashboard();
 }
 $('#cookingDialog').addEventListener('close',()=>{if(cookingMeal){cookingMeal=null;renderWeek();dashboard();}});
 function renderWeek(){const first=state.mealWeek,dates=Array.from({length:7},(_,i)=>addDays(first,i));if(!dates.some(date=>dateKey(date)===weekDay))weekDay=dates.some(date=>dateKey(date)===today())?today():dateKey(first);$('#mealWeekTitle').textContent=first.toLocaleDateString(undefined,{month:'short',day:'numeric'})+' - '+addDays(first,6).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  $('#mealWeekDays').innerHTML=dates.map(date=>button('<span>'+esc(date.toLocaleDateString(undefined,{weekday:'short'}))+'</span><strong>'+date.getDate()+'</strong>',`data-week-day="${dateKey(date)}" aria-pressed="${dateKey(date)===weekDay}" aria-label="${esc(date.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'}))}"`)).join('');
  $('#mealWeekGrid').innerHTML=dates.map(date=>{const key=dateKey(date);return `<section class="meal-day ${key===today()?'is-today':''} ${key===weekDay?'selected-day':''}"><strong>${esc(date.toLocaleDateString(undefined,{weekday:'short',day:'numeric'}))}</strong>${homeItems('meals').filter(meal=>meal.due===key).sort(bySlot).map(plannedMealCard).join('')}${button(icon('plus')+' Plan',`data-plan-day="${key}"`)}</section>`;}).join('');renderToday();
 }
 function dailyProgress(){
  const date=today(),logs=macroLogs().filter(entry=>entry.date===date),totals=dayMacros(logs,date),targets=macroTargets(),stored=read('hearth-workouts-'+state.homeAccount,{}),sessions=normalizeSessions(stored?.sessions),profile=normalizeProfile(stored?.profile),schedule=recommendSchedule(profile,sessions,date),next=schedule.find(day=>day.type==='planned');
  const calories=dayCalories(logs,date),goal=targets?macroCalories(targets):null;
  const energy=goal?`<strong>${calories} / ${goal} kcal</strong><progress value="${Math.min(calories,goal)}" max="${goal}" aria-label="Today's calorie progress"></progress>`:`<strong>${calories} kcal logged</strong>`;
  const macroSummary=macroNames.map(name=>`${quantity(totals[name])} g ${name}`).join(' · ');
  const workoutText=!stored?.profile?'Choose your equipment and available days to make a plan.':next?`${next.date===date?'Today':parseDay(next.date).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})} · ${next.workout.exercises.length} exercises · about ${profile.minutes} minutes`:schedule[0]?.reason||'Your recent workouts meet your current plan.';
  return `<article class="card" id="homeMacroSummary"><h2>Today's nutrition</h2><div class="home-calorie-summary">${energy}</div><p class="muted">${macroSummary}</p>${button('Open food log','data-go="meals" data-open-meal-view="today"','text-button')}</article><article class="card" id="homeWorkoutSummary"><h2>Your next workout</h2><p>${esc(workoutText)}</p>${button(stored?.profile?'Log workout':'Set up workouts','data-home-workout','text-button')}</article>`;
 }
 function dashboard(){
  const dashboard=$('#dashboard');
  if(state.app!=='home'){dashboard.replaceChildren();return;}
  const day=today();
  const events=displayEvents().filter(e=>!state.hidden.includes(e.googleCalendarId||'local')&&occursOn(e,day));
  const tasks=homeItems('tasks').filter(t=>!t.done).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')).slice(0,3);
  const meals=homeItems('meals').filter(meal=>meal.due===day).sort(bySlot);
  const planned=meals.map(meal=>{
   const recipe=recipeFor(meal,allRecipes());
   return `<div class="dinner-preview">${recipe?.image?`<img src="${esc(recipe.image)}" alt="" class="dinner-thumb">`:''}
    <div><strong>${esc(meal.name)}</strong><p class="muted">${meal.servings} servings${meal.done?' &middot; Cooked':''}</p>${mealActions(meal)}</div></div>`;
  }).join('');
  const taskRows=tasks.map(task=>`<label class="dashboard-task"><input type="checkbox" data-check="${esc(task.id)}" data-kind="tasks" aria-label="Complete ${esc(task.name)}"><span>${esc(task.name)}<small class="${task.due&&task.due<day?'error':'muted'}">${esc(task.due||'Anytime')}</small></span></label>`).join('');
  const groceries=homeItems('groceries').filter(item=>!item.done).length;
  const expiring=useSoon(homeItems('pantry')).length;
  dashboard.innerHTML=`
   <article class="card dinner-card"><h2>Today&rsquo;s meals</h2>${planned||'<p class="muted">Nothing planned for today.</p>'+button('Plan a meal',`data-plan-day="${day}"`,'primary')}</article>
   <article class="card home-cooking"><h2>Cook in the next 3 days</h2>${cookingRows(day)}</article>
   ${dailyProgress()}
   <article class="card shopping-summary"><h2>Shopping</h2><p class="summary-count">${groceries} ${groceries===1?'item':'items'} to pick up</p>
    ${expiring?`<p class="muted">${expiring} pantry ${expiring===1?'item':'items'} to use soon</p>`:''}${button('Open shopping list '+icon('next'),'data-go="shopping"','text-button')}</article>
   <article class="card day-card"><h2>Today&rsquo;s calendar</h2>${events.slice(0,5).map(chip).join('')||'<p class="muted">No events scheduled today.</p>'}${button('Open calendar '+icon('next'),'data-go="calendar"','text-button')}</article>
   <article class="card task-summary"><h2>Tasks</h2>${taskRows||'<p class="muted">No open tasks.</p>'}${button('View tasks '+icon('next'),'data-go="tasks"','text-button')}</article>`;
 }
 function render(){resetPersonalDrafts();queueMicrotask(syncPlannedShopping);updateMembers();$('#homeStatus').textContent=state.shared?(state.homeSyncError?'Sync needs attention: '+state.homeSyncError:state.homePending?'Changes waiting to sync':!state.homeReady?'Connecting to household…':'Household synced'):'Saved on this device';renderTasks();renderShopping();renderWeek();renderMacros();recipeCards();dashboard();applySections();renderFoodActivity();$('#recipeImport').innerHTML=state.shared&&read('hearth-home',{}).recipes?.length?button('Import recipes from this device','id="importRecipes"','text-button'):'';}

 function openPicker(day,meal=null){pickerDay=day;selectedMeal=meal;$('#pickerDate').textContent='Planning for '+parseDay(day).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});recipeCards('picker','#pickerRecipes',true);$('#pickerDialog').showModal();$('#pickerSearch').focus();}
 function openRecipe(id,day=today(),meal=null,intent='plan'){
  const recipe=meal?.recipeSnapshot||allRecipes().find(row=>row.id===id)||recipeFor(meal||{recipeId:id},allRecipes());if(!recipe){openPicker(day,meal);toast('Choose a replacement recipe for this meal.');return;}
  selectedRecipe=recipe;selectedMeal=meal;recipeIntent=intent;$('#recipeTitle').textContent=recipe.name;$('#recipeServings').value=meal?.servings||recipe.servings;$('#recipeDate').value=day;
  $('#recipeSlot').value=meal?mealSlot(meal):'dinner';
  recipePlanBefore=meal?itemSignature(homeItems('meals').find(row=>row.id===meal.id)):null;
  const macros=safeRecipeMacros(recipe);$('#recipeLogCalories').value=macros?.calories??'';$('#recipeLogDate').value=today();$('#recipeLogServings').value='1';$('#recipeLogError').textContent='';for(const name of macroNames)$('#recipeLog'+name[0].toUpperCase()+name.slice(1)).value=macros?.[name]??'';
  $('#recipeMacroDetails').open=!macros;$('#recipeMacroSummary').textContent=macros?nutritionSummary(macros,recipe):'Enter the macros for this food before logging.';$('#recipeOptions').open=false;renderRecipe();$('#recipeDialog').showModal();
 }
 function openMeal(meal,intent='plan'){openRecipe(meal.recipeId,meal.due,meal,intent);}
 function setRecipeIntent(intent){if(!['plan','cook','log'].includes(intent))return;recipeIntent=intent;if(intent==='cook'&&selectedMeal)$('#recipeServings').value=selectedMeal.servings;renderRecipe();}
 function renderRecipe(){
  if(!selectedRecipe)return;const recipe=selectedRecipe,count=Math.max(1,Math.min(20,Number($('#recipeServings').value)||recipe.servings)),values=safeRecipeMacros(recipe),expanded=$('#recipeMethod')?.open;
  const macros=values?'<p class="recipe-macro-summary">'+esc(nutritionSummary(values,recipe))+'</p>':'<p class="muted">'+esc(nutritionDescription(recipe))+'. Enter values when you log a portion.</p>';
  const source=recipeSourceUrl(recipe.sourceUrl);
  const sourceLink=source?`<p><a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Original recipe</a></p>`:'';
  $('#recipeDetails').innerHTML=macros+sourceLink+'<details id="recipeMethod" '+(recipeIntent==='cook'||expanded?'open':'')+'><summary>Ingredients & method ('+count+' servings)</summary>'+(recipe.image?'<div class="recipe-hero"><img src="'+esc(recipe.image)+'" alt=""></div>':'')+(recipe.imagePage?'<p class="recipe-image-credit"><a href="'+esc(recipe.imagePage)+'" target="_blank" rel="noopener noreferrer">Photo: '+esc(recipe.imageCredit||'Wikimedia Commons')+'</a></p>':'')+'<h3>Ingredients for '+count+'</h3><ul>'+recipe.portions.map(portion=>'<li>'+quantity(portion.amount*count/recipe.servings)+' '+esc(portion.unit+' '+portion.name)+'</li>').join('')+'</ul><h3>Method</h3><p class="muted">Directions describe the original '+recipe.servings+' servings.</p><ol>'+recipe.steps.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol></details>';
  if(recipeIntent==='plan'&&!selectedMeal?.done){
   const stock=shoppingPreview([{recipeSnapshot:recipe,servings:count,due:$('#recipeDate').value}],[],homeItems('pantry'),homeItems('groceries'));
   const missing=stock.filter(row=>row.amount>0);
   const different=stock.filter(row=>row.warning);
   $('#recipeDetails').insertAdjacentHTML('afterbegin',`<p class="muted">${missing.length?`${missing.length} ingredients to add to shopping if these quantities are still missing.`:'Pantry and shopping list cover these servings.'}${different.length?' Check the units for '+esc(different.map(row=>row.name).join(', '))+'.':''}</p>`);
  }
  const editable=recipe.custom&&allRecipes().some(row=>row.id===recipe.id);$('#deleteRecipeBtn').classList.toggle('hidden',!editable);$('#editRecipeBtn').classList.toggle('hidden',!editable);$('#favoriteRecipe').setAttribute('aria-pressed',String(favorites().includes(recipe.id)));$('#planRecipe').textContent=selectedMeal?'Save meal':'Plan this meal';
  $('#recipePlanFields').classList.toggle('hidden',recipeIntent==='log');$('#recipeDate').closest('label').classList.toggle('hidden',recipeIntent!=='plan');$('#recipeServings').disabled=locksCookedRecipe(selectedMeal)||recipeIntent==='cook'&&!!selectedMeal;
  $('#recipeSlot').closest('label').classList.toggle('hidden',recipeIntent!=='plan');
  $('#recipeLogFields').classList.toggle('hidden',recipeIntent!=='log');$('#recipeDetails').classList.toggle('hidden',recipeIntent==='log');$('#planRecipe').classList.toggle('hidden',recipeIntent!=='plan');$('#startCooking').classList.toggle('hidden',recipeIntent!=='cook'||!!selectedMeal?.done);$('#cookMeal').classList.toggle('hidden',recipeIntent!=='cook'||!selectedMeal||selectedMeal.done);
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
  if(item.kind==='meals')return item.name+' · '+(item.done?'Cooked':item.servings+' servings on '+item.due);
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
 function showPreview(title,description,rows,build,warnings=[],afterSave=null){preview={title,rows,build,afterSave,scope:activityKey(),fingerprint:fingerprint(currentHome()),warnings};$('#previewTitle').textContent=title;$('#previewDescription').textContent=description;$('#previewError').textContent='';$('#previewWarnings').classList.toggle('hidden',!warnings.length);$('#previewWarnings').textContent=warnings.join(' ');$('#previewRows').innerHTML=rows.map((r,i)=>`<label class="preview-row"><span><strong>${esc(r.name)}</strong><small>${esc(r.note||'')}${r.expires?' · Expires '+esc(r.expires):''}</small></span><span class="quantity-input"><input type="number" aria-label="${esc(r.name)} quantity" data-preview="${i}" min="0" max="${r.maximum??100000}" step="0.01" value="${r.amount}" required><span>${esc(r.unit||'each')}</span></span></label>`).join('')||'<p class="muted">No pantry quantities to deduct. You can still mark this meal cooked.</p>';$('#confirmPreview').disabled=false;$('#previewDialog').showModal();}
 $('#reviewGroceryChanges').onclick=()=>{
  const rows=shoppingReductions(homeItems('meals'),allRecipes(),homeItems('pantry'),homeItems('groceries'));
  if(!rows.length)return;
  showPreview('Review grocery changes','These amounts can come off your list. Set a quantity to zero to keep it.',
   rows.map(({item,amount})=>({...item,amount,maximum:amount,note:`On your list: ${item.amount} ${item.unit}. Added for meals: ${plannedGroceryAmount(item)} ${item.unit}.`})),
   adjusted=>adjusted.filter(row=>row.amount>0).map(row=>{
    const {item}=rows.find(entry=>entry.item.id===row.id);
    const amount=quantity(item.amount-row.amount),planAmount=quantity(plannedGroceryAmount(item)-row.amount);
    return amount?{item:{...item,amount,planAmount}}:{item,remove:true};
   }));
 };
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
   dialog.close();draft.afterSave?.();
   toast(`${draft.title}. ${result.pending?'Waiting to sync.':result.activitySaved?'See Recent food changes.':'Saved.'}`);
  }catch(error){if(preview===draft&&dialog.open)$('#previewError').textContent=error.message;}
  finally{if(preview===draft)confirm.disabled=false;}
 };
 async function shopping(meals){const rows=shoppingPreview(meals,allRecipes(),homeItems('pantry'),homeItems('groceries'));if(!rows.length)return toast('Plan a meal first.');showPreview('Review your shopping list','Adjust what to add. Compatible units are counted together.',rows.map(r=>({...r,note:`Needs ${r.required} · At home ${r.owned} · Already listed ${r.listed}`})),adjusted=>adjusted.filter(r=>r.amount>0).map(r=>{const existing=homeItems('groceries').find(i=>!i.done&&foodKey(i)===foodKey(r));return {item:{...existing,id:existing?.id||crypto.randomUUID(),kind:'groceries',name:r.name,amount:quantity((existing?.amount||0)+r.amount),unit:r.unit,done:false,aisle:existing?.aisle||aisleFor(r.name)}};}),rows.map(r=>r.warning).filter(Boolean));}
 function transfer(items){items=items.filter(Boolean);if(!items.length)return toast('Check purchased items first.');showPreview('Put groceries away','Confirm the quantities you brought home. Items leave the shopping list after transfer.',items.map(i=>({...i,amount:i.amount||0,note:i.quantity||'Enter the amount purchased'})),rows=>{const next=new Map(homeItems('pantry').map(i=>[i.id,{...i}])),changes=[];for(const r of rows){if(r.amount<=0)continue;let stock=[...next.values()].find(p=>foodKey(p)===foodKey(r)&&(p.expires||'')===(r.expires||''));stock={...stock,id:stock?.id||crypto.randomUUID(),kind:'pantry',name:r.name,unit:r.unit,expires:r.expires||'',amount:quantity((stock?.amount||0)+r.amount),done:false};next.set(stock.id,stock);changes.push({item:homeItems('groceries').find(i=>i.id===r.id),remove:true});}const changed=rows.filter(r=>r.amount>0);return [...changes,...[...next.values()].filter(p=>changed.some(r=>foodKey(r)===foodKey(p)&&(r.expires||'')===(p.expires||''))).map(item=>({item}))];});}
 function cook(meal,startedRecipe=null){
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
   showPreview('Made '+current.name,`Review pantry amounts for ${current.servings} servings. Stock with the earliest expiration comes first.`,
    rows.map(row=>({...row,note:'Available '+row.maximum+' '+row.unit})),
    adjusted=>[...adjusted.filter(row=>row.amount>0).map(row=>({item:{...homeItems('pantry').find(item=>item.id===row.id),amount:quantity(row.maximum-row.amount)}})),{item:cooked}],
    warnings,()=>logMealEaten(cooked));
  }catch(error){toast(error.message);openPicker(current.due,current);}
 }
 async function complete(kind,item,done,skipped=false){if(!item)return;try{if(kind==='tasks'&&done&&!item.done){const changes=(await advanceChore(item,skipped)).filter((c,i)=>i===0||!homeItems('tasks').some(t=>t.id===c.item.id));await batch(skipped?'Skip chore':'Complete chore',changes);}else await homeChange(kind,{...item,done});}catch(e){toast(e.message);render();}}
 async function migrateLocal(){const old=read('hearth-home',{}),legacy=read('hearth-custom-recipes',[]);let changed=false;old.recipes||=[];for(const r of old.legacyRecipeMigrationComplete?[]:legacy){const id=await stableUUID('legacy-recipe|'+r.id);if(!old.recipes.some(x=>x.id===id)){old.recipes.push({...r,id,kind:'recipes'});changed=true;}}if(!old.legacyRecipeMigrationComplete){old.legacyRecipeMigrationComplete=true;changed=true;}for(const k of kinds){old[k]||=[];old[k]=old[k].map(item=>{if(!item.id){changed=true;return {...item,id:crypto.randomUUID(),kind:k};}return {...item,kind:k};});}const migrated=migrateMeals(old.meals,[...recipes,...old.recipes]);if(JSON.stringify(migrated)!==JSON.stringify(old.meals)){old.meals=migrated;changed=true;}if(changed)localStorage.setItem('hearth-home',JSON.stringify(old));if(!state.shared)state.home={...state.home,...old};}
 async function migrateShared(){if(!state.shared||outbox.forAccount(state.homeAccount).some(o=>o.type!=='event'))return;const meals=homeItems('meals'),migrated=migrateMeals(meals,allRecipes()),changes=migrated.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(meals[i])).map(item=>({item})).slice(0,200);if(changes.length)await batch('Update planned recipe references',changes);}
 async function importRecipes(){const local=read('hearth-home',{}).recipes||[],existing=homeItems('recipes');const changes=local.filter(r=>!existing.some(e=>e.id===r.id)).map(item=>({item}));try{await batch('Import device recipes',changes);toast(changes.length?'Device recipes imported':'These recipes are already in your household.');}catch(e){toast(e.message);}}

 $('#taskForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),rotation=$$('#createRotation input:checked').map(i=>i.value),repeat=f.get('repeat'),due=f.get('due'),name=f.get('name').trim();$('#taskCreateError').textContent='';if(repeat!=='none'&&!due){$('#taskCreateError').textContent='Add a due date for a recurring chore.';return;}const b=e.target.querySelector('button');b.disabled=true;try{await homeChange('tasks',{id:crypto.randomUUID(),name,due,scheduledDue:due,seriesAnchor:due,repeat,priority:f.get('priority'),assignedTo:f.get('assignedTo')||rotation[0]||'',rotation,done:false});e.target.reset();}catch(err){$('#taskCreateError').textContent=err.message;}finally{b.disabled=false;}};
 $('#groceryForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('button');b.disabled=true;try{await homeChange('groceries',{id:crypto.randomUUID(),name:f.get('name').trim(),quantity:f.get('quantity'),amount:Number(f.get('amount'))||0,unit:f.get('unit'),done:false});e.target.reset();}catch(err){toast(err.message||'Could not add item');}finally{b.disabled=false;}};
 $('#pantryForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('button');b.disabled=true;try{await homeChange('pantry',{id:crypto.randomUUID(),name:f.get('name').trim(),amount:Number(f.get('amount'))||0,unit:f.get('unit'),expires:f.get('expires'),done:false});e.target.reset();}catch(err){toast(err.message||'Could not add item');}finally{b.disabled=false;}};
 $('#taskFilter').onchange=renderTasks;$('#transferPurchased').onclick=()=>transfer(homeItems('groceries').filter(i=>i.done));
 document.body.insertAdjacentHTML('beforeend',`<dialog id="walmartDialog" aria-labelledby="walmartTitle"><div class="dialog-heading"><h2 id="walmartTitle">Shop at Walmart</h2><button type="button" class="icon" data-close aria-label="Close Walmart shopping">×</button></div><p class="muted">Copy your remaining groceries, or search for products below. Choose products and quantities in Walmart before adding them to your cart.</p><label for="walmartList">Your shopping list</label><textarea id="walmartList" rows="8" readonly></textarea><div class="dialog-actions"><button type="button" class="primary" id="copyWalmartList">Copy list</button><a class="button" href="https://www.walmart.com/" target="_blank" rel="noopener noreferrer">Open Walmart ↗</a></div><p id="walmartCopyStatus" role="status" aria-live="polite"></p><h3>Find individual items</h3><div id="walmartItems"></div></dialog>`);
 $('#shopWalmart').onclick=()=>{
  const items=homeItems('groceries').filter(i=>!i.done);if(!items.length)return toast('Your grocery list is clear!');
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const lines=items.map(i=>{const amount=Number(i.amount),measured=Number.isFinite(amount)&&amount>0;return clean(i.name)+(measured?' — '+amount+' '+clean(i.unit||'each'):'')+(clean(i.quantity)?' ('+clean(i.quantity)+')':'');});
  $('#walmartList').value=lines.join('\n');$('#walmartCopyStatus').textContent='';
  $('#walmartItems').innerHTML=items.map((i,n)=>`<a class="walmart-product" href="https://www.walmart.com/search?q=${encodeURIComponent(i.name)}" target="_blank" rel="noopener noreferrer"><span>${esc(lines[n])}</span><span aria-hidden="true">↗</span><span class="sr-only"> (search Walmart in a new tab)</span></a>`).join('');
  $('#walmartDialog').showModal();$('#copyWalmartList').focus();
 };
 $('#copyWalmartList').onclick=async()=>{
  const button=$('#copyWalmartList'),text=$('#walmartList').value;button.disabled=true;
  try{await navigator.clipboard.writeText(text);$('#walmartCopyStatus').textContent='Shopping list copied.';}
  catch{$('#walmartList').focus();$('#walmartList').select();$('#walmartCopyStatus').textContent='Select and copy the list above. Automatic copying is unavailable in this browser.';}
  finally{button.disabled=false;}
 };
 for(const prefix of ['recipe','picker'])for(const suffix of ['Search','Time','Favorites','Pantry','UseSoon'])$('#'+prefix+suffix).addEventListener(suffix==='Search'?'input':'change',()=>recipeCards(prefix,prefix==='picker'?'#pickerRecipes':'#recipeList',prefix==='picker'));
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
 $('#macroManualForm').onsubmit=event=>{
  event.preventDefault();$('#macroManualError').textContent='';
  try{
   const name=$('#macroManualName').value.trim();if(!name)throw Error('Name the food or meal.');
   const macros=normalizeMacros({...Object.fromEntries(macroNames.map(part=>[part,$('#macroManual'+part[0].toUpperCase()+part.slice(1)).value])),calories:$('#macroManualCalories').value});
   const entry={id:crypto.randomUUID(),date:macroDate(),name,servings:1,perServing:macros,macros,macroSource:$('#macroManualSource').value,createdAt:new Date().toISOString()};
   saveMacro('logs',[...macroLogs(),entry]);event.target.reset();toast('Added to food log.');
  }catch(error){$('#macroManualError').textContent=error.message;}
 };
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
   $('#macroDate').value=date;saveMacro('logs',[...macroLogs(),entry]);$('#recipeDialog').close();toast('Meal added to food log.');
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
  $('#macroDate').value=date;saveMacro('logs',[...logs.filter(row=>repeat||row.id!==entry.id),updated]);$('#macroEntryDialog').close();toast(repeat?'Food added to macro log':'Food log updated');
 }catch(error){$('#macroEntryError').textContent=error.message;}};
 $('#undoMacroDelete').onclick=()=>{try{if(!deletedMacro||deletedMacro.account!==state.homeAccount)return;const entry=deletedMacro.entry,logs=macroLogs();if(!logs.some(row=>row.id===entry.id))saveMacro('logs',[...logs,entry]);deletedMacro=null;renderMacros();toast('Food restored');}catch(error){toast(error.message);}};
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.mealView)chooseSection('meals',b.dataset.mealView);if(b.dataset.shoppingView)chooseSection('shopping',b.dataset.shoppingView);if(b.dataset.weekDay){weekDay=b.dataset.weekDay;renderWeek();$('#mealWeekDays [data-week-day="'+weekDay+'"]')?.focus({preventScroll:true});}if(b.dataset.recipeIntent)setRecipeIntent(b.dataset.recipeIntent);if(b.dataset.editMeal){const meal=homeItems('meals').find(item=>item.id===b.dataset.editMeal);if(meal)openMeal(meal,'plan');}
  if(b.dataset.editMacro)openMacroEditor(b.dataset.editMacro);
  if(b.dataset.repeatMacro)openMacroEditor(b.dataset.repeatMacro,true);
  if(b.dataset.deleteMacro){try{const logs=macroLogs(),entry=logs.find(row=>row.id===b.dataset.deleteMacro);if(!entry)return;saveMacro('logs',logs.filter(row=>row.id!==entry.id));deletedMacro={entry,account:state.homeAccount};renderMacros();toast('Removed from macro log');}catch(error){toast(error.message);}}
 });
 $('#planTodayMeal').onclick=()=>openPicker(macroDate());
 $('#todayMealList').addEventListener('click',event=>{
  if(event.target.closest('#jumpToFoodLog')){$('.macro-manual').open=true;$('#macroManualName').focus();}
 });
 $('#recipeServings').oninput=renderRecipe;
 $('#recipeDate').onchange=renderRecipe;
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
   const shopping=plannedShoppingChanges([...allMeals.filter(item=>item.id!==meal.id),meal],allRecipes(),homeItems('pantry'),homeItems('groceries'));
   const result=await saveFoodChange((original?'Updated ':'Planned ')+meal.name,[{item:meal},...shopping]);
   if(!result||!sameScope(scope))return;
   if(selectedRecipe===recipe&&selectedMeal===original)$('#recipeDialog').close();
   toast(`${original?'Meal updated.':'Meal planned.'} ${shopping.length?`Updated ${shopping.length} shopping ${shopping.length===1?'item':'items'}.`:'Ingredients are covered.'}${result.pending?' Waiting to sync.':''}`);
  }catch(error){if(sameScope(scope))toast(error.message);}finally{$('#planRecipe').disabled=false;}
 };
 $('#addIngredients').onclick=async()=>{try{await shopping([{recipeId:selectedRecipe.id,recipeSnapshot:selectedRecipe,servings:Number($('#recipeServings').value)||selectedRecipe.servings,due:$('#recipeDate').value}]);$('#recipeDialog').close();}catch(e){toast(e.message);}};
 $('#buildShopping').onclick=async()=>{try{await shopping(homeItems('meals').filter(m=>!m.done&&m.due>=dateKey(state.mealWeek)&&m.due<dateKey(addDays(state.mealWeek,7))));}catch(e){toast(e.message);}};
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
 $('#deleteRecipeBtn').onclick=async()=>{if(!confirm('Delete “'+selectedRecipe.name+'”? Planned meals keep their recipe.'))return;try{await homeChange('recipes',selectedRecipe,true);$('#recipeDialog').close();}catch{}};
 let postponed=null;$('#postponeForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('.primary');b.disabled=true;try{await homeChange('tasks',{...postponed,due:$('#postponeDate').value,scheduledDue:postponed.scheduledDue||postponed.due});$('#postponeDialog').close();}catch(err){$('#postponeError').textContent=err.message;}finally{b.disabled=false;}};
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-home-workout')){navigate('workouts');workouts.openNext();}if(b.dataset.go){navigate(b.dataset.go);if(b.dataset.openMealView)chooseSection('meals',b.dataset.openMealView);}if(b.dataset.pick){const id=b.dataset.pick,meal=selectedMeal;$('#pickerDialog').close();openRecipe(id,pickerDay,meal?{...meal,recipeSnapshot:null}:null);}if(b.dataset.startMeal){const meal=homeItems('meals').find(m=>m.id===b.dataset.startMeal);if(meal)startMeal(meal);}if(b.dataset.eatenMeal){const meal=homeItems('meals').find(m=>m.id===b.dataset.eatenMeal);if(meal)logMealEaten(meal);}if(b.dataset.moveMeal)await moveMealLater(b);if(b.dataset.cook)cook(homeItems('meals').find(m=>m.id===b.dataset.cook));if(b.dataset.changeMeal){const m=homeItems('meals').find(m=>m.id===b.dataset.changeMeal);openPicker(m.due,m);}if(b.dataset.postpone){postponed=homeItems('tasks').find(t=>t.id===b.dataset.postpone);$('#postponeDate').value=postponed.due||today();$('#postponeError').textContent='';$('#postponeDialog').showModal();}if(b.dataset.skip)await complete('tasks',homeItems('tasks').find(t=>t.id===b.dataset.skip),true,true);if(b.id==='importRecipes')await importRecipes();if(b.id==='findUseSoon'){$('#recipeUseSoon').checked=true;navigate('meals');chooseSection('meals','recipes');}});
 document.addEventListener('click',event=>{const menu=event.target.closest('.meal-menu');for(const other of $$('.meal-menu[open]'))if(other!==menu||event.target.closest('button'))other.open=false;});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const menu=event.target.closest('.meal-menu[open]');if(menu){event.preventDefault();menu.open=false;menu.querySelector('summary').focus();}});
 const workouts=installWorkouts(ctx);
 const tools=installMealTools({home:currentHome,recipes:allRecipes,targets:macroTargets,logs:macroLogs,favorites,scope:activityKey,save:saveFoodChange,toast});
 $('#draftTodayMeals').onclick=()=>tools.openDraft(macroDate());
 $('#draftWeekMeals').onclick=()=>tools.openDraft(weekDay);
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-count-leftovers],[data-plan-leftovers],[data-remove-leftovers]');
  if(!button)return;
  const {countLeftovers,planLeftovers,removeLeftovers}=button.dataset;
  const meal=homeItems('meals').find(item=>item.id===(countLeftovers||planLeftovers||removeLeftovers));
  if(meal)tools.openLeftovers(meal,countLeftovers?'count':planLeftovers?'plan':'remove');
 });
 function quickAddActions(){
  const account=activityKey();
  const recipes=allRecipes().map(recipe=>({type:'recipe',title:recipe.name,detail:recipe.minutes?recipe.minutes+' min':'',select:()=>{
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
  return [...recipes,...foods,...workouts.quickAddActions()];
 }
 return {navigate,render,renderMacros,refreshWorkouts:workouts.render,dashboard,renderWeek,prepareItem,itemFields,openPicker,openMeal,openRecipe,renderRecipe,shopping,transfer,complete,migrateLocal,migrateShared,quickAddActions};
}
