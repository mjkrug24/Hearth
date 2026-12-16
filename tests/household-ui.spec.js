import {test,expect} from '@playwright/test';
async function recipeOption(page,id){if(!await page.locator('#recipeOptions').evaluate(element=>element.open))await page.locator('#recipeOptions summary').click();await page.click('#'+id);}
import {recipes} from '../recipes.js';
import {openApp} from './navigation.js';
const day='2026-09-15';
const id=()=>crypto.randomUUID();
const meal=(extra={})=>({id:id(),kind:'meals',name:recipes[2].name,recipeId:recipes[2].id,recipeSnapshot:recipes[2],servings:2,due:day,done:false,...extra});
async function local(page,home={}){await page.clock.install({time:new Date(day+'T14:00:00Z')});await page.addInitScript(data=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('seeded')){localStorage.setItem('hearth-home',JSON.stringify(data));localStorage.setItem('seeded','yes');}},home);await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));await page.goto('/');await expect(page.locator('#homeStatus')).toHaveText('Saved on this device');}
const go=(page,name)=>openApp(page,name.toLowerCase());
async function meals(page,view='today'){await go(page,'Meals');await page.locator(`[data-meal-view=${view}]`).click();}
async function mealAction(page,action){await meals(page,'week');if(action==='planned-meal'){await page.locator('#mealWeekGrid [data-planned-meal]').first().click();return;}const menu=page.locator('#mealWeekGrid .meal-menu').first();await menu.locator('summary').click();await menu.locator(`[data-${action}]`).click();}

test('Planning adds shared ingredient shortfalls once and cooking leads to a personal portion log',async({page})=>{
 await local(page,{pantry:[{id:id(),kind:'pantry',name:'eggs',amount:3,unit:'each'}]});await go(page,'Meals');
 for(let i=0;i<2;i++){await meals(page,'recipes');await page.locator(`#recipeList [data-recipe="${recipes[2].id}"]`).click();await page.click('#planRecipe');}
 const inventory=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 await expect.poll(async()=>(await inventory()).groceries.find(item=>item.name==='eggs')?.amount).toBe(5);
 const before=await inventory();expect(before.groceries.filter(item=>item.name==='eggs')).toHaveLength(1);
 await page.reload();expect((await inventory()).groceries).toEqual(before.groceries);
 await mealAction(page,'planned-meal');await page.click('#planRecipe');expect((await inventory()).groceries).toEqual(before.groceries);
 await page.locator('#mealWeekGrid [data-start-meal]').first().click();await page.click('#finishCooking');await page.click('#confirmPreview');
 await expect(page.locator('#macroEntryTitle')).toHaveText('Log your portion');await expect(page.locator('#macroEntryprotein')).toHaveValue('15');
 await page.fill('#macroEntryServings','0.5');await page.click('#macroEntrySave');
 const after=await inventory();expect(after.meals.filter(item=>item.done)).toHaveLength(1);expect(after.pantry.find(item=>item.name==='eggs').amount).toBe(0);
 const logs=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')));expect(logs).toHaveLength(1);expect(logs[0]).toMatchObject({mealId:after.meals.find(item=>item.done).id,macros:{protein:7.5,carbs:1.5,fat:6}});
 await expect(page.locator('#mealWeekGrid')).toContainText('You ate 0.5 servings');const logMore=page.locator('#mealWeekGrid').getByRole('button',{name:/^Log another portion of /});await expect(logMore).toHaveText('Log more');await expect(logMore).not.toHaveClass(/primary/);await expect(page.locator('#mealWeekGrid [data-start-meal]')).toHaveCount(1);
 await page.setViewportSize({width:390,height:844});await meals(page,'week');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
 await page.screenshot({path:'test-results/meal-flow-mobile.png'});
});

test('Planning offline queues the meal and missing groceries in one household operation',async({page})=>{
 const store=sharedStore([]);await sharedSetup(page,store);await go(page,'Meals');store.offline=true;
 await meals(page,'recipes');await page.locator(`#recipeList [data-recipe="${recipes[2].id}"]`).click();await page.click('#planRecipe');
 await expect(page.locator('#recipeDialog')).not.toBeVisible();
 const queue=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key=>key.startsWith('hearth-sync-v2:')))).queue);
 expect(queue).toHaveLength(1);expect(queue[0].changes.filter(change=>change.item.kind==='meals')).toHaveLength(1);expect(queue[0].changes.filter(change=>change.item.kind==='groceries')).toHaveLength(4);
 store.offline=false;await page.clock.fastForward(16000);await expect(page.locator('#homeStatus')).toContainText('synced');
 expect(store.items.filter(item=>item.kind==='meals')).toHaveLength(1);expect(store.items.filter(item=>item.kind==='groceries')).toHaveLength(4);
});

test('Food history reverses cooking quantities and the meal state together while keeping portions eaten',async({page})=>{
 const planned=meal(),eggs={id:id(),kind:'pantry',name:'eggs',amount:4,unit:'each'};
 await local(page,{meals:[planned],pantry:[eggs]});await meals(page);
 await page.locator('#todayMealList [data-start-meal]').click();await page.click('#finishCooking');await page.click('#confirmPreview');
 await page.click('#macroEntrySave');
 await expect(page.locator('#todayMealList')).toContainText('You ate 1 serving');
 await page.click('#foodActivityHeading');await expect(page.locator('#foodActivityRows')).toContainText('4 each → 0 each');
 await page.click('#foodActivityUndo');
 await expect(page.locator('#todayMealList [data-start-meal]')).toBeVisible();
 await expect(page.locator('#foodActivityRows')).toContainText('Undid Made');
 const state=await page.evaluate(()=>({home:JSON.parse(localStorage.getItem('hearth-home')),logs:JSON.parse(localStorage.getItem('hearth-macro-logs-device'))}));
 expect(state.home.pantry.find(item=>item.id===eggs.id).amount).toBe(4);
 expect(state.home.meals[0].done).toBe(false);
 expect(state.logs).toHaveLength(1);
});

test('Offline pantry and cooking changes sync in order and retain an acknowledged undo after reload',async({page})=>{
 const planned=meal({updated_at:'2026-09-15T00:00:00Z'});
 const eggs={id:id(),kind:'groceries',name:'eggs',amount:4,unit:'each',done:true,updated_at:'2026-09-15T00:00:00Z'};
 const store=sharedStore([planned,eggs]);await sharedSetup(page,store);
 await go(page,'Shopping');store.offline=true;
 await page.click('#transferPurchased');await page.click('#confirmPreview');
 await expect(page.locator('#previewDialog')).toBeHidden();
 await meals(page);await page.locator('#todayMealList [data-start-meal]').click();
 await page.click('#finishCooking');await page.click('#confirmPreview');
 await expect(page.locator('#macroEntryDialog')).toBeVisible();await page.keyboard.press('Escape');
 await page.click('#foodActivityHeading');await expect(page.locator('#foodActivitySync')).toBeVisible();
 expect(store.items.find(item=>item.id===eggs.id).done).toBe(true);
 store.offline=false;await page.clock.fastForward(16000);
 await expect.poll(()=>store.items.find(item=>item.id===planned.id)?.done).toBe(true);
 expect(store.items.find(item=>item.name==='eggs'&&item.kind==='pantry').amount).toBe(0);
 await expect(page.locator('#foodActivityUndo')).toBeVisible();
 await page.reload();await page.click('#foodActivityHeading');await page.click('#foodActivityUndo');
 await expect.poll(()=>store.items.find(item=>item.id===planned.id)?.done).toBe(false);
 expect(store.items.find(item=>item.name==='eggs'&&item.kind==='pantry').amount).toBe(4);
});
test('Home first visit, persistent destinations, searchable picker retains chosen date and favorites',async({page})=>{
 await local(page);await expect(page.locator('[data-app=home]')).toHaveAttribute('aria-current','page');await go(page,'Meals');await meals(page,'week');await page.locator('#mealWeekGrid [data-plan-day="2026-09-18"]').click();await expect(page.locator('#pickerDate')).toContainText('September 18');await page.locator('#pickerSearch').fill('omelet');await page.locator('[data-pick]').click();await expect(page.locator('#recipeDate')).toHaveValue('2026-09-18');await recipeOption(page,'favoriteRecipe');await page.click('#planRecipe');await expect(page.locator('#mealWeekGrid')).toContainText('Vegetable omelet');await meals(page,'recipes');await page.check('#recipeFavorites');await expect(page.locator('#recipeList .recipe-button')).toHaveCount(1);await page.reload();await expect(page.locator('[data-app=meals]')).toHaveAttribute('aria-current','page');
});
test('Macro targets, eaten meals, and manual entries update recommendations without counting cooking',async({page})=>{
 await local(page,{meals:[meal()]});await go(page,'Meals');
 await page.locator('#macroTargetsDetails summary').click();await page.locator('#macroTargetProtein').fill('100');
 await page.locator('#macroTargetCarbs').fill('100');
 await page.locator('#macroTargetFat').fill('40');
 await page.locator('#macroTargetsForm button[type=submit]').click();
 await expect(page.locator('#recipeRecommendationHint')).toContainText('remaining 100 g protein');

 await meals(page,'recipes');await page.locator(`#recipeList [data-recipe="${recipes[2].id}"]`).click();
 await expect(page.locator('#recipeLogProtein')).toHaveValue('15');
 await expect(page.locator('#recipeLogCarbs')).toHaveValue('3');
 await expect(page.locator('#recipeLogFat')).toHaveValue('12');
 await page.locator('[data-recipe-intent=log]').click();await page.locator('#logRecipeBtn').click();await meals(page);
 await expect(page.locator('#macroLogCount')).toHaveText('1 logged');
 await expect(page.locator('#macroProgress')).toContainText('15 / 100 g');
 await expect(page.locator('#macroProgress')).toContainText('3 / 100 g');
 await expect(page.locator('#macroProgress')).toContainText('12 / 40 g');
 const before=await page.locator('#recipeList [data-recipe]').evaluateAll(rows=>rows.map(row=>row.dataset.recipe));
 expect(before.indexOf(recipes[0].id)).toBeLessThan(before.indexOf(recipes[3].id));

 await page.locator('.macro-manual summary').click();
 await page.locator('#macroManualName').fill('Protein shake');
 await page.locator('#macroManualProtein').fill('70');
 await page.locator('#macroManualCarbs').fill('0');
 await page.locator('#macroManualFat').fill('0');
 await page.locator('#macroManualForm button[type=submit]').click();
 await expect(page.locator('#macroLogCount')).toHaveText('2 logged');
 await expect(page.locator('#macroProgress')).toContainText('85 / 100 g');
 const after=await page.locator('#recipeList [data-recipe]').evaluateAll(rows=>rows.map(row=>row.dataset.recipe));
 expect(after.indexOf(recipes[3].id)).toBeLessThan(after.indexOf(recipes[0].id));

 const saved=await page.evaluate(()=>({targets:JSON.parse(localStorage.getItem('hearth-macro-targets-device')),logs:JSON.parse(localStorage.getItem('hearth-macro-logs-device'))}));
 expect(saved.targets).toEqual({protein:100,carbs:100,fat:40});
 expect(saved.logs).toHaveLength(2);
 expect(saved.logs.find(entry=>entry.recipeId===recipes[2].id)).toMatchObject({date:day,servings:1,macros:{protein:15,carbs:3,fat:12}});
 expect(saved.logs.find(entry=>entry.name==='Protein shake')).toMatchObject({date:day,macros:{protein:70,carbs:0,fat:0}});

 await page.reload();
 await expect(page.locator('[data-app=meals]')).toHaveAttribute('aria-current','page');
 await expect(page.locator('#macroTargetProtein')).toHaveValue('100');
 await expect(page.locator('#macroLogCount')).toHaveText('2 logged');
 await expect(page.locator('#macroProgress')).toContainText('85 / 100 g');
 const reloaded=await page.locator('#recipeList [data-recipe]').evaluateAll(rows=>rows.map(row=>row.dataset.recipe));
 expect(reloaded.indexOf(recipes[3].id)).toBeLessThan(reloaded.indexOf(recipes[0].id));

 // Nothing in the pantry to deduct, so it is marked cooked without a review.
 await mealAction(page,'cook');
 await expect(page.locator('#previewDialog')).toBeHidden();
 await expect(page.locator('#mealWeekGrid')).toContainText('Cooked');
 await expect(page.locator('#macroLogCount')).toHaveText('2 logged');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')).length)).toBe(2);
});
test('Shopping preview is editable, purchased items transfer once, cooking previews consume pantry',async({page})=>{
 await local(page,{meals:[meal()],pantry:[{id:id(),kind:'pantry',name:'eggs',amount:2,unit:'each',expires:'2026-09-16'}]});await go(page,'Meals');await meals(page,'week');await page.click('#buildShopping');await expect(page.locator('#previewDialog')).toBeVisible();await expect(page.locator('#previewRows')).toContainText('At home 2');await page.locator('#previewRows .preview-group>summary').click();await page.getByLabel('eggs quantity',{exact:true}).fill('1');await page.click('#confirmPreview');await go(page,'Shopping');await page.getByLabel('Complete eggs',{exact:true}).check();await page.click('#transferPurchased');await page.click('#confirmPreview');await expect(page.getByLabel('Complete eggs',{exact:true})).toHaveCount(0);const home=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));expect(home.pantry.filter(i=>i.name==='eggs').reduce((n,i)=>n+i.amount,0)).toBe(5);await go(page,'Meals');await mealAction(page,'cook');await expect(page.locator('#previewRows')).toContainText('Expires 2026-09-16');await expect(page.locator('#previewWarnings')).toContainText('not in the pantry');await page.click('#confirmPreview');await expect(page.locator('#mealWeekGrid')).toContainText('Cooked');const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));expect(after.pantry.filter(i=>i.name==='eggs').reduce((n,i)=>n+i.amount,0)).toBe(1);expect(after.pantry.every(i=>i.amount>=0)).toBe(true);
});
test('Recurring chore creation, postponement and skip preserve its original date',async({page})=>{
 await local(page);await go(page,'Tasks');await page.getByLabel('Task name',{exact:true}).fill('Water plants');await page.getByLabel('Task due date').fill(day);await page.getByText('Assignment & repeat',{exact:true}).click();await page.locator('#taskForm [name=repeat]').selectOption('weekly');await page.locator('#taskForm .primary').click();await page.locator('#taskList .task-menu summary').first().click();await page.getByRole('button',{name:'Postpone',exact:true}).click();await page.locator('#postponeDate').fill('2026-09-17');await page.getByRole('button',{name:'Save date',exact:true}).click();await page.locator('#taskList .task-menu summary').first().click();await page.getByRole('button',{name:'Skip',exact:true}).click();await expect(page.locator('#taskList')).toContainText('Tue, Sep 22');const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));expect(data.tasks).toHaveLength(2);expect(data.tasks.find(t=>t.done).skipped).toBe(true);expect(data.tasks.find(t=>!t.done).due).toBe('2026-09-22');
});
test('Legacy recipe migration is repeat-safe and deletion survives reload',async({page})=>{
 const custom={...recipes[0],id:'old-custom',name:'Family dinner',custom:true};await page.addInitScript(r=>{if(!localStorage.getItem('legacySeeded')){localStorage.setItem('hearth-custom-recipes',JSON.stringify([r]));localStorage.setItem('legacySeeded','1');}},custom);await local(page,{meals:[{id:id(),kind:'meals',name:'Family dinner',recipeId:8,due:day,servings:2}]});await go(page,'Meals');await meals(page,'recipes');await page.getByRole('button',{name:/Family dinner.*Custom/}).click();page.on('dialog',d=>d.accept());await recipeOption(page,'deleteRecipeBtn');await page.clock.fastForward(11000);await page.reload();await expect(page.locator('#recipeList')).not.toContainText('Family dinner');await mealAction(page,'planned-meal');await expect(page.locator('#recipeDetails')).toContainText('chicken');
});
test('Mobile screens avoid page overflow and icon assets are served with correct types',async({page,request})=>{
 await page.setViewportSize({width:390,height:844});await local(page,{meals:[meal()]});for(const dest of ['Home','Tasks','Meals','Shopping']){await go(page,dest);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);await expect(page.locator(dest==='Tasks'?'[data-app=calendar]':dest==='Shopping'?'[data-nav=lists]':'[data-app='+dest.toLowerCase()+']')).toBeInViewport();}await meals(page,'week');expect(await page.locator('#mealWeekGrid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(1);await page.click('#settingsBtn');await page.selectOption('#themeSelect','dark');await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.screenshot({path:'test-results/hearth-meals-mobile-dark.png'});for(const [path,type] of [['/icon.svg','image/svg+xml'],['/icon-192.png','image/png'],['/icon-maskable.png','image/png'],['/apple-touch-icon.png','image/png'],['/manifest.json','application/manifest+json'],['/favicon.ico','image/x-icon']]){const r=await request.get(path);expect(r.ok()).toBe(true);expect(r.headers()['content-type']).toContain(type);}
});

test('Groceries keep quantity and unit visible with optional notes', async({page})=>{
 await local(page);
 await go(page, 'Shopping');

 await expect(page.locator('#transferPurchased')).not.toBeVisible();
 await expect(page.locator('#groceryForm details')).not.toHaveAttribute('open','');

 // The frequently used fields stay visible; notes expand on demand.
 const nameInput = page.getByLabel('Grocery item', {exact: true});
 const amountInput = page.getByLabel('Grocery quantity', {exact: true});
 const unitSelect = page.getByLabel('Grocery unit', {exact: true});
 const notesInput = page.getByLabel('Grocery notes (optional)', {exact: true});

 await expect(nameInput).toBeVisible();
 await expect(amountInput).toBeVisible();
 await expect(unitSelect).toBeVisible();
 await expect(notesInput).not.toBeVisible();
 await page.locator('#groceryForm summary').click();
 await expect(notesInput).toBeVisible();

 // Fill in grocery item with quantity, unit, and notes
 await nameInput.fill('Organic Milk');
 await amountInput.fill('2');
 await unitSelect.selectOption('carton');
 await notesInput.fill('Whole milk, store brand');
 await page.locator('#groceryForm button').click();

 // Verify item appears in grocery list with quantity and notes
 const groceryItem = page.locator('#groceryList .list-row').filter({hasText: 'Organic Milk'});
 await expect(groceryItem).toBeVisible();
 await expect(groceryItem).toContainText('2 carton');
 await expect(groceryItem).toContainText('Whole milk, store brand');
});

async function sharedSetup(page,store,account='owner@example.com'){
 await page.addInitScript(account=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-pb-auth'))localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:account,email:account}}));},account);
 await page.route('**/api/realtime*',r=>r.abort());
 await page.route('**/api/hearth/settings',r=>r.fulfill({json:{}}));
 await page.route('**/api/hearth/snapshot',r=>r.fulfill({json:{household:{id:'household-test',name:'Our home',owner:account},members:[{id:'owner@example.com',email:'owner@example.com'},{id:'partner@example.com',email:'partner@example.com'}],items:account==='stranger@example.com'?[]:store.items,events:[],settings:{}}}));
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.route('**/api/google/status',r=>r.fulfill({json:{connected:true,configured:true,account,members:['owner@example.com','partner@example.com']}}));
 await page.route('**/api/google/events?*',r=>r.fulfill({json:{calendars:[{id:account,primary:true,name:'Personal',accessRole:'owner',backgroundColor:'#285740',foregroundColor:'#fff'}],events:[]}}));
 await page.route('**/api/household',async r=>{if(r.request().method()==='GET')return r.fulfill({json:{shared:true,items:store.items,members:['owner@example.com','partner@example.com']}});const item=r.request().postDataJSON();if(r.request().method()==='DELETE'){store.items=store.items.filter(i=>i.id!==item.id);return r.fulfill({json:{shared:true,items:[]}});}const saved={...item,updated_at:new Date(++store.revision).toISOString()};store.items=store.items.filter(i=>i.id!==item.id).concat(saved);return r.fulfill({json:{shared:true,items:[saved]}});});
 await page.route('**/api/hearth/apply',async r=>{const op=r.request().postDataJSON();store.calls.push(op);if(store.offline)return r.abort('failed');if(store.receipts.has(op.operationId))return r.fulfill({json:store.receipts.get(op.operationId)});const expected=op.expected.map(i=>[i.id,i.updated_at]).sort(),actual=store.items.map(i=>[i.id,i.updated_at]).sort();if(store.conflict||JSON.stringify(expected)!==JSON.stringify(actual))return r.fulfill({status:409,json:{message:'Household changed. Refresh and review this operation again.'}});const saved=[];for(const c of op.changes){store.items=store.items.filter(i=>i.id!==c.item.id);if(!c.remove){const item={...c.item,updated_at:new Date(++store.revision).toISOString()};saved.push(item);store.items.push(item);}}const result={items:saved,removed:op.changes.filter(c=>c.remove).map(c=>c.item.id)};store.receipts.set(op.operationId,result);return r.fulfill({json:result});});
 await page.goto('/');await expect(page.locator('#homeStatus')).toContainText('Household synced');
}
const sharedStore=items=>({items:items.map(i=>({...i,updated_at:'2026-09-15T00:00:00.000Z'})),revision:Date.parse('2026-09-15T00:00:00Z'),receipts:new Map(),calls:[]});
test('Two household sessions share imported recipes and keep planned snapshots after deletion',async({browser})=>{
 const store=sharedStore([]),a=await browser.newContext(),b=await browser.newContext(),p=await a.newPage(),q=await b.newPage();try{await p.addInitScript(r=>localStorage.setItem('hearth-home',JSON.stringify({recipes:[r],legacyRecipeMigrationComplete:true})),{...recipes[0],id:id(),kind:'recipes',name:'Our recipe',custom:true});await sharedSetup(p,store);await meals(p,'recipes');await p.click('#importRecipes');await expect(p.locator('#recipeList')).toContainText('Our recipe');await sharedSetup(q,store,'partner@example.com');await meals(q,'recipes');await q.getByRole('button',{name:/Our recipe/}).click();await q.click('#planRecipe');await expect.poll(()=>store.items.find(i=>i.kind==='meals')?.recipeSnapshot?.name).toBe('Our recipe');await p.reload();await meals(p,'recipes');await p.click('#importRecipes');expect(store.items.filter(i=>i.kind==='recipes')).toHaveLength(1);p.on('dialog',d=>d.accept());await p.locator('#recipeList').getByRole('button',{name:/Our recipe/}).click();await recipeOption(p,'deleteRecipeBtn');await p.clock.fastForward(11000);await q.reload();await expect(q.locator('#recipeList')).not.toContainText('Our recipe');await mealAction(q,'planned-meal');await expect(q.locator('#recipeDetails')).toContainText('chicken');}finally{await a.close();await b.close();}
});
test('Offline batch retries keep their operation ID and stale previews remain reviewable',async({page})=>{
 const store=sharedStore([meal()]);await sharedSetup(page,store);await go(page,'Meals');await meals(page,'week');await page.click('#buildShopping');await page.locator('#previewRows .preview-group>summary').click();await page.getByLabel('eggs quantity',{exact:true}).fill('1');store.offline=true;await page.click('#confirmPreview');await expect(page.locator('#homeStatus')).toContainText('Sync needs attention');await expect.poll(()=>store.calls.length).toBeGreaterThan(0);const operationId=store.calls.at(-1).operationId;store.offline=false;await page.clock.fastForward(16000);await expect(page.locator('#homeStatus')).toContainText('synced');expect(store.calls.at(-1).operationId).toBe(operationId);expect(store.items.filter(i=>i.kind==='groceries')).toHaveLength(4);await meals(page,'week');await page.click('#buildShopping');await page.locator('#previewRows .preview-group>summary').click();await page.getByLabel('eggs quantity',{exact:true}).fill('1');store.conflict=true;await page.click('#confirmPreview');await expect(page.locator('#previewError')).toContainText('Household changed');expect(store.items.find(i=>i.name==='eggs').amount).toBe(5);
});
test('Account switching hides shared recipes and keeps pending operations bound to their owner',async({page})=>{
 const recipe={...recipes[0],id:id(),kind:'recipes',name:'Private household recipe',custom:true},store=sharedStore([recipe,meal()]);await sharedSetup(page,store);await go(page,'Meals');await meals(page,'week');await page.click('#buildShopping');await page.locator('#previewRows .preview-group>summary').click();await page.getByLabel('eggs quantity',{exact:true}).fill('1');store.offline=true;await page.click('#confirmPreview');await page.route('**/api/google/status',r=>r.fulfill({json:{connected:true,configured:true,account:'stranger@example.com'}}));await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));await page.evaluate(()=>{localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'other-token',record:{id:'stranger@example.com',email:'stranger@example.com'}}));});await page.route('**/api/hearth/snapshot',r=>r.fulfill({json:{household:{id:'other'},members:[],items:[],events:[],settings:{}}}));await page.reload();await expect(page.locator('#recipeList')).not.toContainText('Private household recipe');const queue=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('hearth-sync-v2:')).map(k=>({key:k,data:JSON.parse(localStorage.getItem(k))})));expect(queue.find(q=>q.key.endsWith(':owner@example.com')).data.queue.length).toBe(1);
});
test('Multiple offline chore operations rebase snapshots in queue order',async({page})=>{
 const tasks=['Water plants','Vacuum'].map(name=>({id:id(),kind:'tasks',name,due:day,scheduledDue:day,repeat:'weekly',done:false})),store=sharedStore(tasks);await sharedSetup(page,store);await go(page,'Tasks');store.offline=true;await page.getByLabel('Complete Water plants',{exact:true}).click();await page.getByLabel('Complete Vacuum',{exact:true}).click();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('hearth-sync-v2:')))).queue.length)).toBe(2);store.offline=false;await page.clock.fastForward(16000);await expect(page.locator('#homeStatus')).toContainText('synced');expect(store.items.filter(t=>t.done)).toHaveLength(2);expect(store.items.filter(t=>!t.done)).toHaveLength(2);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('hearth-sync-v2:')))).queue.length)).toBe(0);
});
test('Legacy shared meals acquire stable snapshots without importing local recipes',async({page})=>{
 const store=sharedStore([{id:id(),kind:'meals',name:recipes[2].name,recipeId:2,servings:2,due:day}]);await sharedSetup(page,store);await expect.poll(()=>store.items.find(item=>item.kind==='meals').recipeSnapshot?.name).toBe(recipes[2].name);expect(store.items.find(item=>item.kind==='meals').recipeId).toBe(recipes[2].id);expect(store.items.filter(i=>i.kind==='recipes')).toHaveLength(0);
});
test('Re-completing an older chore preserves its already-completed successor',async({page})=>{
 await local(page,{tasks:[{id:id(),kind:'tasks',name:'Laundry',due:day,scheduledDue:day,repeat:'weekly',done:false}]});await go(page,'Tasks');await page.getByLabel('Complete Laundry',{exact:true}).click();await page.getByLabel('Complete Laundry',{exact:true}).click();await page.selectOption('#taskFilter','all');const older=page.locator('#taskList .list-row').filter({hasText:'Today'}).locator('input[type=checkbox]');await older.click();await older.click();const tasks=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).tasks);expect(tasks).toHaveLength(3);expect(tasks.filter(t=>t.done)).toHaveLength(2);
});
test('Event options expand for keyboard validation and dialogs keep focus',async({page})=>{
 await local(page);await go(page,'Calendar');await page.click('#createBtn');await expect(page.locator('#eventTitle')).toBeFocused();await expect(page.locator('#eventMore')).not.toHaveAttribute('open','');await page.fill('#eventTitle','A quiet evening');await page.locator('#eventMore summary').click();await page.selectOption('#eventRepeat','weekly');await page.fill('#eventRepeatCount','0');await page.locator('#eventMore summary').click();await page.click('#saveEventBtn');await expect(page.locator('#eventMore')).toHaveAttribute('open','');await expect(page.locator('#eventRepeatCount')).toBeFocused();await page.keyboard.press('Escape');await expect(page.locator('#eventDialog')).not.toBeVisible();
});

test('Food logs can be corrected, repeated on another day, and restored after removal',async({page})=>{
 await local(page);await go(page,'Meals');
 await meals(page,'recipes');await page.locator(`#recipeList [data-recipe="${recipes[2].id}"]`).click();await page.locator('[data-recipe-intent=log]').click();await page.click('#logRecipeBtn');await meals(page);
 await page.locator('[data-edit-macro]').click();await page.fill('#macroEntryServings','2');await page.fill('#macroEntryDate','2026-09-14');await page.click('#macroEntrySave');
 await expect(page.locator('#macroDate')).toHaveValue('2026-09-14');await expect(page.locator('#macroLogList')).toContainText('30 g protein');
 await page.click('#macroDayToday');await expect(page.locator('#macroLogCount')).toHaveText('');
 await page.locator('.macro-recent summary').click();await page.locator('[data-repeat-macro]').click();
 await expect(page.locator('#macroEntryDate')).toHaveValue(day);await page.fill('#macroEntryServings','0.5');await page.click('#macroEntrySave');
 await expect(page.locator('#macroLogList')).toContainText('7.5 g protein');
 await page.locator('[data-delete-macro]').click();await expect(page.locator('#macroLogCount')).toHaveText('');await page.click('#undoMacroDelete');
 await expect(page.locator('#macroLogCount')).toHaveText('1 logged');await page.reload();
 const logs=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')));expect(logs).toHaveLength(2);
 expect(logs.find(row=>row.date===day).macros).toEqual({protein:7.5,carbs:1.5,fat:6});
 await go(page,'Home');await expect(page.locator('#homeMacroSummary')).toContainText('7.5');await expect(page.locator('#homeWorkoutSummary')).toContainText('Set up workouts');
 await page.setViewportSize({width:390,height:844});await go(page,'Meals');await page.locator('[data-meal-view=recipes]').click();
 await expect(page.locator('[data-meal-view=recipes]')).toHaveAttribute('aria-selected','true');await expect(page.locator('#recipesPanel h2')).toBeInViewport();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Assigned to me uses the Hearth member and refresh preserves unfinished setup fields',async({page})=>{
 const store=sharedStore([{id:id(),kind:'tasks',name:'My errand',assignedTo:'owner@example.com',done:false},{id:id(),kind:'tasks',name:'Their errand',assignedTo:'partner@example.com',done:false}]);
 await sharedSetup(page,store);await go(page,'Tasks');await page.selectOption('#taskFilter','mine');
 await expect(page.locator('#taskList')).toContainText('My errand');await expect(page.locator('#taskList')).not.toContainText('Their errand');
 await go(page,'Meals');await page.locator('#macroTargetsDetails summary').click();await page.fill('#macroTargetProtein','77');await page.clock.fastForward(16000);await expect(page.locator('#macroTargetProtein')).toHaveValue('77');
 await go(page,'Workouts');await page.check('#workoutEquipment input[value=bands]');await page.fill('#workoutNotes','Avoid overhead movements');
 await page.clock.fastForward(16000);await expect(page.locator('#workoutNotes')).toHaveValue('Avoid overhead movements');await expect(page.locator('#workoutEquipment input[value=bands]')).toBeChecked();
 await expect(page.locator('#workoutProfileStatus')).toContainText('Unsaved');
});

test('Refresh preserves open food and workout drafts; signing out clears personal drafts',async({page})=>{
 await sharedSetup(page,sharedStore([]));await meals(page,'recipes');await page.locator('#recipeList [data-recipe]').first().click();await page.click('[data-recipe-intent=log]');
 await page.fill('#recipeLogServings','0.5');await page.fill('#recipeLogDate','2026-09-14');await page.locator('#recipeMacroDetails summary').click();await page.fill('#recipeLogProtein','22');
 await page.clock.fastForward(16000);await expect(page.locator('#recipeLogServings')).toHaveValue('0.5');await expect(page.locator('#recipeLogDate')).toHaveValue('2026-09-14');await expect(page.locator('#recipeLogProtein')).toHaveValue('22');await page.keyboard.press('Escape');
 await meals(page);await page.locator('.macro-manual summary').click();await page.fill('#macroManualName','Private food draft');
 await go(page,'Tasks');await page.fill('#taskForm [name=name]','Private task draft');
 await go(page,'Workouts');await page.fill('#workoutNotes','Private setup draft');await page.click('#workoutLogToday');await page.selectOption('#workoutAddExercise',{index:1});await page.click('#workoutAddExerciseBtn');
 await page.locator('.workout-reps').first().fill('11');await page.locator('.workout-effort').first().selectOption('8');await page.clock.fastForward(16000);await expect(page.locator('.workout-reps').first()).toHaveValue('11');await expect(page.locator('.workout-effort').first()).toHaveValue('8');await page.keyboard.press('Escape');
 await page.click('#pbAccountBtn');await page.click('#pbDisconnectBtn');await page.click('#authGuestBtn');
 await go(page,'Workouts');await expect(page.locator('#workoutNotes')).toHaveValue('');await go(page,'Tasks');await expect(page.locator('#taskForm [name=name]')).toHaveValue('');
 await go(page,'Meals');await expect(page.locator('#mealTab-today')).toHaveAttribute('aria-selected','true');await expect(page.locator('#macroManualName')).toHaveValue('');await expect(page.locator('#macroDate')).toHaveValue(day);
});
test('Tasks show on their due day in the calendar and can be completed there',async({page})=>{
 await local(page,{tasks:[{id:id(),kind:'tasks',name:'Pay rent',due:'2026-09-18',done:false}]});await go(page,'Calendar');
 for(const view of ['month','week']){await page.selectOption('#viewSelect',view);await expect(page.locator(`[data-new-day="2026-09-18"] .cal-task, .timeline-day-head .cal-task`).filter({hasText:'Pay rent'})).toHaveCount(1);}
 await page.getByLabel('Complete Pay rent (calendar)',{exact:true}).check();
 await expect(page.locator('.cal-task.done').filter({hasText:'Pay rent'})).toHaveCount(1);await expect(page.locator('#eventDialog')).not.toBeVisible();
 await page.selectOption('#taskFilter','done');await expect(page.getByLabel('Complete Pay rent',{exact:true})).toBeChecked();
});
test('Open tasks show in the Schedule view, with overdue ones under today',async({page})=>{
 await local(page,{tasks:[{id:id(),kind:'tasks',name:'Pay rent',due:'2026-09-18',done:false},{id:id(),kind:'tasks',name:'Call plumber',due:'2026-09-10',done:false},{id:id(),kind:'tasks',name:'Old chore',due:'2026-09-12',done:true}]});await go(page,'Calendar');
 await page.selectOption('#viewSelect','schedule');
 const day=name=>page.locator('.agenda-day').filter({has:page.locator('.cal-task',{hasText:name})}).locator('.agenda-date');
 await expect(day('Pay rent')).toContainText('Sep 18');await expect(day('Call plumber')).toContainText('Sep 15');
 await expect(page.locator('.agenda .cal-task',{hasText:'Old chore'})).toHaveCount(0);
 await expect(page.locator('.agenda .cal-task',{hasText:'Call plumber'})).toHaveCount(1);
 await page.getByLabel('Complete Pay rent (calendar)',{exact:true}).check();
 await expect(page.locator('.agenda .cal-task.done',{hasText:'Pay rent'})).toHaveCount(1);
});
test('Clicking a calendar day can add a task due that day',async({page})=>{
 await local(page,{tasks:[]});await go(page,'Calendar');await page.selectOption('#viewSelect','month');
 await page.locator('[data-new-day="2026-09-22"].day-cell').click({position:{x:60,y:60}});
 await expect(page.locator('#eventDialog')).toBeVisible();await page.locator('#eventAsTask').click();
 await expect(page.locator('#eventError')).toContainText('Add a title');
 await page.locator('#eventTitle').fill('Renew passport');await page.locator('#eventAsTask').click();
 await expect(page.locator('#eventDialog')).not.toBeVisible();
 await expect(page.locator('[data-new-day="2026-09-22"] .cal-task').filter({hasText:'Renew passport'})).toHaveCount(1);
});

test('Home nutrition counts meals still planned today until they are logged',async({page})=>{
 const dinner=meal({done:true,mealSlot:'dinner'}),values=recipes[2].macros;
 const kcal=Math.round(values.calories??values.protein*4+values.carbs*4+values.fat*9);
 await page.addInitScript(()=>localStorage.setItem('hearth-macro-targets-device',JSON.stringify({protein:150,carbs:200,fat:60})));
 await local(page,{meals:[dinner]});
 const card=page.locator('#homeMacroSummary');
 await expect(card.locator('.summary-figure')).toHaveText('0 / 1,940 kcal');
 await expect(card.locator('.summary-planned')).toHaveText(`${kcal.toLocaleString()} kcal still planned · ${(1940-kcal).toLocaleString()} left`);
 await page.evaluate(meal=>localStorage.setItem('hearth-macro-logs-device',JSON.stringify([{id:'l1',date:'2026-09-15',name:meal.name,mealId:meal.id,servings:1,macros:{protein:10,carbs:10,fat:10,calories:170}}])),dinner);
 await page.reload();
 await expect(card.locator('.summary-figure')).toHaveText('170 / 1,940 kcal');
 await expect(card.locator('.summary-planned')).toHaveCount(0);
});

test('Home reminds you tonight to thaw a frozen meal prep portion due tomorrow',async({page})=>{
 // The batch was cooked 4 days ago, so tomorrow's lunch is past the fridge window and was frozen.
 const batch=meal({id:'batch',due:'2026-09-11',done:true,mealSlot:'dinner',servings:6});
 const frozen=meal({due:'2026-09-16',mealSlot:'lunch',servings:1,leftoverSourceId:'batch'});
 const fridge=meal({due:'2026-09-15',mealSlot:'lunch',servings:1,leftoverSourceId:'batch'});
 await local(page,{meals:[batch,fridge,frozen]});
 const todo=page.locator('.today-todo');
 await expect(todo.locator('.todo-thaw strong')).toHaveText('Thaw tomorrow’s lunch');
 await expect(todo.locator('.todo-thaw small')).toHaveText(`Move the ${recipes[2].name} from the freezer to the fridge tonight.`);
 // Today's portion names the meal it came from.
 await expect(page.locator('.timeline-meal',{hasText:'From Friday’s dinner'})).toHaveCount(1);
 // The Workouts card's line is plain card text, without the Workouts page's surface.
 await expect(page.locator('#homeWorkoutSummary .workout-next')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
});

test('The Calendar’s Tasks button counts tasks due today or overdue',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await local(page,{tasks:[
  {id:'late',kind:'tasks',name:'Pay rent',due:'2026-09-14',done:false},
  {id:'now',kind:'tasks',name:'Water the plants',due:day,done:false},
  {id:'later',kind:'tasks',name:'Book flights',due:'2026-09-20',done:false},
  {id:'done',kind:'tasks',name:'Old chore',due:'2026-09-13',done:true}]});
 await go(page,'Calendar');
 const toggle=page.locator('#tasksToggle');
 await expect(toggle.locator('#tasksDue')).toHaveText('2 due');
 await expect(toggle).toHaveAccessibleName('Tasks 2 due');
 await toggle.click();
 // On a phone the tasks replace the calendar, so its date, view and search controls step aside.
 for(const id of ['#viewSelect','#todayBtn','#searchInput','#periodTitle'])await expect(page.locator(id)).toBeHidden();
 await expect(toggle).toBeVisible();await expect(page.getByRole('heading',{name:'Tasks & chores'})).toBeInViewport();
 await page.getByRole('checkbox',{name:'Complete Pay rent'}).click();
 await expect(toggle.locator('#tasksDue')).toHaveText('1 due');
 await page.getByRole('checkbox',{name:'Complete Water the plants'}).click();
 await expect(toggle.locator('#tasksDue')).toBeHidden();
 await expect(toggle).toHaveAccessibleName('Tasks');
 await toggle.click();
 for(const id of ['#viewSelect','#todayBtn','#searchInput','#periodTitle'])await expect(page.locator(id)).toBeVisible();
});

test('Home’s plan names a meal’s slot once; Meals → Today keeps it with the status',async({page})=>{
 await local(page,{meals:[meal({slot:'dinner'})]});
 await go(page,'Home');
 const item=page.locator('.timeline-meal').first();
 await expect(item.locator('.timeline-time')).toHaveText('Dinner');
 await expect(item.locator('.meal-stage')).toHaveText('Planned');
 await go(page,'Meals');
 await expect(page.locator('#todayMealList .meal-stage').first()).toHaveText('Dinner · Planned');
});

test('Clear completed tasks shows only when a task is done, and counts them in words',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await local(page,{tasks:[{id:'a',kind:'tasks',name:'Pay rent',due:day,done:false},{id:'b',kind:'tasks',name:'Water the plants',due:day,done:false}]});
 await go(page,'Calendar');
 await page.locator('#tasksToggle').click();
 const clear=page.locator('#clearTasks');
 await expect(clear).toBeHidden();
 await page.getByRole('checkbox',{name:'Complete Pay rent'}).click();
 await page.getByRole('checkbox',{name:'Complete Water the plants'}).click();
 await expect(clear).toBeVisible();
 let question='';
 page.once('dialog',dialog=>{question=dialog.message();dialog.accept();});
 await clear.click();
 await expect(clear).toBeHidden();
 expect(question).toBe('Remove 2 completed tasks?');
 await expect(page.locator('#taskList')).not.toContainText('Pay rent');
});
