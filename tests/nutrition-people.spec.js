import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';

const recipe=recipes[0],day='2026-12-14';
const macros={protein:10,carbs:20,fat:5};
async function setup(page,{people=['Emilee'],home={},logs=[]}={}){
 await page.setViewportSize({width:1440,height:1000});
 await page.clock.install({time:new Date(day+'T18:00:00Z')});
 await page.addInitScript(({people,home,logs})=>{
  if(localStorage.getItem('hearth-guest'))return;
  localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-settings',JSON.stringify({people}));
  localStorage.setItem('hearth-home',JSON.stringify(home));localStorage.setItem('hearth-macro-logs-device',JSON.stringify(logs));
 },{people,home,logs});
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.goto('/');await page.locator('[data-app=meals]').click();
}
const stored=(page,key)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
const column=(page,name)=>page.locator('.macro-person').filter({has:page.getByRole('heading',{name,exact:true})});
const pick=(field,name)=>field.locator('label',{hasText:name}).click();
async function fillFood(page,name){
 await page.locator('#macroManualName').fill(name);
 for(const [part,value] of [['Protein',10],['Carbs',20],['Fat',5]])await page.locator('#macroManual'+part).fill(String(value));
}

test('Each person has a column, and food goes to whoever ate it',async({page})=>{
 await setup(page);
 await expect(page.locator('.macro-person h3')).toHaveText(['Me','Emilee']);
 await column(page,'Emilee').getByRole('button',{name:'Log food for Emilee'}).click();
 const who=page.locator('#macroManualWho');
 await expect(who.getByRole('checkbox',{name:'Emilee'})).toBeChecked();await expect(who.getByRole('checkbox',{name:'Me'})).not.toBeChecked();
 await fillFood(page,'Trail mix');await page.locator('.macro-manual-save').click();
 await expect(page.locator('#toast')).toContainText('Added to food log for Emilee.');
 await expect(column(page,'Emilee')).toContainText('Trail mix');await expect(column(page,'Me')).not.toContainText('Trail mix');
 // This device stays with Emilee; both can be picked for something shared.
 await expect(who.getByRole('checkbox',{name:'Emilee'})).toBeChecked();
 await pick(who,'Me');await expect(who).toContainText('Each person gets this amount.');
 await fillFood(page,'Popcorn');await page.locator('.macro-manual-save').click();
 for(const name of ['Me','Emilee'])await expect(column(page,name)).toContainText('Popcorn');
 // Undo takes the shared food off both.
 await page.locator('#toast .toast-action').click();
 await expect(page.locator('.macro-people')).not.toContainText('Popcorn');
 // Someone has to have eaten it.
 await pick(who,'Emilee');await fillFood(page,'Nobody food');await page.locator('.macro-manual-save').click();
 await expect(page.locator('#macroManualError')).toHaveText('Choose who ate this.');
 expect((await stored(page,'hearth-macro-logs-device')).map(row=>[row.name,row.person])).toEqual([['Trail mix','Emilee']]);
});

test('Targets and body weight are separate, and Home shows both people',async({page})=>{
 await setup(page,{logs:[{id:'a',date:day,name:'Toast',macros,servings:1,createdAt:day+'T12:00:00Z'},{id:'b',date:day,name:'Soup',macros,servings:1,person:'Emilee',createdAt:day+'T12:00:00Z'}]});
 const tabs=page.locator('#macroPersonTabs');
 for(const [name,protein,weight] of [['Me',180,200],['Emilee',120,140]]){
  await tabs.getByRole('button',{name}).click();
  if(!await page.locator('#macroTargetsDetails').evaluate(node=>node.open))await page.locator('#macroTargetsDetails summary').click();
  for(const [part,value] of [['Protein',protein],['Carbs',200],['Fat',60]])await page.locator('#macroTarget'+part).fill(String(value));
  await page.getByRole('button',{name:'Save targets'}).click();
  await page.locator('#bodyWeightInput').fill(String(weight));await page.locator('#bodyWeightSave').click();
 }
 await expect(column(page,'Me')).toContainText('of 180 g');await expect(column(page,'Emilee')).toContainText('of 120 g');
 await expect(page.locator('#bodyWeightTrend')).toContainText('140 lb');
 await tabs.getByRole('button',{name:'Me'}).click();await expect(page.locator('#bodyWeightTrend')).toContainText('200 lb');
 await expect(page.locator('#macroTargetProtein')).toHaveValue('180');
 expect(await stored(page,'hearth-macro-targets-device')).toMatchObject({protein:180});
 expect((await stored(page,'hearth-people-targets-device')).Emilee).toMatchObject({protein:120});
 await page.locator('[data-app=home]').click();
 await expect(page.locator('#homeMacroSummary h3')).toHaveText(['Me','Emilee']);
 // The same rings as the food log, calories largest; Shopping sits under To do.
 const rings=page.locator('#homeMacroSummary section').first().locator('.macro-ring');
 await expect(rings).toHaveCount(4);await expect(rings.nth(1)).toHaveAttribute('aria-label','Protein: 10 of 180 g, 170 left');
 expect((await rings.first().boundingBox()).width).toBeGreaterThan((await rings.nth(1).boundingBox()).width*1.4);
 const todo=await page.locator('.today-todo').boundingBox(),shopping=await page.locator('.today-shopping').boundingBox();
 expect(Math.round(shopping.x)).toBe(Math.round(todo.x));expect(shopping.y).toBeGreaterThan(todo.y+todo.height);
});

test('A cooked meal records who ate it, and an entry can move to someone else',async({page})=>{
 await setup(page,{home:{meals:[{id:'m',kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:2,due:day,done:true}]}});
 await page.locator('[data-eaten-meal]').first().click();
 await pick(page.locator('#macroEntryWho'),'Emilee');await page.locator('#macroEntrySave').click();
 await expect(page.locator('.meal-eaten').first()).toHaveText('Eaten by Me (1 serving), Emilee (1 serving)');
 await column(page,'Me').locator('[data-edit-macro]').click();
 await expect(page.locator('#macroEntryWho').getByRole('radio',{name:'Me'})).toBeChecked();
 await pick(page.locator('#macroEntryWho'),'Emilee');await page.locator('#macroEntrySave').click();
 await expect(column(page,'Emilee').locator('.macro-log-row')).toHaveCount(2);await expect(column(page,'Me').locator('.macro-log-row')).toHaveCount(0);
});

test('Food shared from the pantry is taken off once for each person',async({page})=>{
 await setup(page,{home:{pantry:[{id:'e',kind:'pantry',name:'Eggs',amount:12,unit:'each'}]}});
 await page.locator('[data-nav=lists]').click();await page.locator('[data-edit-item=e]').first().click();await page.locator('[data-log-pantry=e]').click();
 const dialog=page.locator('#pantryLogDialog');
 await pick(dialog.locator('#pantryLogWho'),'Emilee');await dialog.locator('#pantryLogAmount').fill('2');await dialog.locator('#pantryLogDeduct').check();await dialog.locator('#savePantryLog').click();
 await expect(dialog).toBeHidden();
 expect((await stored(page,'hearth-home')).pantry[0].amount).toBe(8);
 expect((await stored(page,'hearth-macro-logs-device')).map(row=>row.person||'')).toEqual(['','Emilee']);
});

test('People are managed in Settings, and one person alone sees no extra choices',async({page})=>{
 await setup(page,{people:[],logs:[{id:'b',date:day,name:'Soup',macros,servings:1,person:'Emilee',createdAt:day+'T12:00:00Z'}]});
 await expect(page.locator('.macro-person')).toHaveCount(0);await expect(page.locator('#macroManualWho')).toBeHidden();await expect(page.locator('#macroPersonTabs')).toBeHidden();
 await page.locator('#settingsBtn').click();
 await page.getByLabel('Name of a person to add').fill('Emilee');await page.keyboard.press('Enter');
 await expect(page.locator('#peopleList li span')).toHaveText(['Me','Emilee']);
 // Her earlier food comes back with her name.
 await expect(column(page,'Emilee')).toContainText('Soup');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Remove Emilee'}).click();
 await expect(page.locator('#peopleList li')).toHaveCount(1);await expect(page.locator('.macro-person')).toHaveCount(0);
 expect(await stored(page,'hearth-macro-logs-device')).toHaveLength(1);
});

test('Recipes show how a serving would affect each person picked',async({page})=>{
 await page.addInitScript(()=>{
  if(localStorage.getItem('hearth-guest'))return;
  localStorage.setItem('hearth-macro-targets-device',JSON.stringify({protein:180,carbs:200,fat:70}));
  localStorage.setItem('hearth-people-targets-device',JSON.stringify({Emilee:{protein:12,carbs:150,fat:50}}));
 });
 await setup(page,{people:['Emilee','Ellie']});await page.locator('#mealTab-recipes').click();
 const panel=page.locator('#recipesPanel'),who=page.locator('#recipeFor'),card=panel.locator(`[data-recipe="${recipe.id}"]`),effects=card.locator('.serving-rings');
 await expect(panel.getByText('Meals for your macros')).toHaveCount(0);
 await expect(who.getByRole('checkbox',{name:'Me',exact:true})).toBeChecked();await expect(effects).toHaveCount(1);
 await pick(who,'Emilee');
 await expect(effects).toHaveCount(2);
 await expect(effects.nth(0)).toHaveAttribute('aria-label',new RegExp(`Me after a serving: .*${Math.round(180-recipe.macros.protein)} g protein`));await expect(effects.nth(0).locator('.serving-ring')).toHaveCount(4);
 await expect(effects.nth(1)).toHaveAttribute('aria-label',new RegExp(`Emilee after a serving: .*${Math.round(recipe.macros.protein-12)} g protein.* over`));
 await expect(effects.nth(1).locator('.serving-ring').nth(1)).toContainText(`${Math.round(recipe.macros.protein-12)} g over`);
 await expect(page.locator('#recipeRecommendationHint')).toContainText('Me and Emilee');
 await expect(who.getByRole('checkbox',{name:'Emilee'})).toBeFocused();
 // The choice stays on this device, and the food log keeps its own person.
 await page.reload();await page.locator('[data-app=meals]').click();await page.locator('#mealTab-recipes').click();
 await expect(effects).toHaveCount(2);
 // Someone without targets is named, with a way to set them.
 await pick(who,'Ellie');await expect(effects).toHaveCount(2);
 await expect(page.locator('#recipeRecommendationHint')).toContainText('Ellie has no macro targets yet.');
 for(const name of ['Me','Emilee','Ellie'])await pick(who,name);
 await expect(effects).toHaveCount(1);await expect(card.locator('.ring-fill')).toHaveCount(0);await expect(page.locator('#recipeRecommendationHint')).toContainText('Pick who is eating');
 await pick(who,'Ellie');await page.locator('#recipeSetTargets').click();
 await expect(page.locator('#macroPersonTabs').getByRole('button',{name:'Ellie'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#macroTargetProtein')).toBeFocused();
});

test('Home shares planned meals out: one per slot each, and none for someone without targets',async({page})=>{
 const plan=(id,mealSlot,servings,calories)=>({id,kind:'meals',name:id,recipeId:recipe.id,recipeSnapshot:{...recipe,name:id,macros:{protein:10,carbs:10,fat:10,calories}},servings,due:day,mealSlot,done:false});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-macro-targets-device',JSON.stringify({protein:140,carbs:110,fat:70}));
  localStorage.setItem('hearth-people-targets-device',JSON.stringify({Emilee:{protein:140,carbs:140,fat:40}}));
 });
 await setup(page,{people:['Emilee','Ellie'],home:{meals:[plan('sandwich','lunch',1,400),plan('salmon','lunch',2,600),plan('pasta','dinner',2,500)]}});
 await page.locator('[data-app=home]').first().click();
 const people=page.locator('#homeMacroSummary .summary-people>section');await expect(people).toHaveCount(3);
 await expect(people.nth(0)).toContainText('1,100 kcal still planned');await expect(people.nth(1)).toContainText('1,100 kcal still planned');
 await expect(people.nth(2)).not.toContainText('still planned');
});
