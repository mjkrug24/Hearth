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
