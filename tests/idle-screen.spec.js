import {test,expect} from '@playwright/test';

const day='2026-09-15',event=(title,date,time,end)=>({id:title,title,date,endDate:date,time,end});
async function start(page,{time='2026-09-15T14:07:20-05:00',minutes=5}={}){
 await page.clock.install({time:new Date(time)});
 await page.addInitScript(({events,minutes})=>{
  localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-idle-screen',JSON.stringify(minutes));localStorage.setItem('hearth-events',JSON.stringify(events));
  window.wakes=0;Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{window.wakes++;return {addEventListener(){},release:async()=>{}};}}});
 },{minutes,events:[event('Breakfast',day,'08:00','09:00'),event('Dentist',day,'15:30','16:30'),event('Soccer','2026-09-16','18:00','19:00'),event('Far away','2026-09-29','10:00','11:00'),{id:'f',title:'Fair',date:'2026-09-14',endDate:'2026-09-18',allDay:true}]});
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await expect(page.locator('#homeWorkspace')).toBeVisible();
}
test('Left alone, a device shows the time, the month and what is next; one tap only wakes it',async({page})=>{
 await page.setViewportSize({width:1280,height:672});await start(page);
 const screen=page.locator('#idleScreen');await expect(screen).toBeHidden();
 await page.clock.runFor(4*60e3);await expect(screen).toBeHidden();
 await page.clock.runFor(70e3);await expect(screen).toBeVisible();
 await expect(page.locator('#idleTime')).toHaveText('2:12PM');await expect(page.locator('#idleDate')).toHaveText('Tuesday, September 15');
 // What is over is left out, and so is anything more than a week away.
 await expect(page.locator('#idleEvents strong')).toHaveText(['Fair','Dentist','Soccer']);
 await expect(page.locator('#idleEvents span')).toHaveText(['Today','3:30 PM','Tomorrow · 6 PM']);
 await expect(page.locator('.idle-grid .today')).toHaveText('15');
 await page.clock.runFor(61e3);await expect(page.locator('#idleTime')).toHaveText('2:13PM');
 expect(await page.evaluate(()=>window.wakes)).toBeGreaterThan(0);
 const button=await page.locator('.topbar').getByRole('button',{name:'Calendar',exact:true}).boundingBox();
 await page.mouse.click(button.x+button.width/2,button.y+button.height/2);
 await expect(screen).toBeHidden();await expect(page.locator('#homeWorkspace')).toBeVisible();
});
test('It stays away while something is open or half typed, and when it is off',async({page})=>{
 await start(page);await page.click('#settingsBtn');await page.clock.runFor(8*60e3);await expect(page.locator('#idleScreen')).toBeHidden();
 await page.locator('#idleOn').uncheck();await page.click('#settingsDialog [data-close]');
 await page.clock.runFor(8*60e3);await expect(page.locator('#idleScreen')).toBeHidden();
 await page.click('#settingsBtn');await page.click('#idlePreview');await expect(page.locator('#idleScreen')).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.locator('#idleScreen')).toBeHidden();
});
for(const [name,width,height] of [['wall',1280,672],['wide',1920,1080],['tablet',800,1280],['phone',390,844]])test(`Everything fits on a ${name}, day and night`,async({page})=>{
 await page.setViewportSize({width,height});await start(page);
 for(const night of [false,true]){
  if(night)await page.clock.setSystemTime(new Date('2026-09-15T22:58:30-05:00'));
  await page.clock.runFor(6*60e3);await expect(page.locator('#idleScreen')).toBeVisible();
  await expect(page.locator('#idleScreen')).toHaveClass(night?/night/:/idle-screen$/);
  const out=await page.locator('#idleScreen').evaluate(el=>[...el.querySelectorAll('#idleTime,#idleDate,#idleEvents li,#idleMonth')].filter(e=>e.checkVisibility()).filter(e=>{const r=e.getBoundingClientRect();return r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1;}).map(e=>e.id||e.textContent));
  expect(out).toEqual([]);
  // The time is one line of text, so it is measured by its words rather than its box.
  expect(await page.locator('#idleTime').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);const words=range.getBoundingClientRect(),month=document.querySelector('#idleMonth').getBoundingClientRect();return words.right<=month.left||words.bottom<=month.top;})).toBe(true);
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/idle-${name}-${night?'night':'day'}.png`});
 }
});
for(const theme of ['light','dark'])test(`At night the clock keeps the ${theme} theme and only dims`,async({page})=>{
 await page.addInitScript(theme=>localStorage.setItem('hearth-theme',JSON.stringify(theme)),theme);
 await page.setViewportSize({width:1280,height:672});await start(page,{time:'2026-09-15T22:58:30-05:00'});
 await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);await page.clock.runFor(6*60e3);
 const screen=page.locator('#idleScreen');await expect(screen).toHaveClass(/night/);
 const [clock,app]=await page.evaluate(()=>['#idleScreen','body'].map(s=>getComputedStyle(document.querySelector(s)).getPropertyValue('--page').trim()));
 expect(clock).toBe(app);expect(await screen.evaluate(el=>getComputedStyle(el).filter)).toBe('brightness(0.7)');
 if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/clock-night-${theme}.png`});
});
