import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openList,openApp} from './navigation.js';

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
test('Cooking checklists, timer, pantry review and phone layout work in both themes',async({page})=>{await page.setViewportSize({width:390,height:844});await setup(page);await page.locator('[data-app=meals]').click();await page.locator('#todayMealList [data-start-meal]').click();await expect(page.locator('#cookingDialog')).toBeVisible();await page.locator('#cookingSteps input').first().check();await expect(page.locator('#cookingProgress')).toContainText('1 of');await page.fill('#timerMinutes','1');await page.click('#startTimer');await page.clock.fastForward(61000);await expect(page.locator('#timerStatus')).toHaveText('Timer finished.');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);await page.locator('#cookingDialog').evaluate(e=>e.scrollTop=0);await page.screenshot({path:'test-results/cooking-mobile-light.png'});await page.evaluate(()=>document.documentElement.dataset.theme='dark');await page.screenshot({path:'test-results/cooking-mobile-dark.png'});await page.click('#finishCooking');await expect(page.locator('#previewDialog')).toBeVisible();await expect(page.locator('#previewWarnings')).toContainText('not available');await page.click('#confirmPreview');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).meals[0].done)).toBe(true);});
