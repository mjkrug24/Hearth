import {test,expect} from '@playwright/test';

for(const width of [1100,1920])test(`Meals tabs, the day and the plan buttons share one row at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await page.locator('[data-app=meals]').click();
 const tabs=page.locator('#mealSections'),day=page.locator('.today-meal-heading .macro-day-controls'),plan=page.locator('#draftTodayMeals'),card=page.locator('#macroTracker');
 const check=async()=>{
  const [a,b,c,d]=await Promise.all([tabs,day,plan,card].map(part=>part.boundingBox())),middle=box=>box.y+box.height/2;
  expect(Math.abs(middle(a)-middle(b))).toBeLessThan(3);expect(Math.abs(middle(a)-middle(c))).toBeLessThan(3);
  expect(Math.abs(b.x+b.width/2-width/2)).toBeLessThan(10);
  expect(a.x+a.width).toBeLessThan(b.x);expect(b.x+b.width).toBeLessThan(c.x);expect(d.y).toBeGreaterThan(b.y+b.height);
 };
 await check();
 // Another day has a longer title and a way back to today.
 for(let step=0;step<5;step++)await page.locator('#macroDayPrev').click();
 await check();
 // Every part still takes clicks.
 await page.locator('#mealTab-week').click();await expect(page.locator('#mealWeekPanel')).toBeVisible();
 await page.locator('#mealTab-today').click();await page.locator('#macroDayNext').click();
});
