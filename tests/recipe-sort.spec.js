import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {macroCalories} from '../nutrition.js';

const order=(by)=>[...recipes].sort((a,b)=>by(a,b)||a.name.localeCompare(b.name)).map(recipe=>recipe.id);

test('Recipes can be sorted by protein, calories or cooking time, in the list and the picker',async({page})=>{
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.click('#mealTab-recipes');
 const ids=()=>page.locator('#recipeList [data-recipe]').evaluateAll(cards=>cards.map(card=>card.dataset.recipe));
 const sort=page.getByRole('combobox',{name:'Sort recipes'});
 await sort.selectOption({label:'Most protein'});
 await expect.poll(ids).toEqual(order((a,b)=>b.macros.protein-a.macros.protein));
 await sort.selectOption({label:'Fewest calories'});
 await expect.poll(ids).toEqual(order((a,b)=>macroCalories(a.macros)-macroCalories(b.macros)));
 await sort.selectOption({label:'Quickest'});
 await expect.poll(ids).toEqual(order((a,b)=>a.minutes-b.minutes));

 // The planning picker has its own sort.
 await page.click('#mealTab-week');
 await page.locator('[data-plan-day]').first().click();
 const picker=page.getByRole('dialog');
 await picker.getByRole('combobox',{name:'Sort recipes'}).selectOption({label:'Most protein'});
 await expect.poll(()=>page.locator('#pickerRecipes [data-pick]').evaluateAll(cards=>cards.map(card=>card.dataset.pick))).toEqual(order((a,b)=>b.macros.protein-a.macros.protein));
});

test('On a phone, the recipe filters fit one row in Recipes and the meal picker',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.click('#mealTab-recipes');
 const rowCount=labels=>labels.evaluateAll(all=>new Set(all.map(label=>Math.round(label.getBoundingClientRect().top))).size);
 const filters=page.locator('.recipe-filters').first();
 await expect(filters.getByLabel('Can make now')).toBeVisible();
 expect(await rowCount(filters.locator('label.check'))).toBe(1);
 await page.click('#mealTab-week');
 await page.locator('#mealWeekGrid .meal-day.selected-day [data-plan-day]').click();
 const picker=page.locator('#pickerFilters label.check');
 await expect(picker).toHaveCount(3);
 expect(await rowCount(picker)).toBe(1);
});
