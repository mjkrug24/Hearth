import {test,expect} from '@playwright/test';

test('A new version taking over an open page offers a reload instead of forcing one',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.evaluate(()=>navigator.serviceWorker.ready);
 // The first visit installs the worker; a page it already controls is the one that can be updated.
 await page.reload();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 const bar=page.locator('#updateBar');
 await expect(bar).toBeHidden();
 await page.evaluate(()=>navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
 await expect(bar).toBeVisible();
 await expect(bar).toContainText('Hearth was updated.');
 await page.getByRole('button',{name:'Not now'}).click();
 await expect(bar).toBeHidden();
 await page.evaluate(()=>navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
 await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name:'Reload',exact:true}).click()]);
 await expect(page.locator('#updateBar')).toBeHidden();
});

test.describe('On a wall display',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:1280,height:672}});
 test('A new version loads by itself once the screen is left alone',async({page})=>{
  await page.clock.install({time:new Date('2026-12-30T18:00:00Z')});
  await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');sessionStorage.loads=1+Number(sessionStorage.loads||0);});
  await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
  await page.goto('/');await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  const loads=()=>page.evaluate(()=>sessionStorage.loads);
  await page.locator('[data-nav=lists]').click();await page.fill('#groceryForm [name=name]','Mil');
  await page.evaluate(()=>navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
  await page.clock.runFor(12*60e3);expect(await loads()).toBe('2');
  await page.fill('#groceryForm [name=name]','');
  await page.clock.runFor(5*60e3);expect(await loads()).toBe('2');await page.clock.runFor(6*60e3);await expect.poll(()=>loads().catch(()=>'')).toBe('3');
  await expect(page.locator('#groceryForm')).toBeVisible();
 });
});
