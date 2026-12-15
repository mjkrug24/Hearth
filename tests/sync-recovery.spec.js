import {test,expect} from '@playwright/test';
import {openList,openApp} from './navigation.js';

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
 await openList(page,'shopping');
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

test('Two devices merge distinct food logs and review a conflicting food edit',async({browser,baseURL})=>{
 const date='2026-12-03',macros={protein:5,carbs:27,fat:3};
 let remote={settingsVersion:'v1',settings:{macroLogs:[{
  id:'oatmeal',name:'Oatmeal',date,servings:1,perServing:macros,macros,createdAt:`${date}T15:00:00Z`
 }]}};
 let version=1,staleWrites=0;
 const heldSnapshots=new Map();
 const contexts=await Promise.all([1,2].map(()=>browser.newContext({baseURL,timezoneId:'America/Chicago'})));

 async function openMeals(page){
  await page.clock.install({time:new Date(`${date}T16:00:00Z`)});
  await page.addInitScript(()=>localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:'owner',email:'owner@example.com'}})));
  await page.route('**/api/realtime*',route=>route.abort());
  await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
  await page.route('**/api/hearth/snapshot',route=>route.fulfill({json:{
   household:{id:'shared-home',name:'Home',owner:'owner'},members:[{id:'owner',email:'owner@example.com'}],
   items:[],events:[],...(heldSnapshots.get(page)||remote)
  }}));
  await page.route('**/api/hearth/settings',route=>{
   const body=route.request().postDataJSON();
   if(body.protocol!==1)return route.fulfill({status:400,json:{message:'Expected a revisioned settings write.'}});
   if(body.expectedVersion!==remote.settingsVersion){
    staleWrites++;
    heldSnapshots.delete(page);
    return route.fulfill({status:409,json:{message:'Personal settings changed on another device.'}});
   }
   remote={settingsVersion:`v${++version}`,settings:body.settings};
   return route.fulfill({json:remote});
  });
  await page.goto('/');
  await page.locator('[data-app=meals]').click();
  await expect(page.locator('#macroLogList')).toContainText('Oatmeal');
  await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 }

 async function logFood(page,name){
  const manual=page.locator('.macro-manual');
  if(!await manual.evaluate(details=>details.open))await manual.locator('summary').click();
  await page.fill('#macroManualName',name);
  await page.fill('#macroManualProtein','8');
  await page.fill('#macroManualCarbs','10');
  await page.fill('#macroManualFat','3');
  await page.locator('#macroManualForm button[type=submit]').click();
  await expect(page.locator('#macroLogList')).toContainText(name);
 }

 async function editOatmeal(page,name){
  await page.locator('[data-edit-macro="oatmeal"]').click();
  await page.fill('#macroEntryName',name);
  await page.click('#macroEntrySave');
  await expect(page.locator('#macroEntryDialog')).toBeHidden();
 }

 const names=()=>remote.settings.macroLogs.map(entry=>entry.name).sort();
 try{
  const [first,second]=await Promise.all(contexts.map(context=>context.newPage()));
  await Promise.all([openMeals(first),openMeals(second)]);

  // Hold the second device's snapshot until the server rejects its outdated revision.
  heldSnapshots.set(second,remote);
  await logFood(first,'Apple');
  await expect.poll(names).toEqual(['Apple','Oatmeal']);
  await logFood(second,'Yogurt');
  await expect.poll(names).toEqual(['Apple','Oatmeal','Yogurt']);
  expect(staleWrites).toBe(1);
  await expect(second.locator('#macroLogList')).toContainText('Apple');
  await expect(second.locator('#homeStatus')).toHaveText('Household synced');

  await first.reload();
  await expect(first.locator('#macroLogList')).toContainText('Yogurt');
  heldSnapshots.set(second,remote);
  await editOatmeal(first,'Oatmeal with berries');
  await expect.poll(names).toEqual(['Apple','Oatmeal with berries','Yogurt']);
  await editOatmeal(second,'Oatmeal with raisins');
  await second.click('#homeStatus');
  const sync=second.locator('#syncDetails');
  const useSynced=sync.getByRole('button',{name:'Use synced versions'});
  await expect(useSynced).toBeVisible();
  await expect(sync).toContainText('Oatmeal');
  expect(names()).toEqual(['Apple','Oatmeal with berries','Yogurt']);
  await second.keyboard.press('Escape');
  await logFood(second,'Banana');

  await second.click('#homeStatus');
  await useSynced.click();
  await expect(sync).toContainText('No pending changes');
  await expect.poll(names).toEqual(['Apple','Banana','Oatmeal with berries','Yogurt']);
  await second.keyboard.press('Escape');
  await expect(second.locator('#macroLogList')).toContainText('Oatmeal with berries');
  await expect(second.locator('#macroLogList')).not.toContainText('Oatmeal with raisins');

  remote={settingsVersion:`v${++version}`,settings:{...remote.settings,macroTargets:{protein:100,carbs:150,fat:50}}};
  await second.clock.fastForward(16000);
  const targets=second.locator('#macroTargetsForm');
  await second.locator('#macroTargetsDetails summary').click();
  await expect(targets.locator('#macroTargetProtein')).toHaveValue('100');
  await targets.locator('#macroTargetProtein').fill('110');
  remote={settingsVersion:`v${++version}`,settings:{...remote.settings,macroTargets:{protein:120,carbs:150,fat:50}}};
  await second.clock.fastForward(16000);
  await expect(second.locator('#macroTargetSummary')).toContainText('120 P');
  await expect(targets.locator('#macroTargetProtein')).toHaveValue('110');
  await targets.locator('button[type=submit]').click();
  await expect(second.locator('#loadSyncedTargets')).toBeVisible();
  expect(remote.settings.macroTargets.protein).toBe(120);
  await second.click('#loadSyncedTargets');
  await expect(targets.locator('#macroTargetProtein')).toHaveValue('120');
 }finally{
  await Promise.all(contexts.map(context=>context.close()));
 }
});
