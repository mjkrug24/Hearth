import {test,expect} from '@playwright/test';

test('Sync details retries unconfirmed household and personal changes independently',async({page})=>{
 const items=[],receipts=new Map(),attempts=[];
 let settingsAvailable=false,remoteSettings={};
 await page.clock.install({time:new Date('2026-12-03T16:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:'owner',email:'owner@example.com'}})));
 await page.route('**/api/realtime*',route=>route.abort());
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.route('**/api/hearth/snapshot',route=>route.fulfill({json:{
  household:{id:'shared-home',name:'Home',owner:'owner'},
  members:[{id:'owner',email:'owner@example.com'}],
  items,events:[],settings:remoteSettings
 }}));
 await page.route('**/api/hearth/apply',route=>{
  const operation=route.request().postDataJSON();
  attempts.push(operation.operationId);
  if(receipts.has(operation.operationId))return route.fulfill({json:receipts.get(operation.operationId)});
  const saved=operation.changes.map(change=>({...change.item,updated_at:'v1'}));
  items.push(...saved);
  receipts.set(operation.operationId,{items:saved,removed:[]});
  return route.fulfill({status:408,json:{message:'Request timed out'}});
 });
 await page.route('**/api/hearth/settings',route=>{
  if(!settingsAvailable)return route.fulfill({status:503,json:{message:'Settings temporarily unavailable'}});
  remoteSettings=route.request().postDataJSON();
  return route.fulfill({json:{}});
 });

 await page.goto('/');
 await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 await page.locator('[data-app=shopping]').click();
 await page.locator('#groceryForm [name=name]').fill('Rice');
 await page.locator('#groceryForm button.primary').click();
 await expect(page.locator('#homeStatus')).toContainText('Request timed out');
 await page.click('#homeStatus');
 const sync=page.locator('#syncDetails');
 await expect(sync).toContainText('Server response unconfirmed');
 await expect(sync).not.toContainText('No pending changes');
 await expect(sync.locator('[data-discard]')).toHaveCount(0);
 await sync.getByRole('button',{name:'Retry this change'}).click();
 await expect(sync).toContainText('No pending changes');
 expect(attempts).toHaveLength(2);
 expect(attempts[0]).toBe(attempts[1]);
 expect(items).toHaveLength(1);
 await page.keyboard.press('Escape');

 await page.locator('[data-app=meals]').click();
 await page.locator('#macroTargetsDetails summary').click();
 await page.fill('#macroTargetProtein','100');
 await page.fill('#macroTargetCarbs','140');
 await page.fill('#macroTargetFat','40');
 await page.locator('#macroTargetsForm button[type=submit]').click();
 await expect(page.locator('#homeStatus')).toContainText('Settings temporarily unavailable');
 await page.click('#homeStatus');
 await expect(sync).toContainText('Personal settings and logs');
 await expect(sync).not.toContainText('No pending changes');
 settingsAvailable=true;
 await sync.getByRole('button',{name:'Retry personal changes'}).click();
 await expect(sync).toContainText('No pending changes');
 expect(remoteSettings.macroTargets).toMatchObject({protein:100,carbs:140,fat:40});
});
