import {test,expect} from '@playwright/test';

test('Recipe links open an editable preview and save only after review',async({page})=>{
 const source='https://recipes.example.org/bean-soup';
 const fixture={
  sourceUrl:source,
  recipe:{
   name:'Bean soup',minutes:45,servings:4,
   portions:[{name:'beans',amount:2,unit:'cup'},{name:'salt',amount:'',unit:'each'}],
   steps:['Put the beans in a pot.','Simmer until tender.']
  },
  warnings:['Enter amounts for the ingredients with blank quantities.']
 };
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.route('**/api/recipe-import',route=>{
  const url=route.request().postDataJSON()?.url;
  if(url!==source)return route.fulfill({status:422,json:{error:'No complete recipe was found on this page.'}});
  return route.fulfill({json:fixture});
 });
 await page.goto('/');
 await page.locator('[data-app=meals]').click();
 await page.locator('#mealTab-recipes').click();
 await page.locator('#importRecipeBtn').click();
 const url=page.locator('#recipeImportUrl');
 await url.fill('https://recipes.example.org/');
 await page.locator('#previewRecipeImport').click();
 await expect(page.locator('#recipeImportError')).toContainText('No complete recipe');
 await expect(url).toHaveValue('https://recipes.example.org/');
 await url.fill(source);
 await page.locator('#previewRecipeImport').click();
 await expect(page.locator('#recipeImportDialog')).toBeHidden();
 const preview=page.locator('#customRecipeDialog');
 await expect(preview).toBeVisible();
 await expect(page.locator('#customRecipeName')).toHaveValue('Bean soup');
 await expect(page.locator('#customRecipeServings')).toHaveValue('4');
 await expect(page.locator('#customRecipeMinutes')).toHaveValue('45');
 await expect(page.locator('#customRecipeSteps')).toHaveValue('Put the beans in a pot.\nSimmer until tender.');
 await expect(page.locator('#customRecipeImportReview')).toContainText('blank quantities');
 const ingredient=preview.locator('.ingredient-row');
 await expect(ingredient.first().locator('.ing-unit')).toHaveValue('cup');
 await expect(ingredient.last().locator('.ing-amount')).toHaveValue('');
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')||'{}').recipes||[]);
 expect(await saved()).toHaveLength(0);
 await page.locator('#saveCustomRecipeBtn').click();
 await expect(preview).toBeVisible();
 expect(await saved()).toHaveLength(0);
 await ingredient.last().locator('.ing-amount').fill('0.5');
 await ingredient.last().locator('.ing-unit').selectOption('tsp');
 await page.locator('#customRecipeName').fill('My bean soup');
 await page.locator('#saveCustomRecipeBtn').click();
 await expect(preview).toBeHidden();
 expect(await saved()).toMatchObject([{name:'My bean soup',sourceUrl:source,servings:4,minutes:45,
  portions:[{name:'beans',amount:2,unit:'cup'},{name:'salt',amount:0.5,unit:'tsp'}]}]);
 await page.locator('#recipeList').getByRole('button',{name:/My bean soup/}).click();
 await expect(page.locator('#recipeDialog').getByRole('link',{name:'Original recipe'})).toHaveAttribute('href',source);
});
