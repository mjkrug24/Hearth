import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';
import {openApp,showList} from './navigation.js';
const day='2026-09-15';
async function setup(page,home={}){
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(home=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('streamlined-seeded')){localStorage.setItem('hearth-home',JSON.stringify(home));localStorage.setItem('streamlined-seeded','1');}},home);
 await page.route('**/api/google/status',r=>r.fulfill({json:{connected:false,configured:false}}));
 await page.goto('/');
}
const go=openApp;

test('Home shortcuts open today’s food log and the Shopping list directly',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page);await go(page,'meals');
 await page.fill('#macroDate','2026-09-14');await page.click('#mealTab-week');
 await go(page,'shopping');await showList(page,'pantry');
 await go(page,'home');await page.getByRole('button',{name:'Open food log'}).click();
 await expect(page.locator('#mealTab-today')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#macroDate')).toHaveValue(day);
 await expect(page.locator('#macroTracker')).toBeFocused();
 await expect(page.locator('#macroHeading')).toBeInViewport();
 await go(page,'home');await page.getByRole('button',{name:'Open shopping list'}).click();
 await expect(page.locator('#shoppingTab-list')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#shoppingTab-list')).toBeFocused();
});

test('Sections remember dates, filters, scroll and drafts; reload starts Meals on Today',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page);await go(page,'meals');
 await expect(page.locator('#mealTab-today')).toHaveAttribute('aria-selected','true');
 await page.fill('#macroDate','2026-09-14');await page.locator('.macro-manual summary').click();await page.fill('#macroManualName','Unfinished food');
 await page.locator('#mealTab-recipes').click();await page.fill('#recipeSearch','a');await page.selectOption('#recipeTime','30');
 const scroll=await page.locator('#homeWorkspace').evaluate(el=>{el.scrollTop=260;return el.scrollTop;});expect(scroll).toBeGreaterThan(0);
 await go(page,'shopping');await showList(page,'pantry');await page.fill('#pantryForm [name=name]','Unfinished stock');
 await go(page,'meals');await expect(page.locator('#mealTab-recipes')).toHaveAttribute('aria-selected','true');await expect(page.locator('#recipeSearch')).toHaveValue('a');await expect(page.locator('#recipeTime')).toHaveValue('30');
 expect(await page.locator('#homeWorkspace').evaluate(el=>el.scrollTop)).toBe(scroll);
 await page.locator('#mealTab-today').click();await expect(page.locator('#macroDate')).toHaveValue('2026-09-14');await expect(page.locator('#macroManualName')).toHaveValue('Unfinished food');
 await go(page,'shopping');await expect(page.locator('#shoppingTab-pantry')).toHaveAttribute('aria-selected','true');await expect(page.locator('#pantryForm [name=name]')).toHaveValue('Unfinished stock');
 await go(page,'meals');await page.click('#mealTab-recipes');await page.reload();await expect(page.locator('#mealTab-today')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#macroDate')).toHaveValue(day);await expect(page.locator('#macroManualName')).toHaveValue('');
});

test('Recipe intents reveal only the task fields and expand invalid macros',async({page})=>{
 const recipe={...recipes[2],id:crypto.randomUUID(),kind:'recipes',name:'Macros to enter',custom:true,macros:null,portions:[{name:'Mystery powder',amount:1,unit:'cup'}]};
 await setup(page,{recipes:[recipe]});await go(page,'meals');await page.click('#mealTab-recipes');
 await page.locator('#recipeList [data-recipe="'+recipe.id+'"]').click();
 await expect(page.locator('#recipeDate')).toBeVisible();await expect(page.locator('#recipeLogFields')).toBeHidden();await expect(page.locator('#startCooking')).toBeHidden();
 await page.click('[data-recipe-intent=cook]');await expect(page.locator('#recipeDate')).toBeHidden();await expect(page.locator('#startCooking')).toBeVisible();await expect(page.locator('#planRecipe')).toBeHidden();
 await page.click('[data-recipe-intent=log]');await expect(page.locator('#recipePlanFields')).toBeHidden();await expect(page.locator('#recipeLogServings')).toHaveValue('1');await expect(page.locator('#recipeLogDate')).toHaveValue(day);
 await expect(page.locator('#recipeMacroDetails')).toHaveAttribute('open','');await page.locator('#recipeMacroDetails summary').click();await page.click('#logRecipeBtn');
 await expect(page.locator('#recipeMacroDetails')).toHaveAttribute('open','');await expect(page.locator('#recipeLogProtein')).toBeFocused();
 await page.fill('#recipeLogProtein','18');await page.fill('#recipeLogCarbs','20');await page.fill('#recipeLogFat','8');await page.click('#logRecipeBtn');
 await expect(page.locator('#recipeDialog')).toBeHidden();await expect(page.locator('#recipeList [data-recipe="'+recipe.id+'"]')).toBeFocused();
 await page.click('#mealTab-today');await expect(page.locator('#macroLogList')).toContainText('18 g protein');
});

test('Section keyboard controls, secondary menus and responsive weekly views work in both themes',async({page})=>{
 const meal={id:crypto.randomUUID(),kind:'meals',name:recipes[2].name,recipeId:recipes[2].id,recipeSnapshot:recipes[2],due:day,servings:2};
 await setup(page,{meals:[meal]});await go(page,'meals');
 await page.locator('#mealTab-today').focus();await page.keyboard.press('ArrowRight');await expect(page.locator('#mealTab-week')).toBeFocused();
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});for(const theme of ['light','dark']){
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.locator('#mealWeekGrid .meal-day:visible').count()).toBe(width<=900?1:7);
  if(width<=900){await page.locator('#mealWeekDays button').first().click();await expect(page.locator('#mealWeekGrid .meal-day:visible')).toContainText('Mon');await page.locator('[data-week-day="'+day+'"]').click();}
  await page.locator('#mealWeekGrid .meal-menu summary').click();await expect(page.locator('#mealWeekGrid [data-cook]')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator('#mealWeekGrid .meal-menu summary')).toBeFocused();await expect(page.locator('#mealWeekGrid [data-cook]')).toBeHidden();
 }}
 await page.click('#mealTab-today');await page.locator('#todayMealList .meal-menu summary').click();await page.locator('#todayMealList [data-edit-meal]').click();await page.keyboard.press('Escape');await expect(page.locator('#todayMealList .meal-menu summary')).toBeFocused();
});

test('Cancelling pantry confirmation leaves a meal planned; cooked leftovers log without another deduction',async({page})=>{
 const meal={id:crypto.randomUUID(),kind:'meals',name:recipes[2].name,recipeId:recipes[2].id,recipeSnapshot:recipes[2],due:day,servings:2};
 await setup(page,{meals:[meal],pantry:[{id:crypto.randomUUID(),kind:'pantry',name:'eggs',unit:'each',amount:8}]});await go(page,'meals');
 const home=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));
 await page.locator('#todayMealList [data-start-meal]').click();await page.click('#finishCooking');await page.keyboard.press('Escape');
 expect((await home()).meals[0].done).toBeFalsy();expect((await home()).pantry[0].amount).toBe(8);
 await page.locator('#todayMealList [data-start-meal]').click();await page.click('#finishCooking');await page.click('#confirmPreview');await expect(page.locator('#macroEntryDetails')).not.toHaveAttribute('open','');await page.keyboard.press('Escape');
 expect((await home()).meals[0].done).toBe(true);expect((await home()).pantry[0].amount).toBe(4);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')||'[]'))).toHaveLength(0);
 await page.locator('#todayMealList [data-eaten-meal]').click();await expect(page.locator('#macroEntryServings')).toHaveValue('1');await page.fill('#macroEntryDate','2026-09-16');await page.click('#macroEntrySave');
 expect((await home()).pantry[0].amount).toBe(4);await expect(page.locator('#macroLogList')).toContainText('1 serving');
});
