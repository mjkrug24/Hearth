import {test,expect} from '@playwright/test';
import {openList,showList} from './navigation.js';

test('Log a pantry portion with calories and optionally deduct household stock',async({page})=>{
 const item={id:'yogurt',kind:'pantry',name:'Greek yogurt',amount:400,unit:'g',
  nutrition:{amount:100,unit:'g',macros:{protein:10,carbs:5,fat:3,calories:87},source:'label'}};
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(item=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({pantry:[item]}));
 },item);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await openList(page,'shopping');
 await showList(page,'pantry');
 const log=page.locator('#pantryList .item-open'),openLog=async()=>{await log.click();await page.locator('#itemActions [data-log-pantry]').click();},dialog=page.locator('#pantryLogDialog');
 const amount=dialog.locator('#pantryLogAmount'),deduct=dialog.getByLabel('Deduct from pantry');
 const submit=dialog.getByRole('button',{name:'Log eaten',exact:true});
 const read=key=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);

 await openLog();
 await expect(amount).toBeFocused();
 await expect(amount).toHaveValue('100');
 await expect(dialog.getByLabel('Date eaten')).toHaveValue('2026-12-14');
 await expect(deduct).not.toBeChecked();
 await amount.fill('150');
 await expect(dialog.locator('#pantryLogSummary')).toContainText('131 kcal');
 await submit.click();
 await expect(dialog).toBeHidden();
 await expect(log).toBeFocused();
 expect((await read('hearth-home')).pantry[0].amount).toBe(400);

 await openLog();
 await deduct.check();
 await amount.fill('500');
 await submit.click();
 await expect(dialog.getByRole('alert')).toContainText('enough');
 expect(await read('hearth-macro-logs-device')).toHaveLength(1);
 await amount.fill('100');
 await submit.click();
 await expect(dialog).toBeHidden();
 await expect(log).toBeFocused();
 expect((await read('hearth-home')).pantry[0].amount).toBe(300);
 expect(await read('hearth-macro-logs-device')).toEqual([
  expect.objectContaining({date:'2026-12-14',name:'Greek yogurt (150 g)',macros:{protein:15,carbs:7.5,fat:4.5,calories:131}}),
  expect.objectContaining({date:'2026-12-14',name:'Greek yogurt (100 g)',macros:{protein:10,carbs:5,fat:3,calories:87}})
 ]);
});

test('Log food in the food log heading opens the food form and focuses it',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.getByRole('button',{name:'+ Log food'}).click();
 await expect(page.locator('.macro-manual')).toHaveAttribute('open','');
 await expect(page.getByLabel('What did you eat?')).toBeFocused();
 await expect(page.getByLabel('What did you eat?')).toBeInViewport();
 // The source is chosen before the button that saves.
 const order=await page.locator('#macroManualForm').evaluate(form=>[form.querySelector('#macroManualSource'),form.querySelector('button[type=submit]')].map(node=>[...form.querySelectorAll('*')].indexOf(node)));
 expect(order[0]).toBeLessThan(order[1]);
});

test('Food log rows lead with calories, and removing one names it and can be undone',async({page})=>{
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-macro-logs-device',JSON.stringify([{id:'oats',date:'2026-09-15',name:'Oatmeal',servings:1,macros:{protein:10,carbs:54,fat:5}}]));});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 const row=page.locator('#macroLogList .macro-log-row',{hasText:'Oatmeal'});
 await expect(row.locator('small').first()).toHaveText('1 serving · 301 kcal · 10 g protein · 54 g carbs · 5 g fat');
 await page.getByRole('button',{name:'Remove Oatmeal from food log'}).click();
 await expect(page.locator('#toast')).toHaveText('Removed Oatmeal from the food log.');
 await expect(row).toHaveCount(0);
 await page.click('#undoMacroDelete');
 await expect(row).toHaveCount(1);
});

test('Logging a food you logged before fills in its nutrition, only in empty fields',async({page})=>{
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-macro-logs-device',JSON.stringify([
   {id:'old',date:'2026-12-10',name:'Protein bar',servings:1,perServing:{protein:20,carbs:22,fat:8,calories:210},macros:{protein:20,carbs:22,fat:8,calories:210},macroSource:'label',createdAt:'2026-12-10T12:00:00Z'},
   {id:'new',date:'2026-12-13',name:'Protein bar',servings:1,perServing:{protein:21,carbs:23,fat:9,calories:220},macros:{protein:21,carbs:23,fat:9,calories:220},macroSource:'label',createdAt:'2026-12-13T12:00:00Z'}]));
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.locator('#macroLogShortcut').click();
 const name=page.locator('#macroManualName');
 await expect(name).toBeFocused();
 // Foods logged before come first, then the basic foods with built-in nutrition.
 await expect(page.locator('#macroManualRecent option[value="Protein bar"]')).toHaveCount(1);
 await expect(page.locator('#macroManualRecent option').first()).toHaveAttribute('value','Protein bar');
 await page.fill('#macroManualFat','10');
 await name.fill('protein bar');
 // The latest log fills what is empty; the fat typed first is kept.
 await expect(page.locator('#macroManualProtein')).toHaveValue('21');
 await expect(page.locator('#macroManualCarbs')).toHaveValue('23');
 await expect(page.locator('#macroManualFat')).toHaveValue('10');
 await expect(page.locator('#macroManualCalories')).toHaveValue('220');
 await expect(page.locator('#macroManualSource')).toHaveValue('label');
 await expect(page.locator('#macroManualHint')).toHaveText('Filled in from what you logged yesterday. Check the amounts.');
 await page.getByRole('button',{name:'Add to log',exact:true}).click();
 await expect(page.locator('#macroManualHint')).toHaveText('');
 const logs=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')));
 expect(logs.at(-1)).toMatchObject({date:'2026-12-14',name:'protein bar',perServing:{protein:21,carbs:23,fat:10}});
});

test('With no daily targets, the food log says so and Set targets opens the form',async({page})=>{
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await expect(page.locator('#macroTargetSummary')).toHaveText('Not set');
 await expect(page.locator('.macro-targets-prompt')).toContainText("Set daily targets to see what's left each day");
 await page.getByRole('button',{name:'Set targets',exact:true}).click();
 await expect(page.locator('#macroTargetsDetails')).toHaveAttribute('open','');
 await expect(page.locator('#macroTargetProtein')).toBeFocused();
 await page.keyboard.type('150');await page.fill('#macroTargetCarbs','200');await page.fill('#macroTargetFat','60');
 await page.getByRole('button',{name:'Save targets'}).click();
 await expect(page.locator('#macroTargetSummary')).toHaveText('150 P · 200 C · 60 F');
 await expect(page.locator('.macro-targets-prompt')).toHaveCount(0);
 await expect(page.locator('#macroProgress')).toContainText('kcal left');
});

test('Recipes offers Set targets until targets exist, and it opens the form on Today',async({page})=>{
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();await page.click('#mealTab-recipes');
 await page.locator('#recipeSetTargets').click();
 await expect(page.locator('#mealTab-today')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#macroTargetProtein')).toBeFocused();
 await page.keyboard.type('150');await page.fill('#macroTargetCarbs','200');await page.fill('#macroTargetFat','60');
 await page.getByRole('button',{name:'Save targets'}).click();
 await page.click('#mealTab-recipes');
 await expect(page.locator('#recipeSetTargets')).toBeHidden();
 await expect(page.locator('#recipeRecommendationHint')).toContainText('remaining 150 g protein');
});

test('Adding or editing a food log entry can be undone from the message',async({page})=>{
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 const logs=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')||'[]'));
 await page.locator('[data-app=meals]').first().click();
 await page.locator('#macroLogShortcut').click();
 await page.fill('#macroManualName','Apple');
 for(const [id,value] of [['Protein','0'],['Carbs','25'],['Fat','0']])await page.fill('#macroManual'+id,value);
 await page.getByRole('button',{name:'Add to log',exact:true}).click();
 await expect(page.locator('#toast')).toContainText('Added to food log.');
 expect((await logs()).map(entry=>entry.name)).toEqual(['Apple']);
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 await expect(page.locator('#toast')).toHaveText('Removed from the food log.');
 expect(await logs()).toEqual([]);
 // Editing: Undo puts the earlier servings back.
 await page.fill('#macroManualName','Apple');
 for(const [id,value] of [['Protein','0'],['Carbs','25'],['Fat','0']])await page.fill('#macroManual'+id,value);
 await page.getByRole('button',{name:'Add to log',exact:true}).click();
 await page.getByRole('button',{name:'Edit Apple in food log'}).click();
 await page.fill('#macroEntryServings','2');
 await page.locator('#macroEntryDialog').getByRole('button',{name:/Save/}).click();
 await expect(page.locator('#toast')).toContainText('Food log updated.');
 expect((await logs())[0].servings).toBe(2);
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 await expect(page.locator('#toast')).toHaveText('Change undone.');
 expect((await logs())[0].servings).toBe(1);
});
