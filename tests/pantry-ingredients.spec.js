import {test,expect} from '@playwright/test';

test.use({serviceWorkers:'block'});
const bread='Whole wheat bread';
async function startTransfer(page,quantity=1){
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(({bread,quantity})=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({groceries:[{id:'bread-purchase',kind:'groceries',name:bread,amount:quantity,unit:'loaf',done:true}]}));
  Object.defineProperty(window,'BarcodeDetector',{value:undefined,configurable:true});
 },{bread,quantity});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=shopping]').click();
 await page.locator('#transferPurchased').click();
 const dialog=page.locator('#previewDialog');
 await expect(dialog.getByLabel(`${bread} unit`)).toHaveValue('slice');
 await expect(dialog.getByLabel(`${bread} quantity`)).toHaveValue('');
 await dialog.locator('.pantry-nutrition summary').first().click();
 return dialog;
}

async function barcodePhoto(page){
 return page.evaluate(()=>{
  const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const text='036000291452';
  const right=[...text.slice(6)].map(digit=>left[Number(digit)].replace(/[01]/g,bit=>bit==='0'?'1':'0')).join('');
  const bits='101'+[...text.slice(0,6)].map(digit=>left[Number(digit)]).join('')+'01010'+right+'101';
  const canvas=document.createElement('canvas');canvas.width=580;canvas.height=220;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,580,220);
  ctx.fillStyle='#000';[...bits].forEach((bit,index)=>{if(bit==='1')ctx.fillRect(52+index*5,20,5,175);});
  const photo=document.createElement('canvas');photo.width=5200;photo.height=3400;
  const scene=photo.getContext('2d');scene.fillStyle='#cbc8ba';scene.fillRect(0,0,photo.width,photo.height);
  scene.translate(3380,2050);scene.rotate(.045);scene.drawImage(canvas,-130,-58,260,116);
  return photo.toDataURL('image/png').split(',')[1];
 });
}

function upload(image,name){return {name,mimeType:'image/png',buffer:Buffer.from(image,'base64')};}

test('Scan a loaf at put-away, then find it by typing and calculate recipe nutrition from its slices',async({page})=>{
 let barcode;
 await page.route('**/api/food-lookup?*',route=>{
  barcode=new URL(route.request().url()).searchParams.get('barcode');
  return route.fulfill({json:{name:bread,nutrition:{amount:100,unit:'g',macros:{calories:250,protein:10,carbs:40,fat:3},source:'reference',reference:'Open Food Facts test'},
   packageQuantity:{amount:16,unit:'slice'},servingConversion:{amount:1,unit:'slice',quantity:28,quantityUnit:'g'},warnings:[]}});
 });
 const dialog=await startTransfer(page,2);
 await dialog.locator('[data-barcode-photo]').setInputFiles(upload(await barcodePhoto(page),'barcode.png'));
 await expect(dialog.getByLabel(`${bread} quantity`)).toHaveValue('32');
 expect(['036000291452','0036000291452']).toContain(barcode);
 await expect(dialog.locator('[data-label-macro=calories]')).toHaveValue('250');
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
 await expect(recipe.locator('#ingredientNutritionPreview')).toContainText('70 kcal');
 await recipe.locator('#customRecipeSteps').fill('Toast the bread.');
 await recipe.locator('#saveCustomRecipeBtn').click();
 await expect(recipe).toBeHidden();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 expect(saved.pantry[0]).toMatchObject({amount:32,unit:'slice',nutrition:{amount:100,unit:'g'}});
 expect(saved.recipes[0].macros).toMatchObject({calories:70,protein:2.8,carbs:11.2,fat:0.8});
});

test('A real uploaded label image fills reviewable nutrition and slice counts',async({page})=>{
 const dialog=await startTransfer(page);
 const photo=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=1120;canvas.height=720;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1120,720);ctx.fillStyle='#000';ctx.font='42px Arial';
  const lines=['Nutrition Facts','16 servings per container','Serving size 1 slice (28 g)','Calories 70','Total Fat 1 g','Total Carbohydrate 13 g','Protein 3 g'];
  lines.forEach((line,index)=>ctx.fillText(line,40,75+index*82));
  return canvas.toDataURL('image/png').split(',')[1];
 });
 await dialog.locator('[data-label-photo]').setInputFiles(upload(photo,'nutrition-label.png'));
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
