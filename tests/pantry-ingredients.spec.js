import {test,expect} from '@playwright/test';
import {openList} from './navigation.js';

test.use({serviceWorkers:'block'});
const bread='Whole wheat bread';
async function startTransfer(page,quantity=1){
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(({bread,quantity})=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({groceries:[{id:'bread-purchase',kind:'groceries',name:bread,amount:quantity,unit:'loaf',done:true}]}));
 },{bread,quantity});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await openList(page,'shopping');
 await page.locator('#transferPurchased').click();
 const dialog=page.locator('#previewDialog');
 await expect(dialog.getByLabel(`${bread} unit`)).toHaveValue('slice');
 await expect(dialog.getByLabel(`${bread} quantity`)).toHaveValue('');
 await dialog.locator('.pantry-nutrition summary').first().click();
 return dialog;
}

async function labelPhoto(page){
 const photo=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=1120;canvas.height=720;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1120,720);ctx.fillStyle='#000';ctx.font='42px Arial';
  const lines=['Nutrition Facts','16 servings per container','Serving size 1 slice (28 g)','Calories 70','Total Fat 1 g','Total Carbohydrate 13 g','Protein 3 g'];
  lines.forEach((line,index)=>ctx.fillText(line,40,75+index*82));
  return canvas.toDataURL('image/png').split(',')[1];
 });
 return {name:'nutrition-label.png',mimeType:'image/png',buffer:Buffer.from(photo,'base64')};
}

test('Upload a nutrition label at put-away and use the saved serving size in a recipe',async({page})=>{
 const dialog=await startTransfer(page,2);
 const upload=dialog.getByLabel('Upload label photo',{exact:true});
 await expect(upload).not.toHaveAttribute('capture',/./);
 await expect(upload).toHaveAttribute('accept','image/*');
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),dialog.getByText('Upload label photo',{exact:true}).click()]);
 await chooser.setFiles(await labelPhoto(page));
 await expect(dialog.locator('[data-label-macro=calories]')).toHaveValue('70',{timeout:20000});
 await expect(dialog.getByLabel(`${bread} quantity`)).toHaveValue('32');
 await dialog.locator('#confirmPreview').click();
 await expect(dialog).toBeHidden();
 await page.locator('[data-app=meals]').click();
 await page.locator('#mealTab-recipes').click();
 await page.locator('#addRecipeBtn').click();
 const recipe=page.locator('#customRecipeDialog'),row=recipe.locator('.ingredient-row').first();
 await recipe.locator('#customRecipeName').fill('Toast');
 await recipe.locator('#customRecipeServings').fill('1');
 await recipe.locator('.remove-ing-btn').last().click();
 const name=row.getByRole('combobox',{name:'Ingredient name'});
 await name.fill('whole wh');
 await expect(row.getByRole('option',{name:/Whole wheat bread.*32 slice in pantry/})).toBeVisible();
 await name.press('ArrowDown');await name.press('Enter');
 await expect(name).toHaveValue(bread);
 await expect(row.getByLabel('Ingredient unit')).toHaveValue('slice');
 await row.getByLabel('Ingredient unit').selectOption('g');
 await row.getByLabel('Ingredient amount').fill('56');
 await expect(recipe.locator('#ingredientNutritionPreview')).toContainText('140 kcal');
 await recipe.locator('#customRecipeSteps').fill('Toast the bread.');
 await recipe.locator('#saveCustomRecipeBtn').click();
 await expect(recipe).toBeHidden();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 expect(saved.pantry[0]).toMatchObject({amount:32,unit:'slice',nutrition:{amount:1,unit:'slice'}});
 expect(saved.recipes[0].macros).toMatchObject({calories:140,protein:6,carbs:26,fat:2});
});

test('Uploaded nutrition and slice counts stay editable and are discarded on cancel',async({page})=>{
 const dialog=await startTransfer(page);
 const photo=dialog.getByLabel('Upload label photo',{exact:true});
 await photo.setInputFiles(await labelPhoto(page));
 await expect(dialog.locator('[data-label-macro=protein]')).toHaveValue('3',{timeout:20000});
 await expect(dialog.locator('[data-label-unit]')).toHaveValue('slice');
 await expect(dialog.getByLabel(`${bread} quantity`)).toHaveValue('16');
 await expect(dialog.locator('[data-nutrition-status]')).toContainText('Review the values');
 expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
 await page.keyboard.press('Escape');
 await expect(dialog).toBeHidden();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 expect(saved.groceries).toHaveLength(1);
 expect(saved.pantry??[]).toEqual([]);
});

test('Putting away a half-used whole item stocks the whole item and names the button',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({groceries:[
   {id:'onion',kind:'groceries',name:'onion',amount:0.5,unit:'each',done:true},
   {id:'milk',kind:'groceries',name:'Milk',amount:1,unit:'gallon',done:true}]}));
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await openList(page,'shopping');
 await page.locator('#transferPurchased').click();
 const dialog=page.locator('#previewDialog'),onion=dialog.locator('.pantry-transfer',{hasText:'Onion'});
 await expect(onion.locator('strong')).toHaveText('Onion');
 await expect(onion).toContainText('Recipes need 0.5 each');
 await expect(dialog.getByLabel('onion quantity')).toHaveValue('1');
 // The expiry date sits on its own short line, not stacked under a separate label.
 const field=onion.locator('.pantry-transfer-expiry'),input=field.locator('input');
 expect(Math.abs((await field.boundingBox()).y-(await input.boundingBox()).y)).toBeLessThan(12);
 await expect(page.locator('#confirmPreview')).toHaveText('Put away 2 items');
 await page.locator('#confirmPreview').click();
 await expect(dialog).toBeHidden();
 await page.getByRole('tab',{name:'Pantry'}).click();
 await expect(page.locator('#pantryList .list-row',{hasText:'Onion'}).locator('small').first()).toContainText('1 each');
});
