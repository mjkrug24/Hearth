import {test,expect} from '@playwright/test';
import {openApp} from './navigation.js';

// 2027 has months that start on every weekday; a month starting on Friday or Saturday used to open as the one before.
for(const [day,title] of [['2027-01-13','January 2027'],['2027-02-10','February 2027'],['2027-05-12','May 2027'],['2027-10-20','October 2027']])test(`the month view opens on ${title}`,async({page})=>{
 await page.clock.install({time:new Date(day+'T15:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await openApp(page,'calendar');await page.selectOption('#viewSelect','month');
 await page.clock.runFor(1000);
 await expect(page.locator('#periodTitle')).toHaveText(title);
 await expect(page.locator('.day-cell.today .day-num')).not.toHaveClass(/dim/);
 await page.locator('#nextBtn').click();await page.clock.runFor(1000);
 const next=new Date(day+'T12:00:00');next.setMonth(next.getMonth()+1,1);
 await expect(page.locator('#periodTitle')).toHaveText(next.toLocaleDateString('en-US',{month:'long',year:'numeric'}));
});

for(const destination of ['calendar','home'])test(`the month view stays on this month when Hearth opens on ${destination}`,async({page})=>{
 await page.clock.install({time:new Date('2026-12-29T18:00:00Z')});
 await page.addInitScript(destination=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-settings',JSON.stringify({view:'month',destination}));},destination);
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await page.clock.runFor(1500);
 for(let visit=0;visit<2;visit++){
  await openApp(page,'calendar');await page.clock.runFor(1500);
  await expect(page.locator('#periodTitle')).toHaveText('December 2026');await expect(page.locator('.day-cell.today')).toBeInViewport();
  await openApp(page,'tasks');await page.clock.runFor(500);
 }
});
