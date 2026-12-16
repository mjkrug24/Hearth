import {test,expect} from '@playwright/test';

test('ingredient nutrition calculates from a label, then flags a changed incompatible unit',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.route('https://commons.wikimedia.org/w/api.php?*',route=>route.fulfill({json:{}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').click();
 await page.click('#mealTab-recipes');
 await page.click('#addRecipeBtn');
 await page.fill('#customRecipeName','Cooked oats');
 await page.locator('#customRecipeName').press('Tab');
 await expect(page.locator('#recipePictureStatus')).toContainText('No matching pictures');
 await page.locator('.remove-ing-btn').last().click();
 const ingredient=page.locator('.ingredient-row');
 await ingredient.locator('.ing-name').fill('oats');
 await ingredient.locator('.ing-amount').fill('100');
 await ingredient.locator('.ing-unit').selectOption('g');
 await ingredient.locator('summary').click();
 await ingredient.locator('[data-ingredient-basis]').fill('50');
 for(const [name,amount] of [['protein','7'],['carbs','33'],['fat','4'],['calories','190']]){
  await ingredient.locator(`[data-ingredient-macro=${name}]`).fill(amount);
 }
 await page.fill('#customRecipeSteps','Cook in water.');
 await expect(page.locator('#ingredientNutritionPreview')).toContainText('190 kcal');
 await page.click('#saveCustomRecipeBtn');
 await expect(page.locator('#customRecipeDialog')).toBeHidden();
 const getRecipe=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).recipes[0]);
 const saved=await getRecipe();
 expect(saved).toMatchObject({macroSource:'ingredients',macros:{protein:7,carbs:33,fat:4,calories:190}});
 await page.locator(`#recipeList [data-recipe="${saved.id}"]`).click();
 await page.locator('#recipeOptions summary').click();
 await page.click('#editRecipeBtn');
 await expect(page.locator('#customRecipeProtein')).toHaveValue('');
 await expect(page.locator('#ingredientNutritionPreview')).toContainText('190 kcal');
 await ingredient.locator('.ing-unit').selectOption('cup');
 await expect(page.locator('#ingredientNutritionPreview')).toContainText('cup and g need matching units');
 await page.click('#saveCustomRecipeBtn');
 await expect(page.locator('#customRecipeDialog')).toBeHidden();
 expect(await getRecipe()).toMatchObject({macroSource:'review',macros:null,portions:[{unit:'cup',nutrition:{unit:'g'}}]});
});

test('On a phone, each recipe ingredient takes two lines with remove in the corner',async({page})=>{
 await page.setViewportSize({width:360,height:740});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.click('#mealTab-recipes');
 await page.click('#addRecipeBtn');
 const rows=page.locator('#customRecipeDialog .ingredient-row');
 await expect(rows).toHaveCount(2);
 const geometry=await rows.first().evaluate(row=>{const box=selector=>row.querySelector(selector).getBoundingClientRect();return {amount:box('.ing-amount'),unit:box('.ing-unit'),remove:box('.remove-ing-btn'),name:box('.ing-name'),row:row.getBoundingClientRect()};});
 // Remove shares the amount line, at the right, without covering the unit; the name keeps room.
 expect(Math.abs(geometry.remove.top-geometry.amount.top)).toBeLessThan(4);
 expect(geometry.remove.left).toBeGreaterThan(geometry.unit.right);
 expect(geometry.remove.right).toBeLessThanOrEqual(geometry.row.right+1);
 expect(geometry.remove.width).toBeGreaterThanOrEqual(44);
 expect(geometry.remove.bottom).toBeLessThanOrEqual(geometry.name.top+1);
 await expect(page.locator('#customRecipeCalories')).toHaveAttribute('placeholder','Auto');
 await rows.first().getByRole('button',{name:'Remove ingredient'}).click();
 await expect(rows).toHaveCount(1);
});
