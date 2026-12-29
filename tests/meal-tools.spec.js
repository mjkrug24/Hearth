import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {macroCalories,normalizeMacros} from '../nutrition.js';
import {openList} from './navigation.js';

const today='2026-09-15',tomorrow='2026-09-16';
const recipe=recipes[0];
const meal=(date,done=false)=>({id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:4,due:date,done});
const saved=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
async function setup(page,home){
 await page.clock.install({time:new Date(today+'T14:00:00Z')});
 await page.addInitScript(data=>{
  localStorage.setItem('hearth-guest','1');
  if(!localStorage.getItem('meal-tools-seeded')){
   localStorage.setItem('meal-tools-seeded','1');
   localStorage.setItem('hearth-home',JSON.stringify(data));
  }
 },home);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').click();
}

test('Review a three-day draft, then safely remove grocery surplus when a meal is canceled',async({page})=>{
 const existing=meal(today,true),first=recipe.portions[0];
 const manual={id:crypto.randomUUID(),kind:'groceries',name:first.name,unit:first.unit,amount:0.25,done:false};
 await setup(page,{meals:[existing],groceries:[manual]});
 await page.locator('#draftTodayMeals').click();
 await expect(page.locator('#mealDraftRows')).toContainText('Already planned');
 await page.locator('[data-draft-day="'+tomorrow+'"]').selectOption('recipe:'+recipe.id);
 await page.locator('[data-draft-day="2026-09-17"]').selectOption('skip');
 await page.locator('#saveMealDraft').click();
 await expect(page.locator('#mealDraftDialog')).toBeHidden();
 const planned=await saved(page);
 expect(planned.meals.map(row=>row.due).sort()).toEqual([today,tomorrow]);
 expect(planned.groceries.find(row=>row.id===manual.id).planAmount).toBeGreaterThan(0);
 await openList(page,'shopping');
 await expect(page.locator('#activeGroceries .item-copy small').first()).toContainText(recipe.name);
 await page.locator('[data-app=meals]').click();
 await page.locator('#macroDate').fill(tomorrow);
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Remove from plan',exact:true}).click();
 await openList(page,'shopping');
 await expect(page.locator('#reviewGroceryChanges')).toHaveText(/^\d+ no longer needed$/);await page.locator('#reviewGroceryChanges').click();
 await expect(page.locator('#previewDescription')).toContainText('come off your list');
 await page.locator('#confirmPreview').click();
 await expect(page.locator('#previewDialog')).toBeHidden();
 await expect.poll(async()=>{const {groceries}=await saved(page);return groceries.map(row=>[row.id,row.amount]);}).toEqual([[manual.id,0.25]]);
});

test('Count, reserve, and return shared leftovers while keeping the saved food snapshot',async({page})=>{
 const original=meal(today,true);
 await setup(page,{meals:[original],groceries:[],pantry:[]});
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Count leftovers',exact:true}).click();
 await page.locator('#leftoverAmount').fill('3');
 await page.locator('#saveLeftovers').click();
 await expect(page.locator('#leftoversPanel')).toContainText('3 servings left');
 await page.locator('#leftoversPanel').getByRole('button',{name:'Plan leftovers',exact:true}).click();
 await expect(page.locator('#leftoverDate')).toHaveValue(tomorrow);
 await page.locator('#leftoverAmount').fill('2');
 await page.locator('#saveLeftovers').click();
 await expect(page.locator('#leftoversPanel')).toContainText('1 serving left');
 const home=await saved(page),leftover=home.meals.find(row=>row.leftoverSourceId===original.id);
 expect(leftover).toMatchObject({due:tomorrow,done:true,servings:2,recipeSnapshot:recipe});
 expect(home.groceries).toEqual([]);
 await page.locator('#macroDate').fill(tomorrow);
 await page.locator('#todayMealList').getByRole('button',{name:'Log eaten',exact:true}).click();
 await expect(page.locator('#macroEntryDialog')).toBeVisible();
 await expect(page.locator('#macroEntrySummary')).toContainText('per serving');
 await page.keyboard.press('Escape');
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Remove from plan',exact:true}).click();
 await page.locator('#restoreLeftovers').check();
 await page.locator('#saveLeftovers').click();
 await expect(page.locator('#leftoversPanel')).toContainText('3 servings left');
 await expect.poll(async()=>{const data=await saved(page);return data.meals.map(row=>row.id);}).toEqual([original.id]);
});

test('Draft reserves leftovers for open slots and saves uncooked meals with their grocery shortfalls',async({page})=>{
 const breakfast={...meal(today,true),mealSlot:'breakfast',leftoverServings:4};
 const omelet=recipes[2];
 await setup(page,{meals:[breakfast],groceries:[],pantry:[]});
 await page.setViewportSize({width:390,height:844});
 await page.locator('#draftTodayMeals').click();
 const dialog=page.locator('#mealDraftDialog');
 await dialog.getByRole('checkbox',{name:'Breakfast'}).check();
 await dialog.getByRole('checkbox',{name:'Lunch'}).check();
 const slot=(date,name)=>dialog.locator(`[data-draft-key="${date}:${name}"]`);
 await expect(dialog.locator('.meal-draft-day').first()).toContainText('Already planned: '+breakfast.name);
 // On a phone the footer keeps just Cancel and Confirm plan side by side; Refresh suggestions sits above the days.
 await expect(dialog.locator('.dialog-actions button')).toHaveText(['Cancel','Confirm plan']);
 const [cancel,confirm]=await Promise.all([dialog.getByRole('button',{name:'Cancel'}).boundingBox(),dialog.getByRole('button',{name:'Confirm plan'}).boundingBox()]);
 expect(Math.abs(cancel.y-confirm.y)).toBeLessThan(2);
 await expect(dialog.getByRole('button',{name:'Refresh suggestions'})).toBeVisible();
 await expect(slot(today,'lunch')).toHaveValue('leftovers:'+breakfast.id);
 await expect(slot(today,'dinner')).toHaveValue('leftovers:'+breakfast.id);
 await slot(tomorrow,'lunch').selectOption('recipe:'+omelet.id);
 for(const key of [`${tomorrow}:breakfast`,`${tomorrow}:dinner`,'2026-09-17:breakfast','2026-09-17:lunch','2026-09-17:dinner']){
  await dialog.locator(`[data-draft-key="${key}"]`).selectOption('skip');
 }
 expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
 await page.locator('#saveMealDraft').click();
 await expect(dialog).toBeHidden();
 const home=await saved(page),leftovers=home.meals.filter(row=>row.leftoverSourceId===breakfast.id);
 expect(home.meals.find(row=>row.id===breakfast.id).leftoverServings).toBe(0);
 expect(leftovers.map(row=>[row.mealSlot,row.due,row.done,row.servings])).toEqual([['lunch',today,true,2],['dinner',today,true,2]]);
 expect(home.meals.find(row=>row.due===tomorrow)).toMatchObject({recipeId:omelet.id,mealSlot:'lunch',done:false});
 expect(home.groceries.map(row=>row.name).sort()).toEqual(omelet.portions.map(row=>row.name).sort());
});

test('Meal prep is planned with the batch: pick days, adjust them later, and remove them together',async({page})=>{
 const batch={...meal(today),servings:1,mealSlot:'dinner'};
 await setup(page,{meals:[batch],groceries:[],pantry:[]});
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Meal prep',exact:true}).click();
 await expect(page.locator('#recipeDialog')).toBeVisible();
 await expect(page.locator('#recipePrep')).toHaveAttribute('open','');
 // Today's dinner is the batch itself, so that day is unavailable for dinner portions.
 await page.locator('#recipePrepSlot').selectOption('dinner');
 await expect(page.locator(`[data-prep-day="${today}"]`)).toBeDisabled();
 await page.locator('#recipePrepSlot').selectOption('lunch');
 const days=['2026-09-16','2026-09-17','2026-09-18','2026-09-19','2026-09-20'];
 for(const day of days)await page.locator(`[data-prep-day="${day}"]`).click();
 await expect(page.locator(`[data-prep-day="${days[0]}"]`)).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#recipePrepSummary')).toHaveText('Cooking 6 servings · 5 lunches prepped');
 // Sunday's lunch is 5 days after cooking, past the 3–4 days cooked food keeps in the fridge.
 await expect(page.locator('#recipePrepFreeze')).toHaveText('Cooked food keeps 3–4 days in the fridge. Freeze the portion for Sunday on cooking day and thaw it in the fridge the night before.');
 await page.locator('[data-prep-day="2026-09-20"]').click();
 await expect(page.locator('#recipePrepFreeze')).toBeHidden();
 await page.locator('[data-prep-day="2026-09-20"]').click();
 await expect(page.locator('#recipeServingsLabel')).toHaveText('Servings on the cooking day');
 await page.locator('#planRecipe').click();
 await expect(page.locator('#recipeDialog')).toBeHidden();
 await expect(page.locator('#todayMealList')).toContainText('5 servings prepped for 5 meals');
 let home=await saved(page);
 expect(home.meals.find(row=>row.id===batch.id).servings).toBe(6);
 expect(home.meals.filter(row=>row.leftoverSourceId===batch.id).map(row=>[row.due,row.mealSlot,row.servings,row.done]).sort())
  .toEqual(days.map(day=>[day,'lunch',1,true]));
 // Edit plan reopens the same days; dropping one removes just that portion.
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Edit plan',exact:true}).click();
 await expect(page.locator('#recipeServings')).toHaveValue('1');
 await page.locator(`[data-prep-day="${days[0]}"]`).click();
 await expect(page.locator('#recipePrepSummary')).toHaveText('Cooking 5 servings · 4 lunches prepped');
 await page.locator('#planRecipe').click();
 await expect(page.locator('#recipeDialog')).toBeHidden();
 home=await saved(page);
 expect(home.meals.find(row=>row.id===batch.id).servings).toBe(5);
 expect(home.meals.filter(row=>row.leftoverSourceId===batch.id).map(row=>row.due).sort()).toEqual(days.slice(1));
 await page.locator('#macroDate').fill('2026-09-17');
 await expect(page.locator('#todayMealList')).toContainText('Lunch · From meal prep today');
 await page.locator('#macroDate').fill(today);
 page.once('dialog',dialog=>{expect(dialog.message()).toContain('4 prepped meals');dialog.accept();});
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Remove from plan',exact:true}).click();
 await expect.poll(async()=>(await saved(page)).meals.length).toBe(0);
});

test('Clear day in the week view removes that day and the prepped meals it feeds',async({page})=>{
 const batch={...meal(today),servings:3,mealSlot:'dinner'};
 const portion={id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:1,due:tomorrow,done:true,leftoverSourceId:batch.id,mealSlot:'lunch'};
 const breakfast={...meal(today),mealSlot:'breakfast'},later={...meal(tomorrow),mealSlot:'dinner'};
 await setup(page,{meals:[batch,portion,breakfast,later],groceries:[],pantry:[]});
 await page.click('#mealTab-week');
 const day=page.locator('#mealWeekGrid .meal-day.is-today');
 await expect(day.locator('.planned-meal')).toHaveCount(2);
 const calories=Math.round(macroCalories(normalizeMacros(recipe.macros)));
 await expect(day.locator('.meal-day-total')).toHaveText(`${(calories*2).toLocaleString()} kcal · ${Math.round(recipe.macros.protein*2)} g protein`);
 // Both days plan two servings, so the week averages the same.
 await expect(page.locator('#mealWeekSummary')).toHaveText(`Planned meals average ${(calories*2).toLocaleString()} kcal · ${Math.round(recipe.macros.protein*2)} g protein a day over 2 days.`);
 page.once('dialog',dialog=>{expect(dialog.message()).toBe('Clear 2 meals planned for Tuesday, Sep 15? This also removes 1 prepped or leftover meal on other days.');dialog.accept();});
 await day.getByRole('button',{name:'Clear meals on Tuesday, Sep 15'}).click();
 await expect.poll(async()=>(await saved(page)).meals.map(row=>row.id)).toEqual([later.id]);
 await expect(day.locator('.planned-meal')).toHaveCount(0);
 await expect(day.locator('[data-clear-day]')).toHaveCount(0);
 await expect(page.locator('#mealWeekGrid')).toContainText(recipe.name);
 await expect(page.locator('#mealWeekSummary')).toHaveText(`Planned meals average ${calories.toLocaleString()} kcal · ${Math.round(recipe.macros.protein)} g protein a day over 1 day.`);
 await page.click('#foodActivityHeading');await page.click('#foodActivityUndo');
 await expect.poll(async()=>(await saved(page)).meals.map(row=>row.id).sort()).toEqual([batch.id,portion.id,breakfast.id,later.id].sort());
 await expect(day.locator('.planned-meal')).toHaveCount(2);
});

test('Repeat last week copies the previous week forward with its meal prep',async({page})=>{
 const batch={...meal('2026-09-08'),servings:3,mealSlot:'dinner',done:true};
 const portion={id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:1,due:'2026-09-09',done:true,leftoverSourceId:batch.id,mealSlot:'lunch'};
 const pasta={...meal('2026-09-10'),mealSlot:'dinner'},planned={...meal('2026-09-17'),mealSlot:'dinner'},monday={...meal('2026-09-07'),mealSlot:'breakfast'};
 await setup(page,{meals:[monday,batch,portion,pasta,planned],groceries:[],pantry:[]});
 await page.click('#mealTab-week');
 await expect(page.locator('#mealWeekTitle')).toHaveText(/^Sep 14\s–\s20$/);
 page.once('dialog',dialog=>{expect(dialog.message()).toBe('Copy 2 meals from last week into this week? 1 meal goes into slots you already planned, so it is skipped. Days before today are left out.');dialog.accept();});
 await page.locator('#repeatMealWeek').click();
 await expect.poll(async()=>(await saved(page)).meals.length).toBe(7);
 const home=await saved(page),copy=home.meals.find(row=>row.due===today);
 expect([copy.mealSlot,copy.servings,copy.done]).toEqual(['dinner',3,false]);
 expect(home.meals.find(row=>row.due===tomorrow)).toMatchObject({mealSlot:'lunch',done:true,leftoverSourceId:copy.id});
 expect(home.meals.some(row=>row.due==='2026-09-14')).toBe(false);
 expect(home.groceries.length).toBeGreaterThan(0);
 await expect(page.locator('#mealWeekGrid .meal-day.is-today')).toContainText(recipe.name);
 await page.locator('#mealWeekNext').click();
 await expect(page.locator('#repeatMealWeek')).toBeVisible();
 await page.locator('#mealWeekNext').click();
 await expect(page.locator('#repeatMealWeek')).toBeHidden();
});

test('Dragging a meal to another day in the week view moves it, but not a portion before its batch',async({page})=>{
 const thursday='2026-09-17';
 const dinner={...meal(today),mealSlot:'dinner'};
 const batch={...meal(tomorrow),servings:3,mealSlot:'dinner'};
 const portion={id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:1,due:thursday,done:true,leftoverSourceId:batch.id,mealSlot:'lunch'};
 await page.setViewportSize({width:1440,height:1000});
 await setup(page,{meals:[dinner,batch,portion],groceries:[],pantry:[]});
 await page.click('#mealTab-week');
 const day=date=>page.locator(`#mealWeekGrid [data-day="${date}"]`);
 await page.locator(`[data-drag-meal="${dinner.id}"]`).dragTo(day(thursday));
 await expect.poll(async()=>(await saved(page)).meals.find(row=>row.id===dinner.id).due).toBe(thursday);
 await expect(page.locator('#toast')).toHaveText('Meal moved to Sep 17');
 await expect(day(thursday).locator('.planned-meal')).toHaveCount(2);
 await page.locator(`[data-drag-meal="${portion.id}"]`).dragTo(day(today));
 await expect(page.locator('#toast')).toHaveText('This portion comes from the batch on Wed, Sep 16. Plan it on or after that day.');
 expect((await saved(page)).meals.find(row=>row.id===portion.id).due).toBe(thursday);
});

test('Cooking a meal prep batch shows how to portion it, with late portions for the freezer',async({page})=>{
 const batch={...meal(today),servings:6,mealSlot:'dinner'};
 const days=['2026-09-16','2026-09-17','2026-09-18','2026-09-19','2026-09-20'];
 const portions=days.map(due=>({...meal(due),servings:1,mealSlot:'lunch',leftoverSourceId:batch.id}));
 await setup(page,{meals:[batch,...portions],groceries:[],pantry:[]});
 await page.locator('#todayMealList').getByRole('button',{name:'Start cooking'}).first().click();
 const section=page.getByRole('region',{name:'Portioning'});
 await expect(section).toBeVisible();
 await expect(section.locator('p')).toHaveText('Keep 1 serving for Tuesday dinner, then pack 5 containers. Freeze the last one.');
 await expect(section.locator('li')).toHaveCount(5);
 await expect(section.locator('li').first()).toContainText('Wed, Sep 16 lunch · 1 serving');
 await expect(section.locator('li').first().locator('.cooking-portion-store')).toHaveText('Fridge');
 await expect(section.locator('li').last()).toContainText('Sun, Sep 20');
 await expect(section.locator('li').last().locator('.cooking-portion-store')).toHaveText('Freezer');
 await page.getByRole('button',{name:'Close cooking mode'}).click();
});

test('Cooking an ordinary meal shows no portioning',async({page})=>{
 await setup(page,{meals:[meal(today)],groceries:[],pantry:[]});
 await page.locator('#todayMealList').getByRole('button',{name:'Start cooking'}).click();
 await expect(page.locator('#cookingDialog')).toBeVisible();
 await expect(page.locator('#cookingPortions')).toBeHidden();
});

test('On a phone, the week strip marks how many meals each day has',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 // 2026-09-14 is the Monday of this week.
 await setup(page,{meals:[meal(today),{...meal(today),id:crypto.randomUUID()},meal('2026-09-14'),...['a','b','c','d'].map(id=>({...meal('2026-09-17'),id}))]});
 await page.locator('[data-meal-view=week]').click();
 const day=key=>page.locator(`#mealWeekDays [data-week-day="${key}"]`);
 await expect(day(today).locator('.week-day-dots b')).toHaveCount(2);
 await expect(day(today)).toHaveAccessibleName('Tuesday, Sep 15, 2 meals');
 await expect(day('2026-09-14')).toHaveAccessibleName('Monday, Sep 14, 1 meal');
 await expect(day('2026-09-16').locator('.week-day-dots b')).toHaveCount(0);
 await expect(day('2026-09-16')).toHaveAccessibleName('Wednesday, Sep 16, nothing planned');
 // Four meals still show at most three dots.
 await expect(day('2026-09-17').locator('.week-day-dots b')).toHaveCount(3);
 await expect(page.locator(`#mealWeekGrid .meal-day[data-day="${today}"] > strong`)).toContainText('Tue, Sep 15');
});

test('Review shopping needs says when everything is covered and still lets you add extra',async({page})=>{
 await setup(page,{meals:[meal(tomorrow)],groceries:[],pantry:[]});
 await page.click('#mealTab-week');
 await page.click('#buildShopping');
 const dialog=page.locator('#previewDialog');
 await expect(dialog).toBeVisible();
 await expect(page.locator('#previewDescription')).toContainText('Everything these meals need is already on your shopping list or at home');
 await expect(page.locator('#confirmPreview')).toHaveText('Done');
 const group=page.locator('#previewRows .preview-group');
 await expect(group.locator('summary')).toHaveText(`Already on your list or at home (${recipe.portions.length})`);
 const first=recipe.portions[0],before=(await saved(page)).groceries.find(item=>item.name===first.name).amount;
 await group.locator('summary').click();
 await page.getByLabel(first.name+' quantity',{exact:true}).fill('1');
 await page.click('#confirmPreview');
 await expect(dialog).toBeHidden();
 await expect.poll(async()=>(await saved(page)).groceries.find(item=>item.name===first.name).amount).toBe(before+1);
});

test('Meals → Today hides Upcoming cooking until something is planned in the next two days',async({page})=>{
 await setup(page,{meals:[meal(today)],groceries:[],pantry:[]});
 await expect(page.locator('#todayMealList')).toContainText(recipe.name);
 await expect(page.locator('#upcomingCooking')).toBeHidden();
 await page.click('#macroDayPrev');
 // Seen from yesterday, today's meal is upcoming.
 await expect(page.locator('#upcomingCooking')).toBeVisible();
 await expect(page.locator('#upcomingCookingList')).toContainText(recipe.name);
});
