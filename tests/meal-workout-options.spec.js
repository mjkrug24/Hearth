import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openApp} from './navigation.js';
import {PNG} from 'pngjs';
const day='2026-09-15';
async function setup(page,home={}){
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(home=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('options-seeded')){localStorage.setItem('options-seeded','1');localStorage.setItem('hearth-home',JSON.stringify(home));localStorage.setItem('hearth-workouts-device',JSON.stringify({profile:{equipment:['bands','dumbbells'],days:3,minutes:35},sessions:[]}));}},home);
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:false,connected:false}}));await page.goto('/');
}
const go=openApp;

test('Each meal has one cooking action over Today and the following two days',async({page})=>{
 const meals=[['Today cooked',day,true],['Today uncooked',day,false],['Tomorrow','2026-09-16',false],['Tomorrow cooked','2026-09-16',true],['Third day','2026-09-17',false],['Outside window','2026-09-18',false]].map(([name,due,done])=>({id:crypto.randomUUID(),kind:'meals',name,due,done,servings:2,recipeId:recipes[2].id,recipeSnapshot:recipes[2]}));
 await setup(page,{meals});
 const todayActions=`[data-start-meal="${meals[1].id}"]`,futureActions=['Tomorrow','Third day'];
 await expect(page.locator('#todayPlanHeading')).toHaveText('Today’s plan');
 await expect(page.locator('.today-plan').locator(todayActions)).toBeVisible();
 await expect(page.locator('.home-cooking [data-start-meal]')).toHaveText(futureActions);
 await go(page,'meals');
 await expect(page.locator('#todayMealList')).toContainText('Today cooked');
 await expect(page.locator('#todayMealList').locator(todayActions)).toBeVisible();
 await expect(page.locator('#upcomingCookingList [data-start-meal]')).toHaveText(futureActions);
 await page.click('#macroDayNext');
 await expect(page.locator('#todayMealList').locator(`[data-start-meal="${meals[2].id}"]`)).toBeVisible();
 await expect(page.locator('#upcomingCookingList [data-start-meal]')).toHaveText(['Third day','Outside window']);
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await go(page,'shopping');await expect(page.locator('#shoppingMode')).toHaveCount(0);
});

test('Calorie targets and label calories persist and recalculate edited portions',async({page})=>{
 await setup(page);await go(page,'meals');await page.locator('#macroTargetsDetails summary').click();
 for(const [id,value] of [['Calories','2000'],['Protein','100'],['Carbs','200'],['Fat','60']])await page.fill('#macroTarget'+id,value);
 await page.locator('#macroTargetsForm button').click();await page.locator('.macro-manual summary').click();await page.fill('#macroManualName','Packaged snack');
 for(const [id,value] of [['Calories','180'],['Protein','10'],['Carbs','20'],['Fat','5']])await page.fill('#macroManual'+id,value);
 await page.locator('#macroManualForm button').click();await expect(page.locator('.calorie-progress')).toContainText('180 / 2000 kcal');
 await page.locator('[data-edit-macro]').click();await page.fill('#macroEntryServings','2');await page.click('#macroEntrySave');await expect(page.locator('.calorie-progress')).toContainText('360 / 2000 kcal');
 await page.reload();await expect(page.locator('.calorie-progress')).toContainText('360 / 2000 kcal');await page.click('#macroDayPrev');await expect(page.locator('.calorie-progress')).toContainText('0 / 2000 kcal');
});

test('Recipe title picture search saves the selected photo, credit, and label calories',async({page})=>{
 let searched='';await page.route('https://commons.wikimedia.org/w/api.php?*',r=>{searched=new URL(r.request().url()).searchParams.get('gsrsearch');return r.fulfill({json:{query:{pages:{1:{title:'File:Chicken soup.jpg',index:1,imageinfo:[{thumburl:'https://upload.wikimedia.org/test-soup.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Chicken_soup.jpg',extmetadata:{Artist:{value:'<b>Test photographer</b>'},LicenseShortName:{value:'CC BY-SA 4.0'}}}]}}}}});});
 await page.route('https://upload.wikimedia.org/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="green"/></svg>'}));
 await setup(page);await go(page,'meals');await page.click('#mealTab-recipes');await page.click('#addRecipeBtn');await page.fill('#customRecipeName','Chicken soup');await page.fill('#customRecipeMinutes','20');await expect(page.locator('[data-picture]')).toHaveCount(1);expect(searched).toContain('Chicken soup');await expect(page.locator('#recipePictureHint')).toHaveText(' · 1 suggestion');await page.locator('#recipePictures summary').click();await page.click('[data-picture]');await expect(page.locator('#recipePictureHint')).toHaveText(' · Added');
 await page.locator('.ing-name').first().fill('chicken');await page.locator('.ing-name').nth(1).fill('water');await page.fill('#customRecipeSteps','Cook until done.');
 for(const [id,value] of [['Calories','250'],['Protein','25'],['Carbs','20'],['Fat','7']])await page.fill('#customRecipe'+id,value);
 await page.click('#saveCustomRecipeBtn');await expect(page.locator('#customRecipeDialog')).toBeHidden();const recipe=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).recipes[0]);expect(recipe.image).toContain('upload.wikimedia.org');expect(recipe.imageCredit).toBe('Test photographer / CC BY-SA 4.0');expect(recipe.macros.calories).toBe(250);
 await page.locator('#recipeList [data-recipe="'+recipe.id+'"]').click();await page.locator('#recipeMethod summary').click();await expect(page.locator('.recipe-image-credit')).toContainText('Test photographer');
 await page.keyboard.press('Escape');await page.click('#addRecipeBtn');await page.route('https://commons.wikimedia.org/w/api.php?*',r=>r.abort());await page.fill('#customRecipeName','Offline food');await page.fill('#customRecipeMinutes','15');await expect(page.locator('#recipePictureStatus')).toContainText('unavailable');await expect(page.locator('#saveCustomRecipeBtn')).toBeEnabled();
});

test('Workout focus, saved alternatives, explanations and session swaps work together',async({page})=>{
 await setup(page);await go(page,'workouts');await page.click('#workoutEditSetup');await page.selectOption('#workoutFocus','upper');await page.locator('#workoutProfileForm button[type=submit]').click();
 const options=page.locator('.workout-next .exercise-options').filter({has:page.locator('[data-prefer-exercise=push]')});await options.locator('summary').click();await options.locator('select').selectOption('dumbbell-floor-press');await options.getByRole('button',{name:'Use in my plan'}).click();
 await expect(page.locator('.workout-next')).toContainText('Dumbbell floor press');const help=page.locator('.workout-next li').filter({hasText:'Dumbbell floor press'}).locator('.exercise-help');await help.locator('summary').click();await expect(help).toContainText('Lie on the floor');await expect(help.locator('a').first()).toHaveAttribute('href',/youtube.com\/results/);
 await page.reload();await expect(page.locator('.workout-next')).toContainText('Dumbbell floor press');await page.locator('.workout-next [data-workout-start]').click();
 const entry=page.locator('.workout-entry').filter({hasText:'Dumbbell floor press'});await entry.locator('.exercise-options summary').click();await entry.locator('.exercise-options select').selectOption('wall-pushup');await entry.locator('[data-swap-exercise]').click();
 const changed=page.locator('.workout-entry').filter({hasText:'Wall push-up'});await expect(changed.locator('.workout-reps').first()).toHaveValue('8');await expect(changed.locator('.workout-load').first()).toHaveValue('0');await changed.locator('.workout-reps').first().fill('12');await changed.locator('.workout-effort').first().selectOption('7');await page.locator('#workoutSessionForm button[type=submit]').click();await page.click('#workoutHistoryTab');await expect(page.locator('#workoutHistory')).toContainText('Wall push-up');
});

test('A recipe picture can be uploaded or pasted, and is stored as a small JPEG',async({page})=>{
 // A large, noisy photo, so it has to be shrunk to fit.
 const photo=new PNG({width:2400,height:1600});for(let i=0;i<photo.data.length;i+=4){photo.data[i]=(i*7)%256;photo.data[i+1]=(i*13)%256;photo.data[i+2]=(i*29)%256;photo.data[i+3]=255;}
 await setup(page);await go(page,'meals');await page.click('#mealTab-recipes');await page.click('#addRecipeBtn');
 await page.locator('#recipePictures summary').click();
 await page.locator('#recipePictureFile').setInputFiles({name:'dinner.png',mimeType:'image/png',buffer:PNG.sync.write(photo)});
 await expect(page.locator('#recipePictureStatus')).toHaveText('Photo added. Save the recipe to keep it.');
 const uploaded=await page.locator('.recipe-picture-preview').getAttribute('src');
 expect(uploaded).toMatch(/^data:image\/jpeg;base64,/);expect(uploaded.length).toBeLessThanOrEqual(90000);
 expect(await page.locator('.recipe-picture-preview').evaluate(img=>Math.max(img.naturalWidth,img.naturalHeight))).toBeLessThanOrEqual(800);
 await page.fill('#customRecipeName','Grandma soup');await page.fill('#customRecipeMinutes','20');
 await page.locator('.ing-name').first().fill('chicken');await page.locator('.ing-name').nth(1).fill('water');await page.fill('#customRecipeSteps','Cook until done.');
 for(const [id,value] of [['Calories','250'],['Protein','25'],['Carbs','20'],['Fat','7']])await page.fill('#customRecipe'+id,value);
 // Pasting a copied picture replaces the uploaded one.
 await page.locator('#customRecipeSteps').evaluate(async target=>{const canvas=document.createElement('canvas');canvas.width=300;canvas.height=200;const context=canvas.getContext('2d');context.fillStyle='#c33';context.fillRect(0,0,300,200);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));const data=new DataTransfer();data.items.add(new File([blob],'pasted.png',{type:'image/png'}));
  target.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});
 await expect(page.locator('#recipePictureStatus')).toHaveText('Photo added. Save the recipe to keep it.');
 await expect.poll(()=>page.locator('.recipe-picture-preview').getAttribute('src')).not.toBe(uploaded);
 await expect(page.locator('#customRecipeSteps')).toHaveValue('Cook until done.');
 await page.click('#saveCustomRecipeBtn');await expect(page.locator('#customRecipeDialog')).toBeHidden();
 const recipe=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).recipes[0]);
 expect(recipe.image).toMatch(/^data:image\/jpeg;base64,/);expect(recipe.imageCredit).toBe('Your photo');
 await expect(page.locator('#recipeList [data-recipe="'+recipe.id+'"] img')).toHaveAttribute('src',recipe.image);
});

test('Deleting a built-in recipe hides it from Recipes until restored, and planned meals keep it',async({page})=>{
 const [first,second]=recipes;
 const planned={id:crypto.randomUUID(),kind:'meals',name:first.name,recipeId:first.id,servings:2,due:day,done:false};
 await setup(page,{meals:[planned]});await go(page,'meals');await page.click('#mealTab-recipes');
 await expect(page.locator('#recipeRestore')).toBeHidden();
 await page.locator(`#recipeList [data-recipe="${first.id}"]`).click();
 await page.locator('#recipeOptions summary').click();
 await expect(page.locator('#editRecipeBtn')).toBeHidden();
 page.once('dialog',dialog=>{expect(dialog.message()).toContain(`Delete “${first.name}” from your recipes?`);dialog.accept();});
 await page.locator('#deleteRecipeBtn').click();
 await expect(page.locator('#recipeDialog')).toBeHidden();
 await expect(page.locator(`#recipeList [data-recipe="${first.id}"]`)).toHaveCount(0);
 await expect(page.locator(`#recipeList [data-recipe="${second.id}"]`)).toHaveCount(1);
 await expect(page.locator('#restoreRecipes')).toHaveText('Restore 1 deleted recipe');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-hidden-recipes-device')))).toEqual([first.id]);
 // The planned meal still shows its recipe.
 await page.click('#mealTab-today');
 await expect(page.locator('#todayMealList')).toContainText(first.name);
 await expect(page.locator('#todayMealList')).not.toContainText('Choose a replacement recipe');
 await page.click('#mealTab-recipes');
 await page.locator('#restoreRecipes').click();
 await expect(page.locator(`#recipeList [data-recipe="${first.id}"]`)).toHaveCount(1);
 await expect(page.locator('#recipeRestore')).toBeHidden();
});

test('Adding a recipe: Enter moves through ingredients, blank rows are skipped, pictures wait in a closed section',async({page})=>{
 const file=(n)=>({index:n,title:'File:Chili '+n+'.jpg',imageinfo:[{thumburl:'https://upload.wikimedia.org/chili-'+n+'.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Chili_'+n+'.jpg',extmetadata:{}}]});
 await page.route('https://commons.wikimedia.org/**',route=>route.fulfill({json:{query:{pages:{a:file(1),b:file(2)}}}}));
 await page.route('https://upload.wikimedia.org/**',route=>route.fulfill({status:404,body:''}));
 await setup(page);await page.setViewportSize({width:390,height:844});await go(page,'meals');await page.click('#mealTab-recipes');await page.click('#addRecipeBtn');
 const dialog=page.locator('#customRecipeDialog'),rows=dialog.locator('.ingredient-row');
 expect(await rows.locator('.ing-unit').evaluateAll(selects=>selects.map(select=>select.value))).toEqual(['each','each']);
 await page.fill('#customRecipeName','Turkey chili');
 const focusedRow=()=>page.evaluate(()=>{const active=document.activeElement,list=[...document.querySelectorAll('#customRecipeIngredientsList .ingredient-row')];const row=list.findIndex(item=>item.contains(active));return [active.className||active.id,row+1];});
 await rows.first().locator('.ing-amount').focus();
 // Leaving the title finds pictures without opening the section above the ingredients.
 await expect(page.locator('#recipePictureHint')).toHaveText(' · 2 suggestions');
 await expect(page.locator('#recipePictures')).not.toHaveAttribute('open');
 await page.keyboard.press('Control+A');await page.keyboard.type('1');await page.keyboard.press('Enter');
 expect(await focusedRow()).toEqual(['ing-name',1]);
 await page.keyboard.type('ground turkey');await page.keyboard.press('Enter');
 expect(await focusedRow()).toEqual(['ing-amount',2]);
 await page.keyboard.type('2');await page.keyboard.press('Enter');await page.keyboard.type('kidney beans');await page.keyboard.press('Enter');
 await expect(rows).toHaveCount(3);expect(await focusedRow()).toEqual(['ing-amount',3]);
 // Enter on an empty last ingredient moves on to the method instead of saving.
 await page.keyboard.press('Enter');await page.keyboard.press('Enter');
 await expect(page.locator('#customRecipeSteps')).toBeFocused();await expect(dialog).toBeVisible();
 await page.keyboard.type('Brown the turkey. Add beans and simmer.');
 await page.click('#saveCustomRecipeBtn');await expect(dialog).toBeHidden();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).recipes.find(recipe=>recipe.name==='Turkey chili'));
 expect(saved.portions.map(item=>[item.amount,item.unit,item.name])).toEqual([[1,'each','ground turkey'],[2,'each','kidney beans']]);
 // A named ingredient still needs an amount.
 await page.click('#addRecipeBtn');await page.fill('#customRecipeName','Toast');
 await rows.first().locator('.ing-name').fill('bread');await rows.first().locator('.ing-amount').fill('');
 await page.fill('#customRecipeSteps','Toast it.');await page.click('#saveCustomRecipeBtn');
 await expect(dialog).toBeVisible();
 expect(await rows.first().locator('.ing-amount').evaluate(input=>input.validity.valueMissing)).toBe(true);
});
