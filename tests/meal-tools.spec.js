import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';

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
 await page.locator('[data-app=shopping]').click();
 await expect(page.locator('.grocery-source').first()).toContainText(recipe.name);
 await page.locator('[data-app=meals]').click();
 await page.locator('#macroDate').fill(tomorrow);
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Remove from plan',exact:true}).click();
 await page.locator('[data-app=shopping]').click();
 await page.locator('#reviewGroceryChanges').click();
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

test('Meal prep spreads one cooked batch over several lunches and removes them together',async({page})=>{
 const batch={...meal(today),servings:6,mealSlot:'dinner'};
 await setup(page,{meals:[batch],groceries:[],pantry:[]});
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Meal prep',exact:true}).click();
 await expect(page.locator('#prepHelp')).toContainText('Cooking 6 servings');
 await expect(page.locator('#savePrep')).toBeDisabled();
 // The cooking day's dinner is the batch itself.
 await page.locator('#prepMealSlot').selectOption('dinner');
 await expect(page.locator(`#prepDays input[value="${today}"]`)).toBeDisabled();
 await page.locator('#prepMealSlot').selectOption('lunch');
 const days=['2026-09-16','2026-09-17','2026-09-18','2026-09-19','2026-09-20','2026-09-21'];
 for(const day of days)await page.locator(`#prepDays input[value="${day}"]`).check();
 await expect(page.locator('#prepSummary')).toContainText('6 portions · 6 servings of 6 servings available');
 await page.locator('#prepServings').fill('1.5');
 await expect(page.locator('#prepSummary')).toHaveClass(/error/);
 await expect(page.locator('#savePrep')).toBeDisabled();
 await page.locator('#prepServings').fill('1');
 await page.locator(`#prepDays input[value="${days[5]}"]`).uncheck();
 await expect(page.locator('#savePrep')).toHaveText('Plan 5 portions');
 await page.locator('#savePrep').click();
 await expect(page.locator('#prepDialog')).toBeHidden();
 await expect(page.locator('#todayMealList')).toContainText('5 servings prepped for 5 meals');
 const home=await saved(page),portions=home.meals.filter(row=>row.leftoverSourceId===batch.id);
 expect(portions.map(row=>row.due).sort()).toEqual(days.slice(0,5));
 for(const portion of portions)expect(portion).toMatchObject({mealSlot:'lunch',servings:1,done:true,recipeSnapshot:recipe});
 await page.locator('#macroDate').fill(tomorrow);
 await expect(page.locator('#todayMealList')).toContainText('Lunch · From meal prep today');
 await expect(page.locator('#todayMealList').getByRole('button',{name:'Log eaten',exact:true})).toBeVisible();
 await page.locator('#macroDate').fill(today);
 page.once('dialog',dialog=>{expect(dialog.message()).toContain('5 prepped meals');dialog.accept();});
 await page.locator('#todayMealList .meal-menu summary').click();
 await page.getByRole('button',{name:'Remove from plan',exact:true}).click();
 await expect.poll(async()=>(await saved(page)).meals.length).toBe(0);
});
