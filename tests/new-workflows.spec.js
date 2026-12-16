import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openList} from './navigation.js';

test('Quick Add finds saved food, recipes, and workouts and opens their usual editors',async({page})=>{
 const mealName=recipes[2].name;
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{
  const perServing={protein:18,carbs:24,fat:8,calories:240};
  localStorage.setItem('hearth-macro-logs-device',JSON.stringify([{
   id:'parfait-log',name:'Morning parfait',date:'2026-09-15',servings:1.5,perServing,
   macros:{protein:27,carbs:36,fat:12,calories:360}
  }]));
  localStorage.setItem('hearth-workouts-device',JSON.stringify({
   profile:{equipment:['dumbbells'],days:3,minutes:35},sessions:[],templates:[{
    id:'garage-strength',name:'Garage strength',entries:[{exerciseId:'dumbbell-floor-press',sets:[{reps:12,load:25}]}]
   }]
  }));
 });
 await setup(page);
 const trigger=page.getByRole('button',{name:'Quick Add',exact:true});
 const quick=page.getByRole('dialog',{name:'Quick Add'});
 const field=quick.locator('#quickText');
 const savedResult=(name)=>quick.locator('[data-quick-result]').filter({hasText:name});

 await trigger.click();
 await expect(field).toBeFocused();
 await field.fill(mealName);
 await savedResult(mealName).press('Enter');
 await expect(page.locator('#recipeTitle')).toHaveText(mealName);
 await expect(quick).toBeHidden();
 await page.keyboard.press('Escape');
 await expect(trigger).toBeFocused();

 await trigger.click();
 await field.fill('morning parfait');
 await savedResult('Morning parfait').click();
 await expect(page.locator('#macroEntryTitle')).toHaveText('Log this food again');
 await expect(page.locator('#macroEntryName')).toHaveValue('Morning parfait');
 await expect(page.locator('#macroEntryDate')).toHaveValue('2026-09-16');
 await expect(page.locator('#macroEntryServings')).toHaveValue('1.5');
 await expect(page.locator('#macroEntryprotein')).toHaveValue('18');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')).length)).toBe(1);
 await page.keyboard.press('Escape');
 await expect(trigger).toBeFocused();

 await trigger.click();
 await quick.locator('#quickType').selectOption('workout');
 await field.fill('garage');
 expect(await quick.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth)).toBe(true);
 await savedResult('Garage strength').click();
 await expect(page.locator('#workoutDialogTitle')).toHaveText('Garage strength');
 await expect(page.locator('.workout-reps')).toHaveValue('12');
 await expect(page.locator('.workout-load')).toHaveValue('25');
 await expect(page.locator('.workout-effort')).toHaveValue('');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-workouts-device')).sessions.length)).toBe(0);
 await page.keyboard.press('Escape');
 await expect(trigger).toBeFocused();
});
async function setup(page){await page.clock.install({time:new Date('2026-09-16T14:00:00Z')});await page.addInitScript(recipe=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({meals:[{id:'meal',kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:2,due:'2026-09-16'}],pantry:[]}));},recipes[2]);await page.route('**/api/google/status',r=>r.fulfill({json:{connected:false,configured:false}}));await page.goto('/');}
test('Quick Add reviews editable groceries, tasks and calendar details',async({page})=>{await page.setViewportSize({width:390,height:844});await setup(page);await page.click('#quickAddBtn');await page.fill('#quickText','Milk, 2 cartons');await page.click('#quickReview');await expect(page.locator('#quickAmount')).toHaveValue('2');expect(await page.locator('#quickDialog').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);await page.fill('#quickAmount','3');await page.click('#quickSave');await openList(page,'shopping');await expect(page.locator('#groceryList')).toContainText('Milk');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).groceries.find(item=>item.name==='Milk').amount)).toBe(3);await page.click('#quickAddBtn');await page.selectOption('#quickType','tasks');await page.fill('#quickText','Recycling tomorrow');await page.click('#quickReview');await expect(page.locator('#quickDue')).toHaveValue('2026-09-17');await page.click('#quickSave');await page.click('#quickAddBtn');await page.selectOption('#quickType','event');await page.fill('#quickText','Dinner Friday at 7 pm');await page.click('#quickReview');await expect(page.locator('#quickTime')).toHaveValue('19:00');await page.click('#quickSave');await expect(page.locator('#eventTitle')).toHaveValue('Dinner');await expect(page.locator('#eventDate')).toHaveValue('2026-09-18');await expect(page.locator('#eventTime')).toHaveValue('19:00');});
test('Cooking checklists, timer, pantry review and phone layout work in both themes',async({page})=>{await page.setViewportSize({width:390,height:844});await setup(page);await page.locator('[data-app=meals]').click();await page.locator('#todayMealList [data-start-meal]').click();await expect(page.locator('#cookingDialog')).toBeVisible();await page.locator('#cookingSteps input').first().check();await expect(page.locator('#cookingProgress')).toContainText('1 of');await page.fill('#timerMinutes','1');await page.click('#startTimer');await page.clock.fastForward(61000);await expect(page.locator('#timerStatus')).toHaveText('Timer finished.');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);await page.locator('#cookingDialog').evaluate(e=>e.scrollTop=0);await page.screenshot({path:'test-results/cooking-mobile-light.png'});await page.evaluate(()=>document.documentElement.dataset.theme='dark');await page.screenshot({path:'test-results/cooking-mobile-dark.png'});await page.click('#finishCooking');await expect(page.locator('#macroEntryDialog')).toBeVisible();await expect(page.locator('#previewDialog')).toBeHidden();await expect(page.locator('#toast')).toContainText('Nothing in the pantry to deduct');await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).meals[0].done)).toBe(true);});

test('Quick Add saves groceries and tasks on Enter and stays open for the next one',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page);
 await page.click('#quickAddBtn');
 const quick=page.getByRole('dialog',{name:'Quick Add'}),field=quick.getByLabel('What do you need?'),added=quick.locator('#quickAdded');
 await field.fill('Eggs, 12');await field.press('Enter');
 await expect(added).toHaveText('Added Eggs (12 each) to Shopping.');
 await expect(field).toHaveValue('');await expect(field).toBeFocused();
 await expect(quick.locator('#quickFields')).toBeHidden();
 await field.fill('Coffee');await quick.getByRole('button',{name:'Add',exact:true}).click();
 await expect(added).toHaveText('Added Coffee (1 each) to Shopping.');
 await quick.locator('#quickType').selectOption('tasks');
 await expect(added).toHaveText('');
 const task=quick.getByLabel('What needs doing?');
 await task.fill('Call the dentist tomorrow');await task.press('Enter');
 await expect(added).toHaveText('Added “Call the dentist” to Tasks, due tomorrow.');
 const home=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 expect(home.groceries.filter(item=>['Eggs','Coffee'].includes(item.name)).map(item=>[item.name,item.amount,item.unit])).toEqual([['Eggs',12,'each'],['Coffee',1,'each']]);
 expect(home.tasks.find(item=>item.name==='Call the dentist')?.due).toBe('2026-09-17');
 // Calendar still reviews its date and time before opening the event.
 await quick.locator('#quickType').selectOption('event');
 await expect(quick.getByRole('button',{name:'Add',exact:true})).toBeHidden();
 const event=quick.getByLabel('What’s happening?');
 await event.fill('Dinner Friday at 7 pm');await event.press('Enter');
 await expect(quick.locator('#quickFields')).toBeVisible();await expect(quick.locator('#quickTime')).toHaveValue('19:00');
 // Reviewing a grocery leaves one main action, Save.
 await quick.locator('#quickType').selectOption('groceries');await field.fill('Milk, 2 cartons');await quick.getByRole('button',{name:'Review details'}).click();
 await expect(quick.getByRole('button',{name:'Add',exact:true})).toBeHidden();await expect(quick.locator('#quickSave')).toBeVisible();
});

test('Quick Add understands amounts written naturally and event times without "at"',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page);
 await page.click('#quickAddBtn');
 await page.fill('#quickText','2 cartons of oat milk');await page.press('#quickText','Enter');
 await expect(page.locator('#quickAdded')).toContainText('oat milk');
 await page.fill('#quickText','chicken thighs 2 lb');await page.press('#quickText','Enter');
 await expect(page.locator('#quickAdded')).toContainText('chicken thighs');
 const groceries=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).groceries);
 expect(groceries.map(item=>[item.name.toLowerCase(),item.amount,item.unit])).toEqual(expect.arrayContaining([['oat milk',2,'cartons'],['chicken thighs',2,'lb']]));
 await page.selectOption('#quickType','event');
 await page.fill('#quickText','Dentist Friday 3pm');await page.click('#quickReview');
 await expect(page.locator('#quickName')).toHaveValue('Dentist');
 await expect(page.locator('#quickDue')).toHaveValue('2026-09-18');
 await expect(page.locator('#quickTime')).toHaveValue('15:00');
});

test('Quick Add offers to switch a Shopping entry that reads like an event or task',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page);
 await page.click('#quickAddBtn');
 const offer=page.locator('#quickSwitch');
 await page.fill('#quickText','2 cartons of milk');
 await expect(offer).toBeHidden();
 await page.fill('#quickText','Dentist Friday 3pm');
 await expect(offer).toHaveText('Add to Calendar instead');
 await offer.click();
 await expect(page.locator('#quickType')).toHaveValue('event');
 await expect(page.locator('#quickText')).toHaveValue('Dentist Friday 3pm');
 await expect(page.locator('#quickText')).toBeFocused();
 await expect(offer).toBeHidden();
 await page.click('#quickReview');
 await expect(page.locator('#quickTime')).toHaveValue('15:00');
 await page.keyboard.press('Escape');
 await page.click('#quickAddBtn');
 await page.fill('#quickText','Pay rent');
 await expect(offer).toHaveText('Add as a task instead');
 await offer.click();
 await page.press('#quickText','Enter');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).tasks?.map(task=>task.name))).toContain('Pay rent');
});

test('A cooking step that mentions a time starts that timer, which stays in view while it runs',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-09-16T14:00:00Z')});
 const recipe=recipes.find(item=>item.steps.some(step=>/roast 15 minutes/i.test(step)));
 await page.addInitScript(recipe=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({meals:[{id:'meal',kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:2,due:'2026-09-16',done:false}]}));},recipe);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.locator('#todayMealList [data-start-meal]').click();
 const step=page.locator('#cookingSteps .cooking-step').first();
 await expect(step.getByRole('checkbox')).toHaveAccessibleName(/^Step 1 .*roast 15 minutes\.$/);
 await step.getByRole('button',{name:'Start a 15 min timer for step 1'}).click();
 await expect(page.locator('#timerMinutes')).toHaveValue('15');
 await expect(page.locator('#timerDisplay')).toHaveText('15:00');
 await expect(page.locator('#cookingSteps .step-timer')).toHaveCount(1);
 await page.locator('#cookingSteps .cooking-step').last().scrollIntoViewIfNeeded();
 await expect(page.locator('#timerDisplay')).toBeInViewport();
 await page.locator('#stopTimer').click();
 await page.locator('#cookingSteps .cooking-step').last().scrollIntoViewIfNeeded();
 await expect(page.locator('#timerDisplay')).not.toBeInViewport();
});

test('Cooking mode explains scaling only when the servings differ from the recipe',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-09-16T14:00:00Z')});
 const recipe=recipes[2];
 await page.addInitScript(recipe=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({meals:[
  {id:'same',kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:recipe.servings,due:'2026-09-16',mealSlot:'breakfast',done:false},
  {id:'more',kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:recipe.servings*2,due:'2026-09-16',mealSlot:'dinner',done:false}]}));},recipe);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.locator('#todayMealList [data-start-meal]').first().click();
 await expect(page.locator('#cookingScale')).toHaveText(`${recipe.servings} servings.`);
 await page.keyboard.press('Escape');
 await page.locator('#todayMealList [data-start-meal]').last().click();
 await expect(page.locator('#cookingScale')).toHaveText(`${recipe.servings*2} servings. Ingredient amounts are scaled; the method describes the original ${recipe.servings} servings.`);
});
