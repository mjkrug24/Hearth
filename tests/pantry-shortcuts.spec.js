import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openApp,openList,showList} from './navigation.js';

const day='2026-09-15';
const item=(name,expires='',amount=1)=>({id:crypto.randomUUID(),kind:'pantry',name,expires,amount,unit:'each'});
const go=openApp;
async function setup(page,home={},logs=[]){
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(({home,logs})=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify(home));localStorage.setItem('hearth-macro-logs-device',JSON.stringify(logs));},{home,logs});
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
}

test('Pantry search and sorting retain filters and unfinished entries between tabs',async({page})=>{
 await page.setViewportSize({width:1000,height:900});
 await setup(page,{pantry:[item('Rice'),item('Apples','2026-09-20'),item('Spinach','2026-09-16'),item('Beans','2026-09-14',0)]});
 await go(page,'shopping');await showList(page,'pantry');
 const names=page.locator('#pantryList .item-copy strong');
 await expect(names).toHaveText(['Spinach','Apples','Rice','Beans']);
 await page.selectOption('#pantrySort','name');await expect(names).toHaveText(['Apples','Beans','Rice','Spinach']);
 await page.getByLabel('Search pantry',{exact:true}).fill('  APP  ');await expect(names).toHaveText(['Apples']);await expect(page.locator('#pantryCount')).toHaveText('1 of 4 pantry items');
 await page.getByLabel('Pantry ingredient',{exact:true}).fill('Still entering this');await page.getByLabel('Pantry amount',{exact:true}).fill('2');
 await go(page,'meals');await go(page,'shopping');
 await expect(page.locator('#shoppingTab-pantry')).toHaveAttribute('aria-selected','true');await expect(page.locator('#pantrySearch')).toHaveValue('  APP  ');await expect(page.locator('#pantrySort')).toHaveValue('name');await expect(page.getByLabel('Pantry ingredient',{exact:true})).toHaveValue('Still entering this');await expect(page.getByLabel('Pantry amount',{exact:true})).toHaveValue('2');
 await page.fill('#pantrySearch','missing');await expect(page.locator('#pantryList')).toContainText('No pantry items match');
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
});

test('Pantry background refresh preserves filters and drafts; signing out resets them',async({page})=>{
 let items=[item('Rice')],snapshots=0;
 await page.addInitScript(()=>localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:'owner',email:'owner@example.com'}})));
 await page.route('**/api/realtime*',r=>r.abort());await page.route('**/api/hearth/settings',r=>r.fulfill({json:{}}));
 await page.route('**/api/hearth/snapshot',r=>{snapshots++;return r.fulfill({json:{household:{id:'shared-home',name:'Home',owner:'owner'},members:[{id:'owner',email:'owner@example.com'}],items,events:[],settings:{}}});});
 await setup(page);await expect(page.locator('#homeStatus')).toHaveText('Household synced');await go(page,'shopping');await showList(page,'pantry');
 await page.fill('#pantrySearch','zuc');await page.selectOption('#pantrySort','name');await page.getByLabel('Pantry ingredient',{exact:true}).fill('Unsaved pantry item');
 const before=snapshots;items=[...items,item('Zucchini','2026-09-16')];await page.clock.fastForward(16000);await expect.poll(()=>snapshots).toBeGreaterThan(before);await expect(page.locator('#pantryList .item-copy strong')).toHaveText(['Zucchini']);
 await expect(page.locator('#pantrySearch')).toHaveValue('zuc');await expect(page.locator('#pantrySort')).toHaveValue('name');await expect(page.getByLabel('Pantry ingredient',{exact:true})).toHaveValue('Unsaved pantry item');
 await page.click('#pbAccountBtn');await page.click('#pbDisconnectBtn');
 await expect(page.locator('#pantrySearch')).toHaveValue('');await expect(page.locator('#pantrySort')).toHaveValue('expires');await expect(page.getByLabel('Pantry ingredient',{exact:true})).toHaveValue('');
});

test('Shopping refresh keeps Purchased open and preserves focus while updating stock rows',async({page})=>{
 const picked={id:crypto.randomUUID(),kind:'groceries',name:'Lemons',amount:3,unit:'each',done:true};
 let items=[picked,...Array.from({length:14},(_,index)=>({id:crypto.randomUUID(),kind:'groceries',name:`Grocery ${index+1}`,aisle:'Produce'}))],snapshots=0;
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:'owner',email:'owner@example.com'}})));
 await page.route('**/api/realtime*',route=>route.abort());
 await page.route('**/api/hearth/settings',route=>route.fulfill({json:{}}));
 await page.route('**/api/hearth/snapshot',route=>{
  snapshots++;
  return route.fulfill({json:{household:{id:'shared-home',name:'Home',owner:'owner'},members:[{id:'owner',email:'owner@example.com'}],items,events:[],settings:{}}});
 });
 await setup(page);await expect(page.locator('#homeStatus')).toHaveText('Household synced');await go(page,'shopping');
 const purchased=page.locator('#groceryList .purchased'),edit=purchased.getByRole('button',{name:'Edit Lemons'});
 await purchased.locator('summary').first().click();await purchased.getByLabel('More actions for Lemons').click();await edit.focus();
 const workspace=page.locator('#homeWorkspace'),scroll=await workspace.evaluate(el=>el.scrollTop);
 expect(scroll).toBeGreaterThan(0);
 const control=await edit.elementHandle();
 const before=snapshots;await page.clock.fastForward(16000);await expect.poll(()=>snapshots).toBeGreaterThan(before);
 expect(await control.evaluate(el=>el.isConnected)).toBe(true);
 await expect(edit).toBeFocused();

 items=items.map(row=>row.id===picked.id?{...row,amount:4}:row);
 await page.clock.fastForward(16000);
 await expect(purchased).toContainText('4 each');
 await expect(purchased).toHaveAttribute('open','');
 await expect(edit).toBeFocused();
 expect(await workspace.evaluate(el=>el.scrollTop)).toBe(scroll);
});

test('Moving a meal a day later preserves cooking, shopping quantities and personal food logs',async({page})=>{
 const meals=[false,true].map(done=>({id:crypto.randomUUID(),kind:'meals',name:done?'Cooked lunch':'Planned lunch',recipeId:recipes[2].id,recipeSnapshot:recipes[2],due:day,servings:2,done}));
 const logs=[{id:crypto.randomUUID(),mealId:meals[1].id,recipeId:recipes[2].id,name:'Cooked lunch',date:day,servings:1,macros:{protein:15,carbs:3,fat:12},perServing:{protein:15,carbs:3,fat:12}}];
 await setup(page,{meals},logs);await go(page,'meals');
 const inventory=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 await expect.poll(async()=>(await inventory()).groceries?.length).toBe(4);const groceries=(await inventory()).groceries;
 for(const meal of meals){const menu=page.locator('#todayMealList .meal-menu').filter({has:page.locator('[data-meal-menu="'+meal.id+'"]')});await menu.locator('summary').click();await menu.locator('[data-move-meal]').click();await expect.poll(async()=>(await inventory()).meals.find(row=>row.id===meal.id)?.due).toBe('2026-09-16');}
 await expect(page.locator('#todayMealList')).not.toContainText('lunch');await expect(page.locator('#upcomingCookingList')).toContainText('Planned lunch');await expect(page.locator('#upcomingCookingList')).not.toContainText('Cooked lunch');await expect(page.locator('#mealTab-today')).toBeFocused();
 const moved=await inventory();for(const meal of meals)expect(moved.meals.find(row=>row.id===meal.id)).toMatchObject({...meal,due:'2026-09-16'});expect(moved.groceries).toEqual(groceries);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')))).toEqual(logs);
 await page.click('#macroDayNext');const menu=page.locator('#todayMealList .meal-menu').filter({has:page.locator('[data-meal-menu="'+meals[1].id+'"]')});await menu.locator('summary').click();await menu.locator('[data-move-meal]').click();await expect.poll(async()=>(await inventory()).meals.find(row=>row.id===meals[1].id)?.due).toBe('2026-09-17');
});

test('Used up zeroes a pantry item, puts it on the shopping list once, and can be undone',async({page})=>{
 const spinach={...item('Spinach','2026-09-16',1),unit:'bag'},rice=item('Rice','',2);
 await setup(page,{pantry:[spinach,rice],groceries:[{id:'listed-rice',kind:'groceries',name:'rice',amount:1,unit:'each',done:false}]});
 await go(page,'shopping');await showList(page,'pantry');
 await expect(page.locator('#pantryCount, .pantry-count').first()).toContainText('2 pantry items');
 const row=name=>page.locator('#pantryList .list-row',{hasText:name});
 await row('Spinach').locator('summary').click();
 await page.getByRole('button',{name:'Used up Spinach'}).click();
 await expect(page.locator('#toast')).toHaveText('Spinach is used up and on your shopping list.');
 await expect(row('Spinach').locator('small').first()).toHaveText('Used up');
 await expect(row('Spinach').getByRole('button',{name:'Used up Spinach',includeHidden:true})).toHaveCount(0);
 // Rice is already on the list, so it isn't added twice.
 await row('Rice').locator('summary').click();
 await page.getByRole('button',{name:'Used up Rice'}).click();
 await expect(page.locator('#toast')).toHaveText("Rice is used up. It's already on your shopping list.");
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 expect(saved.groceries.map(g=>[g.name,g.amount,g.unit,g.aisle])).toEqual([['rice',1,'each',undefined],['Spinach',1,'bag','Produce']]);
 expect(saved.pantry.find(p=>p.name==='Spinach')).toMatchObject({amount:0,expires:''});
 // Undo in Recent food changes reverses the latest one.
 await page.click('#foodActivityHeading');await page.click('#foodActivityUndo');
 await expect(row('Rice').locator('small').first()).toHaveText('2 each');
});

test('Find meals to use these lists recipes that say which expiring item they use',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({pantry:[
  {id:'s',kind:'pantry',name:'Spinach',amount:1,unit:'bag',expires:'2026-09-16',done:false},
  {id:'m',kind:'pantry',name:'Milk',amount:1,unit:'cup',expires:'2026-09-14',done:false}]}));});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await openList(page,'shopping');await showList(page,'pantry');
 await page.getByRole('button',{name:'Find meals to use these'}).click();
 await expect(page.locator('#recipeUseSoon')).toBeChecked();
 const cards=page.locator('#recipeList .recipe-button');
 await expect(cards.first()).toBeVisible();
 for(const text of await cards.allInnerTexts())expect(text).toMatch(/Use soon: (Spinach \(tomorrow\)|Milk \(date passed\))/);
 await expect(page.locator('#recipeList .recipe-button',{hasText:'Tomato & spinach pasta'}).locator('.recipe-soon')).toHaveText('Use soon: Spinach (tomorrow)');
});
