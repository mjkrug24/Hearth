import {test,expect} from '@playwright/test';

test('Log, update and delete body weight from the food log, with a 30-day trend',async({page})=>{
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-guest','1');
  if(!localStorage.getItem('weights-seeded')){localStorage.setItem('weights-seeded','1');localStorage.setItem('hearth-body-weights-device',JSON.stringify([{id:'old',date:'2026-08-25',weight:184}]));}
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 const section=page.locator('#bodyWeight'),input=section.getByLabel('Weight today (lb)');
 await expect(section.locator('.body-weight-latest')).toContainText('184 lb');
 await expect(section.locator('.body-weight-spark')).toHaveCount(0);

 await input.fill('181.4');
 await section.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Weight saved.');
 await expect(section.locator('.body-weight-latest')).toContainText('181.4 lb');
 await expect(section.locator('.body-weight-change')).toHaveText('−2.6 lb since Aug 25');
 await expect(section.getByRole('img',{name:'Body weight over the last 30 days: 184 lb on Aug 25 to 181.4 lb on Sep 15, 2 weigh-ins'})).toBeVisible();
 await expect(input).toHaveValue('181.4');

 await input.fill('181');
 await section.getByRole('button',{name:'Update'}).click();
 await expect(page.locator('#toast')).toHaveText('Weight updated.');
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-body-weights-device')));
 await expect.poll(async()=>(await saved()).map(entry=>[entry.date,entry.weight])).toEqual([['2026-08-25',184],['2026-09-15',181]]);

 await page.locator('#macroDayPrev').click();
 await expect(section.getByLabel('Weight on Sep 14 (lb)')).toHaveValue('');
 await expect(section.getByRole('button',{name:'Save'})).toBeVisible();
 await page.locator('#macroDayToday').click();

 await section.getByText('Show as table').click();
 page.once('dialog',dialog=>{expect(dialog.message()).toBe('Delete the weight for Aug 25?');dialog.accept();});
 await section.getByRole('button',{name:'Delete weight for Aug 25'}).click();
 await expect.poll(async()=>(await saved()).map(entry=>entry.date)).toEqual(['2026-09-15']);
 await expect(section.locator('.body-weight-change')).toHaveCount(0);
});
