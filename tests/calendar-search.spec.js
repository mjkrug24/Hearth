import {test,expect} from '@playwright/test';
import {openApp} from './navigation.js';

test('Searching the calendar hides tasks and events that do not match, in every view',async({page})=>{
 await page.clock.install({time:new Date('2026-12-29T18:00:00Z')});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({legacyRecipeMigrationComplete:true,tasks:[{id:'a',kind:'tasks',name:'Pay water bill',due:'2026-12-29',done:false},{id:'b',kind:'tasks',name:'Fold laundry',due:'2026-12-29',done:false}]}));
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await openApp(page,'calendar');
 const tasks=page.locator('#calendarContent .cal-task'),search=page.locator('#searchInput');
 for(const view of ['month','week','day','schedule']){
  await page.selectOption('#viewSelect',view);await search.fill('');await expect(tasks).toHaveCount(2);
  await search.fill('WATER');await expect(tasks).toHaveText(['Pay water bill']);
  await search.fill('dentist');await expect(tasks).toHaveCount(0);
 }
 await search.fill('');await expect(tasks).toHaveCount(2);
});
