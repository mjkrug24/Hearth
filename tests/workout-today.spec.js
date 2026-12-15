import {test,expect} from '@playwright/test';

const profile={equipment:['dumbbells'],days:3,minutes:35,focus:'full'};
const previous={id:'previous-strength',date:'2026-12-12',entries:[{exerciseId:'dumbbell-floor-press',sets:[{reps:11,load:25,effort:7}]}]};
async function setup(page){
 await page.clock.install({time:new Date('2026-12-15T16:00:00Z')});
 await page.addInitScript(({profile,previous})=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-workouts-device',JSON.stringify({profile,sessions:[previous]}));
 },{profile,previous});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=workouts]').click();
}

test('Today puts the session first and applies a one-session focus through logging',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await setup(page);
 const next=page.locator('.workout-next');
 await expect(next.getByRole('heading',{name:'Full body strength'})).toBeVisible();
 await expect(next.getByRole('button',{name:'Start workout'})).toBeInViewport();
 const upcoming=page.locator('[data-workout-preview-day="2026-12-17"]');
 await upcoming.click();await expect(upcoming).toBeFocused();
 await expect(page.locator('.workout-selected-day')).toHaveAttribute('data-workout-day','2026-12-17');
 const focus=next.getByLabel('Session focus');
 await focus.focus();await focus.selectOption('core');await expect(focus).toBeFocused();
 await expect(next.getByRole('heading',{name:'Core strength'})).toBeVisible();
 await expect(next.locator('.workout-movements > li')).toHaveCount(1);
 await next.getByRole('button',{name:'Start workout'}).click();
 await expect(page.locator('#workoutSessionExercises [data-workout-entry]')).toHaveCount(1);
 await page.keyboard.press('Escape');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-workouts-device')).profile.focus)).toBe('full');
 for(const theme of ['light','dark']){
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  expect(await page.locator('#workoutWorkspace').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 }
});

test('Repeat and save a routine from real history without copying completion or effort',async({page})=>{
 await setup(page);
 await page.locator('#workoutHistoryTab').click();
 const history=page.locator('#workoutHistory');
 await history.locator('details > summary').first().click();
 await history.locator('[data-workout-repeat]').click();
 await expect(page.locator('#workoutDialog')).toBeVisible();
 await expect(page.locator('#workoutSessionExercises .workout-reps').first()).toHaveValue('11');
 await expect(page.locator('#workoutSessionExercises .workout-effort').first()).toHaveValue('');
 await page.keyboard.press('Escape');
 const saveAs=history.locator('[data-workout-save-routine]');
 if(!await saveAs.isVisible())await history.locator('details > summary').first().click();
 await saveAs.click();
 await expect(page.locator('#workoutTemplateDialog')).toBeVisible();
 await expect(page.locator('.template-reps')).toHaveValue('11');
 await page.locator('#workoutTemplateName').fill('Lunch break strength');
 await page.locator('#workoutTemplateForm button[type=submit]').click();
 await page.locator('#workoutLibraryTab').click();
 await page.getByLabel('Search routines').fill('floor press');
 await expect(page.locator('#workoutTemplateList')).toContainText('Lunch break strength');
 const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-workouts-device')));
 expect(stored.sessions).toHaveLength(1);
 expect(stored.templates[0].entries[0].sets).toEqual([{reps:11,load:25}]);
});
