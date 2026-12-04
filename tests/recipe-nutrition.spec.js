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
