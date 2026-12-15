import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openList,openApp} from './navigation.js';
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
 await setup(page);await go(page,'meals');await page.click('#mealTab-recipes');await page.click('#addRecipeBtn');await page.fill('#customRecipeName','Chicken soup');await page.fill('#customRecipeMinutes','20');await expect(page.locator('[data-picture]')).toHaveCount(1);expect(searched).toContain('Chicken soup');await page.click('[data-picture]');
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
