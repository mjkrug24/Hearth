import {test,expect} from '@playwright/test';
import {openApp} from './navigation.js';

// A wall display stays open for days, so "today" has to move on without a reload.
async function openLate(page){
 await page.clock.install({time:new Date('2026-09-16T04:58:00Z')}); // 11:58 PM Tuesday in Chicago
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({tasks:[{id:'a1',kind:'tasks',name:'Bins out',due:'2026-09-16',done:false}]}));});
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await expect(page.locator('#homeStatus')).toHaveText('Saved on this device');
}
test('Home moves to the new day at midnight',async({page})=>{
 await openLate(page);
 await expect(page.locator('.workspace-subtitle')).toHaveText('Tuesday, September 15');
 await expect(page.locator('.today-todo')).not.toContainText('Bins out');
 await page.clock.runFor(4*60e3);
 await expect(page.locator('.workspace-subtitle')).toHaveText('Wednesday, September 16');
 await expect(page.locator('.today-todo')).toContainText('Bins out');
});
test('the calendar follows today at midnight, unless another day is open',async({page})=>{
 await openLate(page);await openApp(page,'calendar');await page.selectOption('#viewSelect','day');
 await expect(page.locator('.date-circle')).toHaveText('15');
 await page.clock.runFor(4*60e3);
 await expect(page.locator('.date-circle')).toHaveText('16');
 await page.locator('#nextBtn').click();await page.locator('#nextBtn').click();
 await expect(page.locator('.date-circle')).toHaveText('18');
 await page.clock.fastForward(24*60*60e3);
 await expect(page.locator('.date-circle')).toHaveText('18');
});
test('the day change waits for an open dialog',async({page})=>{
 await openLate(page);await page.locator('#settingsBtn').click();
 await page.clock.runFor(4*60e3);
 await expect(page.locator('.workspace-subtitle')).toHaveText('Tuesday, September 15');
 await page.getByRole('button',{name:'Close settings',exact:true}).click();
 await page.clock.runFor(60e3);
 await expect(page.locator('.workspace-subtitle')).toHaveText('Wednesday, September 16');
});
