import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';

function fakeWakeLock(){
 window.wake={requests:0,releases:0};
 Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{window.wake.requests++;const listeners=[];return {addEventListener:(type,listener)=>listeners.push(listener),release:async()=>{window.wake.releases++;for(const listener of listeners)listener();}};}}});
}

test('Keep screen awake works in the workout logger and in cooking mode, and lets go on close',async({page})=>{
 const recipe=recipes[0],meal={id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:2,due:'2026-09-15',done:false};
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(fakeWakeLock);
 await page.addInitScript(meal=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({meals:[meal],groceries:[],pantry:[]}));localStorage.setItem('hearth-workouts-device',JSON.stringify({profile:{focus:'upper',equipment:['dumbbells']},sessions:[]}));},meal);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');

 await page.locator('[data-app=workouts]').first().click();
 await page.locator('.workout-next [data-workout-start]').click();
 const workoutWake=page.locator('#workoutWake');
 await expect(page.getByRole('checkbox',{name:'Keep screen awake'})).toHaveCount(1);
 await workoutWake.check();
 await expect(page.locator('#workoutWakeStatus')).toHaveText('Screen will stay awake while Hearth is visible.');
 await workoutWake.uncheck();
 await expect(page.locator('#workoutWakeStatus')).toHaveText('');
 await workoutWake.check();
 await page.locator('#workoutDialog').evaluate(dialog=>dialog.close());
 await expect(workoutWake).not.toBeChecked();
 expect(await page.evaluate(()=>window.wake)).toEqual({requests:2,releases:2});

 await page.locator('[data-app=meals]').first().click();
 await page.locator('#todayMealList [data-start-meal]').click();
 await page.locator('#cookingWake').check();
 await expect(page.locator('#wakeStatus')).toHaveText('Screen will stay awake while Hearth is visible.');
 await page.locator('#cookingDialog [data-close]').click();
 await expect(page.locator('#cookingWake')).not.toBeChecked();
 expect(await page.evaluate(()=>window.wake)).toEqual({requests:3,releases:3});
});
