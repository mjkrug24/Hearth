import {test,expect} from '@playwright/test';
import {sampleHouse,signedIn} from './security-fixture.js';

test.use({hasTouch:true,isMobile:true,viewport:{width:1280,height:672}});
test('Without internet a wall display says so plainly and keeps its layout',async({page,baseURL})=>{
 await signedIn(page,baseURL,{security:sampleHouse().answer});await page.goto('/');
 await page.locator('[data-app=tasks]').first().click();
 const status=page.locator('#homeStatus'),card=page.locator('#tasksPanel');await expect(status).toBeHidden();
 const before=(await card.boundingBox()).y;
 await page.route('https://example-security.supabase.co/**',route=>route.abort('internetdisconnected'));
 await page.reload();
 await expect(status).toHaveText('Offline · showing what’s saved here');
 expect((await card.boundingBox()).y).toBe(before);
 const box=await status.boundingBox(),settings=await page.locator('#settingsBtn').boundingBox();
 expect(box.y).toBeGreaterThanOrEqual(settings.y+settings.height-2);expect(box.y+box.height).toBeLessThanOrEqual(before+1);
 await page.screenshot({path:'test-results/offline-display.png'});
});
