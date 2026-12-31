import {test,expect} from '@playwright/test';
import {openList} from './navigation.js';
async function recipeOption(page,id){if(!await page.locator('#recipeOptions').evaluate(element=>element.open))await page.locator('#recipeOptions summary').click();await page.click('#'+id);}
const calendars=[{id:'mine',name:'Personal',accessRole:'owner',primary:true,backgroundColor:'#1967d2',foregroundColor:'#ffffff'},{id:'work',name:'Work calendar',accessRole:'writer',backgroundColor:'#33aa55',foregroundColor:'#000000'}];
const day='2026-09-15';
const work={id:'work::1',googleEventId:'1',googleCalendarId:'work',title:'Work shift',date:day,endDate:day,time:'08:00',end:'17:00',startDateTime:day+'T13:00:00Z',endDateTime:day+'T22:00:00Z',allDay:false,eventType:'default',etag:'a'};
async function setup(page,connected=true){
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');});
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.route('**/api/google/events?*',r=>r.fulfill({json:{calendars,events:[work,{...work,id:'mine::2',googleEventId:'2',googleCalendarId:'mine',title:'Lunch',startDateTime:day+'T17:00:00Z',endDateTime:day+'T18:00:00Z'}]}}));
 await page.goto('/');await expect(page.locator('#quickAddBtn')).toBeVisible();await page.getByRole('button',{name:'Calendar',exact:true}).click();await expect(page.locator('#syncStatus')).toContainText(connected?'Synced':'Sign in');
}
test('24h timeline and event geometry align; overlapping events split',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page);
 await page.selectOption('#viewSelect','day');await expect(page.locator('.timed-event')).toHaveCount(2);
 const geometry=await page.evaluate(()=>{const body=document.querySelector('.time-day').getBoundingClientRect(),event=[...document.querySelectorAll('.timed-event')].find(e=>e.textContent.includes('Work shift')).getBoundingClientRect(),label=document.querySelector('[data-hour="8"]').getBoundingClientRect();return {top:event.top-body.top,height:event.height,label:label.top+label.height/2-body.top,body:body.height,width:event.width,dayWidth:body.width,scroll:document.querySelector('#calendarContent').scrollHeight};});
 expect(geometry.top).toBe(480);expect(geometry.height).toBe(540);expect(geometry.label).toBeCloseTo(480,0);expect(geometry.body).toBe(1440);expect(geometry.width).toBeLessThan(geometry.dayWidth*.6);expect(geometry.scroll).toBeGreaterThan(1440);expect(errors).toEqual([]);
 await page.locator('#calendarContent').evaluate(e=>e.scrollTop=e.scrollHeight);
 await expect(page.locator('[data-hour="23"]')).toBeInViewport();
});
test('Calendar visibility survives sync and all unchecked means empty',async({page})=>{
 await setup(page);await page.locator('[data-calendar="work"]').uncheck();await page.locator('[data-calendar="mine"]').uncheck();await expect(page.locator('[data-event]')).toHaveCount(0);await page.click('#connectBtn');await expect(page.locator('[data-calendar="work"]')).not.toBeChecked();await expect(page.locator('[data-event]')).toHaveCount(0);
});
test('Google edit retains calendar, failed save leaves form open',async({page})=>{
 await setup(page);await page.locator('[data-event="work::1"]').first().click();await expect(page.locator('#eventCalendar')).toHaveValue('work');await expect(page.locator('#eventTime')).toHaveValue('08:00');
 let sent;await page.route('**/api/google/events',r=>{sent=r.request().postDataJSON();return r.fulfill({status:412,json:{error:'Changed in Google; sync and retry.'}});});
 await page.fill('#eventTitle','Work edited');await page.click('#saveEventBtn');await expect(page.locator('#eventError')).toContainText('Changed in Google');expect(sent.googleCalendarId).toBe('work');expect(sent.startDateTime).toBe(day+'T13:00:00.000Z');await expect(page.locator('#eventDialog')).toBeVisible();
});
test('Local creation validates overnight dates and no HTML executes',async({page})=>{
 await setup(page,false);await page.click('#createBtn');await page.fill('#eventTitle','<img src=x onerror=alert(1)>');await page.fill('#eventTime','23:00');await expect(page.locator('#eventEnd')).toHaveValue('00:00');await expect(page.locator('#eventEndDate')).toHaveValue('2026-09-16');await page.fill('#eventEndDate','2026-09-15');await page.fill('#eventEnd','01:00');await page.click('#saveEventBtn');await expect(page.locator('#eventError')).toContainText('End must be after start');await page.fill('#eventEndDate','2026-09-16');await page.click('#saveEventBtn');await expect(page.locator('#eventDialog')).not.toBeVisible();await expect(page.locator('.event-chip img')).toHaveCount(0);await expect(page.locator('.event-chip')).toHaveCount(2);
});
test('Navigation advances the correct period and the month view scrolls endlessly',async({page})=>{
 await setup(page,false);await page.selectOption('#viewSelect','day');await page.click('#nextBtn');await expect(page.locator('#periodTitle')).toContainText('16');await page.click('#todayBtn');await expect(page.locator('#periodTitle')).toContainText('15');await page.selectOption('#viewSelect','month');await page.click('#prevBtn');await expect(page.locator('#periodTitle')).toHaveText(/August 2026/);await expect(page.locator('[data-new-day="2026-08-31"]').first()).toBeVisible();
 const content=page.locator('#calendarContent'),cells=page.locator('.day-cell'),before=await cells.count();
 for(let i=0;i<4;i++){await content.evaluate(el=>el.scrollTop=el.scrollHeight);await page.waitForTimeout(150);}
 await expect.poll(()=>cells.count()).toBeGreaterThan(before);await expect(page.locator('#periodTitle')).not.toHaveText(/August 2026/);
 for(let i=0;i<4;i++){await content.evaluate(el=>el.scrollTop=0);await page.waitForTimeout(150);}
 await expect(page.locator('.day-cell[data-new-day="2026-03-01"]')).toHaveCount(1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('Household workflows and recipe details work; theme persists',async({page})=>{
 await setup(page,false);await page.getByRole('button',{name:'Home',exact:true}).click();
 await openList(page,'tasks');await page.getByLabel('Task name',{exact:true}).fill('Take out recycling');await page.locator('#taskForm button').click();await expect(page.locator('#taskList')).toContainText('Take out recycling');await page.selectOption('#taskFilter','all');await page.getByLabel('Complete Take out recycling').check();
 await openList(page,'shopping');await page.getByLabel('Grocery item',{exact:true}).fill('eggs');await page.locator('#groceryForm button').click();await page.getByRole('button',{name:'Meals',exact:true}).click();await page.locator('[data-meal-view=recipes]').click();await page.getByRole('button',{name:/Vegetable omelet/}).click();await expect(page.locator('#recipeDetails')).toContainText('Whisk 4 eggs');await recipeOption(page,'addIngredients');await page.click('#confirmPreview');await expect(page.locator('#groceryList')).toContainText('Spinach');
 await expect(page.locator('#themeBtn')).toHaveCount(0);await page.click('#settingsBtn');await page.selectOption('#themeSelect','dark');await page.getByRole('button',{name:'Close settings',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});
test('Add, view, scale, add ingredients, and delete custom recipe',async({page})=>{
 await setup(page,false);
 await page.getByRole('button',{name:'Home',exact:true}).click();
 await page.getByRole('button',{name:'Meals',exact:true}).click();await page.locator('[data-meal-view=recipes]').click();await page.click('#addRecipeBtn');
 await expect(page.locator('#customRecipeDialog')).toBeVisible();
 await page.fill('#customRecipeName','Garlic Butter Salmon');
 await page.fill('#customRecipeMinutes','20');
 await page.fill('#customRecipeServings','2');
 const amountInputs=page.locator('#customRecipeIngredientsList .ing-amount');
 const unitSelects=page.locator('#customRecipeIngredientsList .ing-unit');
 const nameInputs=page.locator('#customRecipeIngredientsList .ing-name');
 await amountInputs.nth(0).fill('2');
 await unitSelects.nth(0).selectOption('fillet');
 await nameInputs.nth(0).fill('salmon');
 await amountInputs.nth(1).fill('2');
 await unitSelects.nth(1).selectOption('clove');
 await nameInputs.nth(1).fill('garlic');
 await page.click('#addIngredientRowBtn');
 await amountInputs.nth(2).fill('2');
 await unitSelects.nth(2).selectOption('tbsp');
 await nameInputs.nth(2).fill('butter');
 await page.fill('#customRecipeSteps','Melt butter with minced garlic in skillet.\nCook salmon fillets for 4 minutes each side.\nServe warm.');
 await page.click('#saveCustomRecipeBtn');
 await expect(page.locator('#customRecipeDialog')).not.toBeVisible();
 const recipeBtn=page.getByRole('button',{name:/Garlic Butter Salmon/});
 await expect(recipeBtn).toBeVisible();
 await expect(recipeBtn.locator('.custom-badge')).toContainText('Custom');
 await recipeBtn.click();
 await expect(page.locator('#recipeDialog')).toBeVisible();
 await expect(page.locator('#recipeDetails')).toContainText('salmon fillet');
 await expect(page.locator('#recipeDetails')).toContainText('Melt butter with minced garlic');
 await page.locator('#recipeOptions summary').click();await expect(page.locator('#deleteRecipeBtn')).toBeVisible();
 await expect(page.locator('#editRecipeBtn')).toBeVisible();
 await page.fill('#recipeServings','4');
 await expect(page.locator('#recipeDetails')).toContainText('4 salmon fillets');
 await recipeOption(page,'addIngredients');await page.click('#confirmPreview');
 await expect(page.locator('#recipeDialog')).not.toBeVisible();
 await expect(page.locator('#groceryList')).toContainText('Salmon');
 await expect(page.locator('#groceryList')).toContainText('Butter');
 page.on('dialog',d=>d.accept());
 await recipeBtn.click();
 await recipeOption(page,'deleteRecipeBtn');
 await expect(page.locator('#recipeDialog')).not.toBeVisible();
 await expect(page.getByRole('button',{name:/Garlic Butter Salmon/})).toHaveCount(0);
});
test('Mobile navigation, settings and day timeline remain reachable',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,false);await page.click('#settingsBtn');await expect(page.locator('#settingsDialog')).toBeVisible();await page.getByRole('button',{name:'Close settings'}).click();await page.getByRole('button',{name:'Home',exact:true}).click();await expect(page.locator('#homeWorkspace')).toBeVisible();await page.getByRole('button',{name:'Calendar',exact:true}).click();await page.selectOption('#viewSelect','day');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
test('Server does not expose secrets or source through static routes',async({request})=>{for(const path of ['/.env','/.hearth-calendar-data.json','/.git/config','/server.js'])expect((await request.get(path)).status()).toBe(404);});
test('All-day rows do not shift the event-to-hour alignment',async({page})=>{
 await setup(page);await page.route('**/api/google/events?*',r=>r.fulfill({json:{calendars,events:[work,{id:'holiday',googleEventId:'h',googleCalendarId:'mine',title:'Holiday',allDay:true,date:day,endDate:'2026-09-16'}]}}));
 await page.selectOption('#viewSelect','day');await expect(page.locator('.all-day .event-chip')).toHaveCount(1);
 expect(await page.locator('.timed-event').evaluate(e=>e.getBoundingClientRect().top-e.parentElement.getBoundingClientRect().top)).toBe(480);
 await expect(page.locator('.time-day .event-chip')).toHaveCount(0);
});
test('Read-only events cannot be edited or deleted',async({page})=>{
 await setup(page);await page.route('**/api/google/events?*',r=>r.fulfill({json:{calendars:[{...calendars[1],accessRole:'reader'}],events:[work]}}));await page.click('#connectBtn');await page.locator('[data-event="work::1"]').click();await expect(page.locator('#eventTitle')).toBeDisabled();await expect(page.locator('#saveEventBtn')).not.toBeVisible();await expect(page.locator('#deleteBtn')).not.toBeVisible();
});
test('A resync replaces changed Google events without deleting remote events',async({page})=>{
 await setup(page);const deletes=[];page.on('request',r=>{if(r.method()==='DELETE')deletes.push(r.url());});await page.route('**/api/google/events?*',r=>r.fulfill({json:{calendars,events:[{...work,title:'Changed remotely'}]}}));await page.click('#connectBtn');await expect(page.locator('[data-event]')).toHaveCount(1);await expect(page.locator('[data-event]')).toContainText('Changed remotely');expect(deletes).toEqual([]);
});
test('Background sync preserves timeline focus, scroll, and drag controls',async({page})=>{
 await setup(page);
 let snapshots=0,remote=work,access='writer';
 await page.route('**/api/google/events?*',async route=>{
  snapshots++;
  await route.fulfill({json:{calendars:[calendars[0],{...calendars[1],accessRole:access}],events:[remote]}});
 });
 await page.selectOption('#viewSelect','day');
 await expect(page.locator('.timed-event')).toHaveCount(1);
 const event=page.locator('.timed-event[data-event="work::1"]'),content=page.locator('#calendarContent');
 await event.focus();
 const original=await event.elementHandle(),top=await content.evaluate(el=>el.scrollTop);
 const before=snapshots;
 await page.clock.fastForward(61000);
 await expect.poll(()=>snapshots).toBeGreaterThan(before);
 await expect(page.locator('#connectBtn')).toBeEnabled();
 expect(await original.evaluate(el=>el.isConnected)).toBe(true);
 await expect(event).toBeFocused();
 await expect(event.locator('.resize-handle')).toHaveCount(1);
 expect(await event.evaluate(el=>{
  const initial=el.getAttribute('style');
  el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientY:100}));
  document.dispatchEvent(new PointerEvent('pointermove',{clientY:150}));
  const moved=el.style.transform!=='',cancelled=document.dispatchEvent(new PointerEvent('pointercancel'));
  return moved&&cancelled&&el.getAttribute('style')===initial;
 })).toBe(true);

 remote={...work,title:'Updated shift'};
 await page.clock.fastForward(61000);
 await expect(event).toContainText('Updated shift');
 await expect(event).toBeFocused();
 expect(await content.evaluate(el=>el.scrollTop)).toBe(top);

 access='reader';
 await page.clock.fastForward(61000);
 await expect(event.locator('.resize-handle')).toHaveCount(0);
 await expect(event).toBeFocused();
});

test('Refresh keeps the focused occurrence and the open calendar color palette',async({page})=>{
 await setup(page);
 const trip={id:'mine::trip',googleEventId:'trip',googleCalendarId:'mine',title:'Trip',date:day,endDate:'2026-09-17',allDay:true};
 let title=trip.title,calendarName=calendars[0].name;
 await page.route('**/api/google/events?*',route=>route.fulfill({json:{calendars:[{...calendars[0],name:calendarName},calendars[1]],events:[{...trip,title}]}}));
 await page.click('#connectBtn');
 const event=page.locator('[data-event="mine::trip"][data-event-day="2026-09-16"]');
 await expect(event).toBeVisible();await event.focus();
 title='Trip updated';
 await page.clock.fastForward(61000);
 await expect(event).toHaveText(title);
 await expect(event).toBeFocused();

 const swatch=page.getByRole('button',{name:'Change color for Personal'});
 await swatch.focus();await swatch.press('Enter');
 const color=page.locator('.color-palette-popover [data-pick-color="1"]');
 await color.focus();
 calendarName='Home calendar';
 await page.clock.fastForward(61000);
 await expect(page.getByRole('button',{name:'Change color for Home calendar'})).toBeAttached();
 await expect(color).toBeVisible();await expect(color).toBeFocused();
});
test('Calendar color swatch opens palette and updates calendar and event colors',async({page})=>{
 await setup(page);
 const swatch=page.locator('[data-color-for="mine"]');
 await expect(swatch).toHaveCSS('opacity','0');await swatch.locator('..').hover();await expect(swatch).toHaveCSS('opacity','1');
 await swatch.locator('..').hover();await swatch.click();
 const popover=page.locator('.color-palette-popover');
 await expect(popover).toBeVisible();
 await expect(popover.locator('.palette-dot')).toHaveCount(10);
 await popover.locator('[data-pick-color="1"]').click();
 await expect(popover).not.toBeVisible();
 const lunchEvent=page.locator('[data-event="mine::2"]').first();
 await expect(lunchEvent).toHaveCSS('border-left-color','rgb(196, 69, 54)');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-calendar-colors')));
 expect(saved.mine).toBe(1);
 await page.click('#connectBtn');
 await expect(lunchEvent).toHaveCSS('border-left-color','rgb(196, 69, 54)');
 await swatch.locator('..').hover();await swatch.click();
 await expect(popover).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(popover).not.toBeVisible();
});
test('Visual review captures calendar, home and mobile dark mode',async({page})=>{
 await setup(page);await page.selectOption('#viewSelect','week');await page.screenshot({path:'test-results/calendar.png'});
 await page.getByRole('button',{name:'Home',exact:true}).click();await page.screenshot({path:'test-results/home.png'});
 await page.setViewportSize({width:390,height:844});await page.click('#settingsBtn');await page.selectOption('#themeSelect','dark');await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.screenshot({path:'test-results/mobile.png'});
});

test('PocketBase account UI connects, displays status, and disconnects', async({page})=>{
 await setup(page);
 await page.route('**/api/collections/users/auth-with-password', r => r.fulfill({
  status: 200,
  json: { token: 'mock-pb-token', record: { id: 'usr-pb-1', email: 'family@example.com' } }
 }));
 await page.route('**/api/hearth/snapshot',r=>r.fulfill({json:{household:{id:'test-home'},members:[],items:[],events:[],settings:{}}}));
 await page.route('**/api/hearth/settings',r=>r.fulfill({json:{}}));
 await page.route('**/api/collections/hearth_settings/records*', r => r.fulfill({
  status: 200,
  json: { items: [] }
 }));
 await page.route('**/api/collections/hearth_items/records*', r => r.fulfill({
  status: 200,
  json: { items: [] }
 }));
 await page.route('**/api/collections/hearth_events/records*', r => r.fulfill({
  status: 200,
  json: { items: [] }
 }));

 await page.click('#pbAccountBtn');
 await expect(page.getByRole('dialog',{name:'Account & household',exact:true})).toBeVisible();

 await expect(page.locator('#pbDisconnectedState')).toBeVisible();
 await expect(page.locator('#pbConnectedState')).not.toBeVisible();

 await page.fill('#pbEmailInput', '');
 await page.click('#pbSignInBtn');
 await expect(page.locator('#pbError')).toContainText('Please enter your email and password');

 await page.fill('#pbEmailInput', 'family@example.com');
 await page.fill('#pbPasswordInput', 'password123');
 await page.click('#pbSignInBtn');

 await expect(page.locator('#pbConnectedState')).toBeVisible();
 await expect(page.locator('#pbDisconnectedState')).not.toBeVisible();
 await expect(page.locator('#pbUserEmail')).toHaveText('family@example.com');

 await page.click('#pbDisconnectBtn');
 await expect(page.locator('#authOverlay')).toBeVisible();
 await expect(page.locator('#pbDisconnectedState')).not.toHaveClass('hidden');
 await expect(page.locator('#pbConnectedState')).not.toBeVisible();
});

test('First-visit login overlay supports guest access and the account dialog signs in', async({page})=>{
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(()=>{localStorage.clear();sessionStorage.clear();});
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.route('**/api/collections/users/auth-with-password', r => r.fulfill({
  status: 200,
  json: { token: 'mock-pb-token', record: { id: 'usr-pb-1', email: 'reader@example.com' } }
 }));
 await page.route('**/api/hearth/snapshot',r=>r.fulfill({json:{household:{id:'test-home'},members:[],items:[],events:[],settings:{}}}));
 await page.route('**/api/hearth/settings',r=>r.fulfill({json:{}}));
 await page.route('**/api/collections/hearth_settings/records*', r => r.fulfill({
  status: 200,
  json: { items: [] }
 }));
 await page.route('**/api/collections/hearth_items/records*', r => r.fulfill({
  status: 200,
  json: { items: [] }
 }));
 await page.route('**/api/collections/hearth_events/records*', r => r.fulfill({
  status: 200,
  json: { items: [] }
 }));

 await page.goto('/');
 await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
 await page.reload();

 // Auth overlay is visible on first visit
 const overlay = page.locator('#authOverlay');
 await expect(overlay).toBeVisible();
 await expect(page.locator('#authTitle')).toHaveText('Sign in to continue');
 await expect(page.locator('#authServerUrl')).toHaveValue(/ebook\.krugcloud\.com|localhost/);

 // Toggle between sign in and create account
 await page.click('#authToggleBtn');
 await expect(page.locator('#authTitle')).toHaveText('Create your account');
 await expect(page.locator('#authSubmitBtn')).toHaveText('Create Account');
 await page.click('#authToggleBtn');
 await expect(page.locator('#authTitle')).toHaveText('Sign in to continue');

 // Test guest button bypasses overlay
 await page.click('#authGuestBtn');
 await expect(overlay).not.toBeVisible();
 await expect(page.locator('#pbAccountText')).toHaveText('Sign In');

 // The topbar opens account details after guest access.
 await page.click('#pbAccountBtn');
 await expect(page.locator('#accountDialog')).toBeVisible();
 await expect(page.locator('#pbDisconnectedState')).toBeVisible();

 // Sign in with credentials from the account dialog.
 await page.fill('#pbEmailInput', 'reader@example.com');
 await page.fill('#pbPasswordInput', 'secretpass123');
 await page.click('#pbSignInBtn');

 // The connected account appears without reopening the entry overlay.
 await expect(overlay).not.toBeVisible();
 await expect(page.locator('#pbConnectedState')).toBeVisible();
 await expect(page.locator('#pbAccountText')).toHaveText('reader');
});

test('Google login button is present, displays app icon, and auto-bypasses overlay when connected', async({page})=>{
 await page.route('**/api/google/status', r => r.fulfill({json:{configured:true, connected:false}}));
 await page.route('**/api/household', r => r.fulfill({json:{shared:false, items:[]}}));
 await page.goto('/');
 await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
 await page.reload();

 const overlay = page.locator('#authOverlay');
 await expect(overlay).toBeVisible();

 // Check app icon on login screen and header brand
 const emblemImg = page.locator('.auth-emblem img');
 await expect(emblemImg).toHaveAttribute('src', '/icon.svg');
 const brandImg = page.locator('.brand img');
 await expect(brandImg).toHaveAttribute('src', '/icon.svg');

 // Check Google Sign In button
 const googleBtn = page.locator('#authGoogleBtn');
 await expect(googleBtn).toBeVisible();
 await expect(googleBtn).toContainText('Sign in with Google');

 // Simulate returning from successful Google OAuth
 await page.route('**/api/google/status', r => r.fulfill({
  json: {
   configured: true,
   connected: true,
   account: 'googleuser@gmail.com',
   members: [],
   partner: null,
   householdConfigured: false
  }
 }));
 await page.route('**/api/google/events*', r => r.fulfill({json:{calendars:[], events:[]}}));

 await page.goto('/?sync=connected');
 await expect(overlay).not.toBeVisible();
 await expect(page.locator('#pbAccountText')).toHaveText('googleuser');
});

test('Household calendar sharing modal displays members with permission selectors and updates access', async({page})=>{
 const shareCalls = [];
 await page.route('**/api/google/status', r => r.fulfill({
  json: {
   configured: true,
   connected: true,
   account: 'me@example.com',
   members: ['me@example.com', 'partner@example.com'],
   partner: 'partner@example.com',
   householdConfigured: true
  }
 }));
 await page.route('**/api/household', r => r.fulfill({json:{shared:false, items:[]}}));
 await page.route('**/api/google/events*', r => r.fulfill({
  json: {
   calendars: [
    { id: 'family-cal', name: 'Family Events', accessRole: 'owner', backgroundColor: '#234b3c', foregroundColor: '#ffffff' }
   ],
   events: []
  }
 }));
 await page.route('**/api/google/share*', async r => {
  if (r.request().method() === 'GET') {
   return r.fulfill({ json: { rules: [{ email: 'external@example.com', role: 'reader' }] } });
  }
  if (r.request().method() === 'POST') {
   shareCalls.push(r.request().postDataJSON());
   return r.fulfill({ json: { shared: true } });
  }
 });

 await page.goto('/');
 await page.evaluate(()=>{ localStorage.setItem('hearth-guest', '1'); });
 await page.reload();
 await page.getByRole('button', {name: 'Calendar', exact: true}).click();

 // Open share dialog via the cal-share-btn
 const shareBtn = page.locator('[data-share="family-cal"]').first();
 await expect(shareBtn).toBeVisible();
 await shareBtn.click();

 const dialog = page.locator('#shareDialog');
 await expect(dialog).toBeVisible();
 await expect(page.locator('#shareName')).toHaveText('Family Events');

 // Check household member row is present
 const partnerRow = page.locator('.household-share-row').filter({ hasText: 'partner@example.com' });
 await expect(partnerRow).toBeVisible();
 const select = partnerRow.locator('.share-role-select');
 await expect(select).toHaveValue('none');

 // Change partner's access to reader
 await select.selectOption('reader');
 await expect.poll(() => shareCalls.length).toBe(1);
 expect(shareCalls[0]).toEqual({
  calendar: 'family-cal',
  email: 'partner@example.com',
  role: 'reader'
 });

 // Check external share is shown
 await expect(page.locator('#sharingRules')).toContainText('external@example.com');
});

test('Google Calendar connection keeps the Hearth account separate', async({page})=>{
 await page.route('**/api/google/status', r => r.fulfill({
  json: {
   configured: true,
   connected: true,
   account: 'alex.hearth@gmail.com',
   members: ['alex.hearth@gmail.com'],
   partner: null,
   householdConfigured: false
  }
  }));
  await page.route('**/api/google/events*', r => r.fulfill({json:{calendars:[], events:[]}}));

  await page.goto('/?sync=connected');

  // Calendar access is enough to enter the app, without creating a Hearth account.
  await expect(page.locator('#authOverlay')).not.toBeVisible();
  await expect(page.locator('#pbAccountText')).toHaveText('alex.hearth');
  expect(await page.evaluate(() => localStorage.getItem('hearth-pb-auth'))).toBeNull();

 // Preferences remain separate from account and household controls
 await page.click('#settingsBtn');
 await expect(page.locator('#settingsDialog')).toBeVisible();
 await expect(page.locator('#themeSelect')).toBeVisible();
 await expect(page.locator('#defaultView')).toBeVisible();
 await expect(page.locator('#defaultView option')).toHaveText(['Month','Week','Day','Schedule']);
 await page.selectOption('#defaultView','week');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-settings')).view)).toBe('week');
 await expect(page.locator('#timezoneLabel')).toBeVisible();
 await expect(page.locator('#settingsDialog .keyboard-note')).toBeVisible();
  await expect(page.locator('#settingsDialog #pbSection, #settingsDialog #householdName, #settingsDialog #accountStatus')).toHaveCount(0);
 await expect(page.locator('#accountDialog')).not.toBeVisible();
 await page.getByRole('button',{name:'Close settings',exact:true}).click();

  // The account dialog shows a disconnected Hearth account and connected Google.
  await page.click('#pbAccountBtn');
  const accountDialog=page.getByRole('dialog',{name:'Account & household',exact:true});
  await expect(accountDialog).toBeVisible();
  await expect(accountDialog).toHaveAttribute('id','accountDialog');
  await expect(page.locator('#settingsDialog')).not.toBeVisible();
  await expect(page.locator('#pbDisconnectedState')).toBeVisible();
  await expect(page.locator('#pbConnectedState')).not.toBeVisible();
  await expect(page.locator('#accountStatus')).toContainText('Google Calendar is connected');
  await expect(page.locator('#signInBtn')).toHaveText('Switch Google account');
  await expect(page.locator('#disconnectBtn')).toBeVisible();
  await page.getByRole('button',{name:'Close account',exact:true}).click();
  await expect(accountDialog).not.toBeVisible();

  // Calendar access still permits local household workflows.
  await page.getByRole('button', {name: 'Home', exact: true}).click();
  await expect(page.locator('#dashboard')).toBeVisible();
 });

test('Duplicate turns an open event into a new one with the same details',async({page})=>{
 await setup(page,false);
 await page.click('#createBtn');
 await page.fill('#eventTitle','Piano lesson');await page.fill('#eventTime','16:00');await page.fill('#eventEnd','16:45');await page.locator('#eventMore summary').click();await page.fill('#eventLocation','Music school');
 await page.click('#saveEventBtn');
 await expect(page.locator('#eventDialog')).toBeHidden();
 await expect(page.locator('#duplicateEvent')).toBeHidden();
 // Opening a saved device event shows Save and Delete every time, not on alternate opens.
 for(let open=0;open<2;open++){
  await page.locator('.event-chip',{hasText:'Piano lesson'}).first().click();
  await expect(page.locator('#eventHeading')).toHaveText('Edit event');
  await expect(page.locator('#saveEventBtn')).toBeVisible();
  await expect(page.locator('#deleteBtn')).toBeVisible();
  if(!open)await page.getByRole('button',{name:'Cancel'}).click();
 }
 await page.getByRole('button',{name:'Duplicate'}).click();
 await expect(page.locator('#eventHeading')).toHaveText('Duplicate event');
 await expect(page.locator('#eventTitle')).toHaveValue('Piano lesson');
 await expect(page.locator('#eventTime')).toHaveValue('16:00');
 await expect(page.locator('#eventEnd')).toHaveValue('16:45');
 await expect(page.locator('#eventLocation')).toHaveValue('Music school');
 await expect(page.locator('#eventDate')).toBeFocused();
 await expect(page.locator('#deleteBtn')).toBeHidden();
 await page.fill('#eventDate','2026-09-22');await page.fill('#eventEndDate','2026-09-22');
 await page.click('#saveEventBtn');
 await expect(page.locator('#eventDialog')).toBeHidden();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-events')).filter(event=>event.title==='Piano lesson').map(event=>[event.date,event.time,event.end,event.location]).sort());
 expect(saved).toEqual([[day,'16:00','16:45','Music school'],['2026-09-22','16:00','16:45','Music school']]);
});

test('The sign-in screen fits small phones and scrolls to every option',async({page})=>{
 await page.setViewportSize({width:360,height:640});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 const overlay=page.locator('#authOverlay'),card=page.locator('#authCard');
 await expect(card).toBeVisible();
 // The password box has no dot placeholder that looks like a saved password.
 await expect(page.locator('#authPassword')).not.toHaveAttribute('placeholder',/•/);
 const box=await card.boundingBox();
 expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(360);
 const guest=page.getByRole('button',{name:'Continue on this device without syncing'});
 await guest.scrollIntoViewIfNeeded();
 await expect(guest).toBeInViewport();
 expect(await overlay.evaluate(element=>element.scrollTop)).toBeGreaterThan(0);
 await guest.click();
 await expect(overlay).toBeHidden();
});

test('Moving a new event\'s start carries its end along',async({page})=>{
 await setup(page,false);await page.click('#createBtn');
 await expect(page.locator('#eventTime')).toHaveValue('10:00');await expect(page.locator('#eventEnd')).toHaveValue('11:00');
 await page.fill('#eventEnd','11:30');
 await page.fill('#eventTime','14:00');
 await expect(page.locator('#eventEnd')).toHaveValue('15:30');
 const start=await page.locator('#eventDate').inputValue();
 const later=new Date(start+'T12:00:00Z');later.setUTCDate(later.getUTCDate()+2);const laterKey=later.toISOString().slice(0,10);
 await page.fill('#eventDate',laterKey);
 await expect(page.locator('#eventEndDate')).toHaveValue(laterKey);
 await expect(page.locator('#eventEnd')).toHaveValue('15:30');
 await page.fill('#eventTitle','Moved');await page.click('#saveEventBtn');
 await expect(page.locator('#eventDialog')).not.toBeVisible();
});

for(const size of [{name:'phone',width:390,height:844},{name:'desktop',width:1440,height:1000}])test(`A full day in the month view shows what fits and "+N more" (${size.name})`,async({page})=>{
 await page.setViewportSize({width:size.width,height:size.height});
 await page.addInitScript(d=>{const ev=(id,title,time,end)=>({id,title,date:d,endDate:d,time,end,allDay:false});localStorage.setItem('hearth-events',JSON.stringify([ev('e5','Soccer practice','17:30','19:00'),ev('e1','Standup','09:00','09:15'),ev('e3','Lunch with Sam','12:00','13:00'),ev('e2','Dentist','10:30','11:30'),ev('e4','Errands','15:00','16:00'),{id:'e0',title:'Trash day',date:d,endDate:'2026-09-16',allDay:true}]));},day);
 await setup(page,false);
 const cell=page.locator(`#calendarContent .day-cell[data-new-day="${day}"]`),more=cell.locator('.more-events');
 await expect(more).toBeVisible();
 const shown=cell.locator('.event-chip:visible');
 // All-day events first, then by start time; the visible chips plus "+N more" account for every event.
 await expect(shown.first()).toContainText('Trash day');
 await expect(shown.nth(1)).toContainText('Standup');
 const visible=await shown.count(),hidden=Number((await more.textContent()).match(/\+(\d+) more/)[1]);
 expect(visible+hidden).toBe(6);expect(visible).toBeGreaterThanOrEqual(2);
 expect(await cell.evaluate(element=>element.scrollHeight<=element.clientHeight+1)).toBe(true);
 await expect(more).toHaveAttribute('aria-label',/Show all 6 items on Tuesday, September 15/);
 await more.click();
 await expect(page.locator('#viewSelect')).toHaveValue('day');
 await expect(page.locator('#periodTitle')).toContainText('Sep 15');
 await expect(page.locator('.timed-event')).toHaveCount(5);
});

test('Schedule on a phone: the title clears the toolbar, titles line up, and a lone calendar is not named',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(d=>{const ev=(id,title,time,end)=>({id,title,date:d,endDate:d,time,end,allDay:false});localStorage.setItem('hearth-events',JSON.stringify([ev('s1','Standup','09:00','09:15'),ev('s2','Dentist','10:30','11:30'),{id:'s0',title:'Trash day',date:d,endDate:'2026-09-16',allDay:true}]));},day);
 await setup(page,false);
 await page.selectOption('#viewSelect','schedule');
 await expect(page.locator('#periodTitle')).toHaveText('Next 6 months');
 const title=await page.locator('#periodTitle').boundingBox(),actions=await page.locator('.calendar-actions').boundingBox();
 expect(title.x+title.width).toBeLessThanOrEqual(actions.x);
 const rows=page.locator('.agenda-event');await expect(rows).toHaveCount(3);
 const lefts=await rows.locator(':scope>span').evaluateAll(spans=>spans.map(span=>Math.round(span.getBoundingClientRect().left)));
 expect(new Set(lefts).size).toBe(1);
 await expect(rows.locator('small')).toHaveCount(0);
});
test('Schedule names the calendar when there is more than one',async({page})=>{
 await setup(page);
 await page.selectOption('#viewSelect','schedule');
 await expect(page.locator('.agenda-event',{hasText:'Work shift'})).toContainText('· Work calendar');
});

test('The calendar week title matches the meal week format',async({page})=>{
 await setup(page,false);
 await page.selectOption('#viewSelect','week');
 await expect(page.locator('#periodTitle')).toHaveText(/^Sep 13\s–\s19$/);
});

test('A new event shows the calendar picker and all-day note only when they apply',async({page})=>{
 await setup(page,false);
 await page.click('#createBtn');
 const picker=page.locator('#eventCalendar'),info=page.locator('#eventInfo');
 // On this device is the only calendar, so there is nothing to pick.
 await expect(picker).toBeHidden();
 await expect(info).toBeHidden();
 await page.locator('#allDay').check();
 await expect(info).toHaveText('All-day end dates include the selected last day.');
 await page.locator('#allDay').uncheck();
 await expect(info).toBeHidden();
 await page.fill('#eventTitle','Dentist');await page.click('#saveEventBtn');
 await expect(page.locator('#eventDialog')).toBeHidden();
 // Editing shows the calendar the event is on.
 await page.locator('.event,.chip,[data-event]',{hasText:'Dentist'}).first().click();
 await expect(page.locator('#eventHeading')).toHaveText('Edit event');
 await expect(picker).toBeVisible();
 await expect(info).toHaveText('The event stays on its original calendar.');
});

test('With Google connected, a new event can choose between calendars',async({page})=>{
 await setup(page);
 await page.click('#createBtn');
 await expect(page.locator('#eventCalendar')).toBeVisible();
});

test('On a narrow phone, editing an event keeps Cancel and Save together on one row',async({page})=>{
 await page.setViewportSize({width:360,height:780});
 await setup(page,false);
 await page.click('#createBtn');await page.fill('#eventTitle','Dentist');await page.click('#saveEventBtn');
 await expect(page.locator('#eventDialog')).toBeHidden();
 await page.locator('#viewSelect').selectOption('day');
 await page.locator('[data-event]',{hasText:'Dentist'}).first().click();
 await expect(page.locator('#eventHeading')).toHaveText('Edit event');
 const dialog=page.locator('#eventDialog');
 const [cancel,save]=await Promise.all([dialog.getByRole('button',{name:'Cancel'}).boundingBox(),dialog.getByRole('button',{name:'Save',exact:true}).boundingBox()]);
 expect(Math.abs(cancel.y-save.y)).toBeLessThan(2);
 expect(save.x).toBeGreaterThan(cancel.x);
});

test.describe('Settings on a touch phone',()=>{
 test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 test('groups calendar settings under Calendar and leaves out keyboard shortcuts',async({page})=>{
  await setup(page,false);
  await page.click('#settingsBtn');
  const dialog=page.locator('#settingsDialog');
  await expect(dialog.locator('h3:visible')).toHaveText(['Clock screen','People in your household','Calendar','Your data']);
  await expect(dialog).toContainText(/Times are shown in .+, this device's time zone\./);
  await expect(dialog.locator('.keyboard-note')).toBeHidden();
 });
});

test('On a phone the week view fits all seven days on screen',async({page})=>{
 await page.setViewportSize({width:360,height:780});
 await setup(page,false);
 await page.locator('#viewSelect').selectOption('week');
 const heads=page.locator('.timeline-day-head');
 await expect(heads).toHaveCount(7);
 const last=await heads.nth(6).boundingBox();
 expect(last.x+last.width).toBeLessThanOrEqual(360);
 expect(await page.locator('#calendarContent').evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
});

test('On a narrow phone no dialog field runs past the dialog edge or is too narrow to type in',async({page})=>{
 await page.setViewportSize({width:360,height:780});
 await setup(page,false);
 const overflowing=await page.evaluate(()=>{
  const out=[];
  for(const dialog of document.querySelectorAll('dialog')){
   try{dialog.showModal();}catch{continue;}
   for(const details of dialog.querySelectorAll('details'))details.open=true;
   const box=dialog.getBoundingClientRect(),style=getComputedStyle(dialog),right=box.right-parseFloat(style.paddingRight)-parseFloat(style.borderRightWidth);
   for(const field of dialog.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]),select,textarea,button')){
    if(!field.offsetParent)continue;
    const rect=field.getBoundingClientRect();
    if(rect.width&&rect.right>right+1)out.push(dialog.id+' '+(field.id||field.className));
    // Fields you type words into need room to show them, whatever the fonts.
    if(rect.width&&field.matches('input[type=text],input[type=email],input[type=password],input[type=url],input:not([type])')&&rect.width<120)out.push(dialog.id+' '+(field.id||field.className)+' is '+Math.round(rect.width)+'px wide');
   }
   dialog.close();
  }
  return out;
 });
 expect(overflowing).toEqual([]);
});
