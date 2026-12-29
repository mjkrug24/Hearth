import {test,expect} from '@playwright/test';
import {showList} from './navigation.js';
import {recipes} from '../recipes.js';

test('Print buttons print the week plan and the shopping list in a clean layout',async({page})=>{
 const meal=(due,index)=>({id:crypto.randomUUID(),kind:'meals',name:recipes[index].name,recipeId:recipes[index].id,recipeSnapshot:recipes[index],servings:2,due,done:false,mealSlot:'dinner'});
 const home={meals:[meal('2026-09-14',0),meal('2026-09-17',1)],groceries:[{id:crypto.randomUUID(),kind:'groceries',name:'Eggs',amount:12,unit:'each'}],pantry:[]};
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(home=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify(home));window.printed=0;window.print=()=>{window.printed++;};},home);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.click('#mealTab-week');
 await page.getByRole('button',{name:'Print this week’s meals'}).click();
 expect(await page.evaluate(()=>window.printed)).toBe(1);

 // On a phone the week shows one day at a time; on paper it lists every day.
 await expect(page.locator('#mealWeekGrid .meal-day:visible')).toHaveCount(1);
 await page.emulateMedia({media:'print'});
 await expect(page.locator('#mealWeekGrid .meal-day:visible')).toHaveCount(7);
 await expect(page.locator('.topbar')).toBeHidden();
 await expect(page.locator('.app-tabs').first()).toBeHidden();
 await expect(page.locator('#mealWeekGrid [data-start-meal]').first()).toBeHidden();
 await expect(page.locator('#mealWeekGrid')).toContainText(recipes[1].name);
 await page.emulateMedia({media:'screen'});

 await page.locator('[data-nav=lists]').click();
 await showList(page,'list');
 await page.locator('#groceryMenu summary').click();
 await page.getByRole('button',{name:'Print the shopping list'}).click();
 expect(await page.evaluate(()=>window.printed)).toBe(2);
 await page.emulateMedia({media:'print'});
 await expect(page.locator('#groceryForm')).toBeHidden();
 await expect(page.locator('#activeGroceries')).toContainText('Eggs');
 await expect(page.locator('#activeGroceries [data-check]').first()).toBeVisible();
});

test('Print recipe prints only the recipe, scaled to the chosen servings',async({page})=>{
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');window.printed=0;window.print=()=>{window.printed++;};});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.click('#mealTab-recipes');
 const recipe=recipes[0];
 await page.locator(`[data-recipe="${recipe.id}"]`).first().click();
 await page.locator('#recipeServings').fill(String(recipe.servings*2));
 await page.locator('#recipeOptions summary').click();
 await page.getByRole('button',{name:'Print recipe'}).click();
 expect(await page.evaluate(()=>window.printed)).toBe(1);
 const area=page.locator('#printArea');
 await expect(area).toBeHidden();
 await page.emulateMedia({media:'print'});
 await expect(area).toBeVisible();
 await expect(area.getByRole('heading',{level:1})).toHaveText(recipe.name);
 await expect(area.locator('.print-recipe-meta')).toContainText(`${recipe.servings*2} servings`);
 await expect(area.locator('ul li')).toHaveCount(recipe.portions.length);
 await expect(area.locator('ol li')).toHaveCount(recipe.steps.length);
 await expect(area).toContainText(`Directions describe the original ${recipe.servings} servings.`);
 await expect(page.locator('#recipeDialog')).toBeHidden();
 await expect(page.locator('main')).toBeHidden();
 await page.evaluate(()=>dispatchEvent(new Event('afterprint')));
 await expect(area).toHaveCount(0);
});
