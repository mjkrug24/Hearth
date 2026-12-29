import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openList} from './navigation.js';

const recipe=recipes[0];
const meal={id:'meal-1',kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:recipe.servings,due:'2026-12-15',done:false};
const grocery=(id,name,done=false)=>({id,kind:'groceries',name,amount:1,unit:'each',done});
const pantry=(id,name)=>({id,kind:'pantry',name,amount:2,unit:'each',done:false});
const saved=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
const names=async(page,kind)=>((await saved(page))[kind]||[]).map(item=>item.name).sort();

async function setup(page,home){
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.addInitScript(data=>{
  localStorage.setItem('hearth-guest','1');
  if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify(data));
 },home);
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.goto('/');
}
function answer(page,accept){
 const asked={};
 page.once('dialog',dialog=>{asked.message=dialog.message();return accept?dialog.accept():dialog.dismiss();});
 return asked;
}

test('Clearing the shopping list asks first, stays clear of planned meals, and can be undone',async({page})=>{
 await setup(page,{groceries:[grocery('a','Napkins'),grocery('b','Bananas',true)],pantry:[pantry('c','Salsa')],meals:[meal]});
 await openList(page,'shopping');
 await expect.poll(async()=>(await names(page,'groceries')).length).toBeGreaterThan(2);
 const before=await names(page,'groceries'),clear=page.locator('#clearShoppingList');
 const declined=answer(page,false);
 await clear.click();
 expect(declined.message).toBe(`Clear the whole shopping list? This removes all ${before.length} items in it. Checked items will not go to the pantry. Ingredients for meals already planned will not be added back.`);
 expect(await names(page,'groceries')).toEqual(before);
 answer(page,true);
 await clear.click();
 await expect(page.locator('#toast')).toContainText('Shopping list cleared.');
 await expect(clear).toBeHidden();
 await page.reload();
 await page.clock.runFor(2000);
 expect(await names(page,'groceries')).toEqual([]);
 expect(await names(page,'pantry')).toEqual(['Salsa']);
 expect((await saved(page)).meals).toHaveLength(1);
});

test('Undo puts a cleared shopping list back',async({page})=>{
 await setup(page,{groceries:[grocery('a','Napkins'),grocery('b','Bananas')],meals:[meal]});
 await openList(page,'shopping');
 await expect.poll(async()=>(await names(page,'groceries')).length).toBeGreaterThan(2);
 const before=await names(page,'groceries');
 answer(page,true);
 await page.locator('#clearShoppingList').click();
 await expect(page.locator('#clearShoppingList')).toBeHidden();
 await page.locator('#toast .toast-action').click();
 await expect(page.locator('#clearShoppingList')).toBeVisible();
 expect(await names(page,'groceries')).toEqual(before);
});

test('Clearing the pantry asks first and leaves the shopping list alone',async({page})=>{
 await setup(page,{groceries:[grocery('a','Napkins')],pantry:[pantry('b','Rice'),pantry('c','Salsa')]});
 await openList(page,'pantry');
 await page.locator('#pantrySearch').fill('rice');
 const asked=answer(page,true);
 await page.locator('#clearPantry').click();
 await expect(page.locator('#toast')).toContainText('Pantry cleared.');
 // The question counts everything, not just what the search shows.
 expect(asked.message).toBe('Clear the whole pantry? This removes all 2 items in it.');
 expect(await names(page,'pantry')).toEqual([]);
 expect(await names(page,'groceries')).toEqual(['Napkins']);
 await expect(page.locator('#clearPantry')).toBeHidden();
});

test('A recipe opens wide on a wide screen with its ingredients beside the method',async({page})=>{
 await page.setViewportSize({width:1920,height:1080});
 await setup(page,{meals:[{...meal,due:'2026-12-14'}]});
 await page.locator('[data-app=meals]').click();
 await page.locator('[data-planned-meal]:visible').first().click();
 const box=await page.locator('#recipeDialog').boundingBox();
 expect(box.width).toBeGreaterThan(box.height);
 expect(box.width).toBeGreaterThan(1100);
 const [ingredients,method]=await page.locator('.recipe-columns>section').all();
 expect((await method.boundingBox()).x).toBeGreaterThan((await ingredients.boundingBox()).x+100);
 // A phone keeps one column, with the method closed until asked for.
 await page.locator('#recipeDialog [data-close]').click();
 await page.setViewportSize({width:390,height:844});
 await page.locator('[data-planned-meal]:visible').first().click();
 await expect(page.locator('#recipeMethod')).not.toHaveAttribute('open');
});
