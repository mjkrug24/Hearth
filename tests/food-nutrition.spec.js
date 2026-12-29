import {test,expect} from '@playwright/test';
import {openApp,openList} from './navigation.js';

async function setup(page){
 await page.setViewportSize({width:1280,height:900});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({pantry:[{id:'p1',kind:'pantry',name:'Chicken breast',amount:2,unit:'lb'}]}));});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
}
test('Logging a basic food asks how much and fills its calories and macros',async({page})=>{
 await setup(page);await openApp(page,'meals');await page.locator('#macroLogShortcut').click();
 const name=page.locator('#macroManualName'),portion=page.locator('#macroPortion');
 await expect(portion).toBeHidden();
 await name.fill('Chicken breast');await expect(portion).toBeVisible();
 await page.fill('#macroPortionAmount','6');await page.selectOption('#macroPortionUnit','oz');
 await expect(page.locator('#macroManualCalories')).toHaveValue('204');await expect(page.locator('#macroManualProtein')).toHaveValue('38.3');
 await expect(page.locator('#macroManualHint')).toContainText('USDA 05062');
 await name.fill('Leftover casserole');await expect(portion).toBeHidden();await expect(page.locator('#macroManualProtein')).toHaveValue('');
 await name.fill('Bananas');await page.locator('.macro-manual-save').click();
 await expect(page.locator('#macroLogList')).toContainText('Bananas (1 each)');await expect(page.locator('#macroLogList')).toContainText('105 kcal');
 await expect(portion).toBeHidden();
 // Your own numbers replace the built-in ones, amount included.
 await name.fill('Bananas');await expect(portion).toBeVisible();await page.fill('#macroManualProtein','2');
 await expect(portion).toBeHidden();await expect(page.locator('#macroManualCalories')).toHaveValue('');await expect(page.locator('#macroManualSource')).toHaveValue('entered');
});
test('Pantry and recipe editors show built-in values without a label',async({page})=>{
 await setup(page);await openList(page,'shopping');
 const row=page.locator('#pantryList .list-row');
 await row.locator('.item-open').click();
 await expect(page.locator('#itemDialog [data-pantry-nutrition-status]')).toContainText('built in: 544 kcal per lb');
 await page.locator('#itemActions').getByRole('button',{name:'Log eaten'}).click();
 await expect(page.locator('#itemDialog')).toBeHidden();await expect(page.locator('#pantryLogDialog')).toBeVisible();
 await page.keyboard.press('Escape');await expect(row.locator('.item-open')).toBeFocused();
 await page.fill('#pantryForm [name=name]','Spinach');await page.selectOption('#pantryForm [name=unit]','cup');
 await expect(page.locator('#pantryForm [data-pantry-nutrition-status]')).toContainText('built in: 7 kcal per cup');
 await openApp(page,'meals');await page.locator('[data-meal-view=recipes]').click();await page.click('#addRecipeBtn');
 const ingredient=page.locator('.ingredient-row').first();
 await ingredient.locator('.ing-name').fill('chicken breast');await ingredient.locator('.ing-amount').fill('1');await ingredient.locator('.ing-unit').selectOption('lb');
 await expect(ingredient.locator('.ingredient-nutrition summary')).toHaveText('Nutrition built in');
 await expect(page.locator('#ingredientNutritionPreview')).toContainText('Per serving: 272 kcal');
 await expect(page.locator('#ingredientNutritionPreview')).not.toContainText('not counting');
 // An ingredient Hearth doesn't know leaves an estimate that names it.
 await page.click('#addIngredientRowBtn');const second=page.locator('.ingredient-row').last();
 await second.locator('.ing-name').fill('Mystery sauce');await second.locator('.ing-amount').fill('1');
 await expect(page.locator('#ingredientNutritionPreview')).toContainText('not counting Mystery sauce');
});
