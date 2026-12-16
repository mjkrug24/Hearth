import {test,expect} from '@playwright/test';

async function start(page,hash){
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/'+hash);
}

test('Installed-app shortcut links open their place and clear the hash',async({page})=>{
 await start(page,'#shopping');
 await expect(page.locator('[data-nav=lists]')).toHaveAttribute('aria-current','page');
 await expect(page.locator('#shoppingTab-list')).toHaveAttribute('aria-selected','true');
 await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('');

 await page.evaluate(()=>{location.hash='#food-log';});
 await expect(page.locator('#macroTracker')).toBeVisible();
 await expect(page.locator('[data-app=meals]').first()).toHaveAttribute('aria-current','page');
 await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('');

 await page.evaluate(()=>{location.hash='#calendar';});
 await expect(page.locator('#calendarWorkspace')).toBeVisible();
 await page.evaluate(()=>{location.hash='#workouts';});
 await expect(page.locator('[data-app=workouts]').first()).toHaveAttribute('aria-current','page');

 await page.reload();
 await expect(page.locator('[data-app=workouts]').first()).toHaveAttribute('aria-current','page');
});

test('An unknown hash leaves the remembered page alone',async({page})=>{
 await start(page,'#nothing-here');
 await expect(page.locator('[data-app=home]').first()).toHaveAttribute('aria-current','page');
 expect(await page.evaluate(()=>location.hash)).toBe('#nothing-here');
});

test('A link shared to Hearth opens recipe import with it filled in, and clears the share',async({page})=>{
 await start(page,'?share-title=Soup&share-text='+encodeURIComponent('Try this https://recipes.example/soup tonight'));
 await expect(page.locator('#recipeImportDialog')).toBeVisible();
 await expect(page.locator('#recipeImportUrl')).toHaveValue('https://recipes.example/soup');
 await expect(page.locator('[data-app=meals]').first()).toHaveAttribute('aria-current','page');
 await expect.poll(()=>page.evaluate(()=>location.search)).toBe('');
 await page.reload();
 await expect(page.locator('#recipeImportDialog')).toBeHidden();
});

test('Text shared to Hearth opens Quick Add with it',async({page})=>{
 await start(page,'?share-text='+encodeURIComponent('Milk, 2 cartons'));
 await expect(page.locator('#quickDialog')).toBeVisible();
 await expect(page.locator('#quickText')).toHaveValue('Milk, 2 cartons');
 await expect.poll(()=>page.evaluate(()=>location.search)).toBe('');
});

test('Sharing to Hearth while offline still opens the app',async({page,context})=>{
 await start(page,'');
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 await context.setOffline(true);
 await page.goto('/?share-text='+encodeURIComponent('Eggs'));
 await expect(page.locator('#quickDialog')).toBeVisible();
 await expect(page.locator('#quickText')).toHaveValue('Eggs');
 await context.setOffline(false);
});
