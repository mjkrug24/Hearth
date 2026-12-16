import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';

// Records the chime and vibration instead of playing them.
function recordAlerts(){
 window.alerts={tones:0,vibrations:[],contexts:0};
 class FakeContext{
  constructor(){window.alerts.contexts++;this.state='running';this.currentTime=0;this.destination={};}
  resume(){return Promise.resolve();}
  createOscillator(){return {type:'',frequency:{value:0},connect:node=>node,start(){window.alerts.tones++;},stop(){}};}
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect:node=>node};}
 }
 window.AudioContext=FakeContext;
 navigator.vibrate=pattern=>{window.alerts.vibrations.push(pattern);return true;};
}

test('The cooking timer chimes and vibrates when it ends',async({page})=>{
 const recipe=recipes[0],meal={id:crypto.randomUUID(),kind:'meals',name:recipe.name,recipeId:recipe.id,recipeSnapshot:recipe,servings:2,due:'2026-09-15',done:false};
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(recordAlerts);
 await page.addInitScript(meal=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({meals:[meal],groceries:[],pantry:[]}));},meal);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 await page.locator('#todayMealList [data-start-meal]').click();
 await page.fill('#timerMinutes','1');
 await page.click('#startTimer');
 await page.clock.fastForward(30000);
 expect(await page.evaluate(()=>window.alerts.tones)).toBe(0);
 await page.clock.fastForward(31000);
 await expect(page.locator('#timerStatus')).toHaveText('Timer finished.');
 expect(await page.evaluate(()=>window.alerts)).toEqual({tones:2,vibrations:[[200,100,200]],contexts:1});
});

test('The workout rest timer chimes and vibrates when rest is over',async({page})=>{
 await page.clock.install({time:new Date('2026-12-03T16:00:00Z')});
 await page.addInitScript(recordAlerts);
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-workouts-device',JSON.stringify({profile:{focus:'upper',equipment:['dumbbells']},sessions:[]}));});
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.goto('/');
 await page.locator('[data-app=workouts]').first().click();
 await page.locator('.workout-next [data-workout-start]').click();
 await page.selectOption('#workoutRestDuration','60');
 await page.click('#workoutRestStart');
 await page.clock.fastForward(61000);
 await expect(page.locator('#workoutRestStatus')).toHaveText('Rest complete.');
 expect(await page.evaluate(()=>window.alerts)).toEqual({tones:2,vibrations:[[200,100,200]],contexts:1});
});
