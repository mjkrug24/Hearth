import {test,expect} from '@playwright/test';
import {openList} from './navigation.js';

test('one hosted Google sign-in loads calendars and household sync',async({page,baseURL})=>{
 const project='https://hearth-test.supabase.co';
 const account={id:'hosted-owner',email:'owner@example.com'};
 const cloud={items:[],settings:{},settingsVersion:null};
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let exchanges=0,authorizations=0,offline=false,slowGoogle=false;
 await page.route('**/api/backend-config',route=>offline?route.abort():route.fulfill({json:{provider:'supabase',url:project,publicKey:'sb_publishable_test',googleCalendar:true}}));
 await page.route('**/api/oauth/hosted',route=>{
  const request=route.request();
  expect(request.method()).toBe('POST');
  const body=request.postDataJSON();
  expect(body.auth_code).toBe('fake-auth-code');
  expect(body.code_verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  exchanges++;
  return route.fulfill({json:{access_token:'hosted-token',refresh_token:'hosted-refresh',expires_in:3600,user:account,calendarConnected:true}});
 });
 await page.route('**/api/google/status',async route=>{
  if(offline)return route.abort();
  while(slowGoogle)await new Promise(done=>setTimeout(done,50));
  if(route.request().method()==='DELETE')return route.fulfill({status:204});
  const connected=exchanges>0&&route.request().headers().authorization==='Bearer hosted-token';
  return route.fulfill({json:{connected,configured:true,account:connected?account.email:null}});
 });
 await page.route('**/api/google/events?*',route=>{
  if(offline)return route.abort();
  expect(route.request().headers().authorization).toBe('Bearer hosted-token');
  return route.fulfill({json:{calendars:[{id:account.email,name:'Work calendar',primary:true,accessRole:'owner'}],
   events:[{id:'calendar-event',googleEventId:'fixture',googleCalendarId:account.email,title:'Fixture meeting',date:today,allDay:true}]}});
 });
 await page.route(project+'/**',async route=>{
  const request=route.request();
  const url=new URL(request.url());
  const headers={
   'Access-Control-Allow-Origin':new URL(baseURL).origin,
   'Access-Control-Allow-Headers':'apikey, authorization, content-type',
   'Access-Control-Allow-Methods':'GET, POST, OPTIONS'
  };
  if(offline)return route.abort();
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.pathname==='/auth/v1/authorize'){
   const returnTo=new URL(url.searchParams.get('redirect_to'));
   expect(returnTo.origin).toBe(new URL(baseURL).origin);
   expect(url.searchParams.get('provider')).toBe('google');
   expect(url.searchParams.get('code_challenge')).toBeTruthy();
   expect(url.searchParams.get('scopes')).toBe('https://www.googleapis.com/auth/calendar');
   expect(url.searchParams.get('access_type')).toBe('offline');
   expect(url.searchParams.get('prompt')).toBe('consent');
   authorizations++;
   returnTo.searchParams.set('code','fake-auth-code');
   return route.fulfill({status:302,headers:{...headers,Location:returnTo.href}});
  }
  expect(request.headers().authorization).toBe('Bearer hosted-token');
  if(url.pathname.endsWith('/hearth_snapshot')){
   return route.fulfill({headers,json:{household:{id:'house',name:'Hosted Hearth',owner:account.id},members:[account],events:[],...cloud}});
  }
  if(url.pathname.endsWith('/hearth_apply')){
   const op=request.postDataJSON().p_operation;
   expect(op.household).toBe('house');
   expect(op.operationId).toBeTruthy();
   const items=op.changes.map(({item})=>({...item,updated_at:'first-revision'}));
   cloud.items.push(...items);
   return route.fulfill({headers,json:{items,removed:[]}});
  }
  if(url.pathname.endsWith('/hearth_save_settings')){
   cloud.settings=request.postDataJSON().p_request.settings;cloud.settingsVersion=String(Number(cloud.settingsVersion||0)+1);
   return route.fulfill({headers,json:{settings:cloud.settings,settingsVersion:cloud.settingsVersion}});
  }
  if(url.pathname.endsWith('/logout'))return route.fulfill({status:204,headers});
  return route.fulfill({status:404,headers,json:{message:'Unexpected mock request'}});
 });
 await page.goto('/');
 await expect(page.locator('#authGoogleBtn')).toBeVisible();
 await expect(page.locator('#authEmail')).toBeHidden();
 await page.click('#authGoogleBtn');
 await expect(page.locator('#authOverlay')).toBeHidden();
 await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 expect(exchanges).toBe(1);
 // Opening straight on the calendar while signed in shows this month, not the earliest one loaded.
 await page.locator('[data-app=calendar]').first().click();await page.selectOption('#viewSelect','month');
 const thisMonth=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'}).format(new Date());
 for(let opened=0;opened<2;opened++){
  await page.reload();await expect(page.locator('#calendarContent')).toContainText('Fixture meeting');await page.waitForTimeout(600);
  await expect(page.locator('#periodTitle')).toHaveText(thisMonth);await expect(page.locator('.day-cell.today')).toBeInViewport();
 }
 await page.locator('[data-app=home]').first().click();
 expect(new URL(page.url()).searchParams.has('code')).toBe(false);
 await page.click('#pbAccountBtn');
 await expect(page.locator('#pbUserEmail')).toHaveText(account.email);
 await expect(page.locator('#signInBtn')).toBeHidden();
 await expect(page.locator('#accountStatus')).toContainText('Google Calendar is connected');
 await page.keyboard.press('Escape');
 await page.locator('[data-app=calendar]').click();
 await expect(page.locator('.calendar-row')).toContainText('Work calendar');
 await expect(page.locator('.event-chip').filter({hasText:'Fixture meeting'})).toBeVisible();
 await openList(page,'shopping');
 await page.locator('#groceryForm [name=name]').fill('Olive oil');
 await page.locator('#groceryForm button.primary').click();
 await expect.poll(()=>cloud.items.map(item=>item.name)).toEqual(['Olive oil']);
 await page.reload();
 await expect(page.locator('#groceryList')).toContainText('Olive oil');
 await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 await expect(page.locator('#connectBtn')).toHaveText('Sync now');
 // An order sent by the Send to Hearth bookmark stays open while Google finishes connecting, until someone answers.
 const order='/#walmart-order='+encodeURIComponent(JSON.stringify([['172844767',2,'Great Value Large White Eggs, 18 Count']]));
 await page.evaluate(()=>{for(const key of Object.keys(localStorage))if(/calendar-cache|account-cache/.test(key))localStorage.removeItem(key);});
 slowGoogle=true;await page.goto('about:blank');await page.goto(order);
 const sent=page.locator('#walmartOrderDialog');await expect(sent).toContainText('1 product found.');
 slowGoogle=false;await expect(page.locator('#connectBtn')).toHaveText('Sync now');await page.waitForTimeout(500);await expect(sent).toBeVisible();
 // A reload before answering brings it back.
 await page.reload();await expect(sent).toContainText('1 product found.');await expect(page.locator('#connectBtn')).toHaveText('Sync now');
 await sent.getByRole('button',{name:'Remember these products'}).click();await expect(sent).toBeHidden();
 await expect.poll(()=>cloud.settings.walmartProducts?.[0]?.item).toBe('172844767');
 await page.reload();await expect(page.locator('#connectBtn')).toHaveText('Sync now');await expect(sent).toBeHidden();
 // People share this account: add one, log their food and targets, and find them again after a reload.
 await page.click('#pbAccountBtn');await expect(page.locator('#accountDialog')).not.toContainText(/invitation/i);
 await page.click('#managePeople');await page.locator('#personName').fill('Emilee');await page.click('#addPersonName');await page.keyboard.press('Escape');
 await page.locator('[data-app=meals]').click();
 await page.locator('[data-log-for=Emilee]').click();await page.locator('#macroManualName').fill('Soup');
 for(const part of ['Protein','Carbs','Fat'])await page.locator('#macroManual'+part).fill('10');
 await page.locator('.macro-manual-save').click();
 await page.locator('#macroTargetsDetails summary').click();
 for(const part of ['Protein','Carbs','Fat'])await page.locator('#macroTarget'+part).fill('100');
 await page.getByRole('button',{name:'Save targets'}).click();
 await page.locator('#bodyWeightInput').fill('140');await page.click('#bodyWeightSave');
 await expect.poll(()=>[cloud.settings.macroLogs?.[0]?.person,cloud.settings.peopleTargets?.Emilee?.protein,cloud.settings.peopleWeights?.[0]?.person]).toEqual(['Emilee',100,'Emilee']);
 await page.evaluate(()=>{for(const key of Object.keys(localStorage))if(/people-(targets|weights)|macro-logs/.test(key))localStorage.removeItem(key);});
 await page.reload();
 await expect(page.locator('.macro-person').nth(1)).toContainText('Soup');await expect(page.locator('.macro-person').nth(1)).toContainText('of 100 g');
 await expect(page.locator('#bodyWeightTrend')).toContainText('140 lb');
 expect(authorizations).toBe(1);
 offline=true;
 await page.reload();
 await expect(page.locator('#groceryList')).toContainText('Olive oil');
 await expect(page.locator('#pbAccountText')).toHaveText('owner');
 await expect(page.locator('#homeStatus')).toContainText('Offline · showing what’s saved here');
 await page.locator('[data-app=calendar]').click();
 await expect(page.locator('.event-chip').filter({hasText:'Fixture meeting'})).toBeVisible();
 await page.click('#pbAccountBtn');
 await page.click('#pbDisconnectBtn');
 await expect(page.locator('#authOverlay')).toBeVisible();
 await page.click('#authGuestBtn');
 await expect(page.locator('.event-chip').filter({hasText:'Fixture meeting'})).toHaveCount(0);
});
