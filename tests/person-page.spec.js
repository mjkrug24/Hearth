import {test,expect} from '@playwright/test';
import {signedIn,sampleHouse} from './security-fixture.js';

const day='2026-09-15',address='ab'.repeat(16);
const task=(id,name,x={})=>({id,kind:'tasks',name,due:day,person:'',assignedTo:'',revision:1,...x});
async function start(page,baseURL,{time='2026-09-15T17:40:00-05:00',on=true}={}){
 const house=sampleHouse(),live={sent:[],socket:null,applied:[]};
 await page.clock.install({time:new Date(time)});
 if(on)await page.addInitScript(()=>{if(localStorage.getItem('hearth-person-page')===null)localStorage.setItem('hearth-person-page','true');});
 await signedIn(page,baseURL,{security:house.answer});
 const project='https://example-security.supabase.co',headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Headers':'apikey, authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const items=[task('t1','Call the plumber',{person:'Mike'}),task('t2','Return the library books',{person:'Mike',due:'2026-09-13'}),task('t3','Book the dentist',{person:'Emilee'}),task('t4','Feed the fish',{person:'Ellie'}),task('t5','Take out the trash'),task('t7','Third one',{person:'Mike'}),task('t8','Fourth one',{person:'Mike'}),task('t9','Fifth one',{person:'Mike'}),task('t6','Later thing',{person:'Mike',due:'2026-09-20'})];
 await page.route(project+'/rest/v1/rpc/hearth_snapshot',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers}):route.fulfill({headers,json:{household:{id:'security-home',name:'Home',owner:'owner'},members:[{id:'owner',email:'owner@example.test'}],items,events:[],settings:{people:['Mike','Emilee','Ellie'],macroTargets:{protein:180,carbs:150,fat:70},peopleTargets:{Emilee:{protein:90,carbs:120,fat:50},Mike:{protein:180,carbs:150,fat:70}},macroLogs:[{id:'a',date:day,name:'Lunch',servings:1,person:'Mike',macros:{protein:62,carbs:70,fat:31}},{id:'b',date:day,name:'Soup',servings:1,person:'Emilee',macros:{protein:30,carbs:40,fat:12}}]},settingsVersion:'1'}}));
 await page.route(project+'/rest/v1/rpc/hearth_face_link',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers}):route.fulfill({headers,json:address}));
 await page.routeWebSocket(url=>url.pathname==='/realtime/v1/websocket',socket=>{
  live.socket=socket;live.joins=(live.joins||0);
  socket.onMessage(text=>{const message=JSON.parse(text);live.sent.push(message);if(message.event==='phx_join')live.joins++;
   if(['phx_join','heartbeat'].includes(message.event)&&!live.silent)socket.send(JSON.stringify({topic:message.topic,event:'phx_reply',ref:message.ref,payload:{status:'ok',response:{}}}));});
 });
 live.see=(...names)=>live.socket.send(JSON.stringify({topic:'realtime:hearth-seen:owner',event:'broadcast',ref:null,payload:{type:'broadcast',event:'seen',payload:{names}}}));
 await page.goto('/');await expect(page.locator('#homeWorkspace')).toBeVisible();await expect(page.locator('#dashboard')).toContainText('Call the plumber');
 if(on)await expect.poll(()=>live.joins).toBe(1);
 return live;
}
test('A recognized person gets their own tasks and nutrition, then the page goes away by itself',async({page,baseURL})=>{
 await page.setViewportSize({width:1280,height:672});const live=await start(page,baseURL),pane=page.locator('#personPage');
 const join=live.sent[0];expect(join.topic).toBe('realtime:hearth-seen:owner');expect(join.payload.config.private).toBe(true);expect(join.payload.access_token).toBe('valid-session');
 await page.clock.runFor(61e3);
 live.see('Emilee');await expect(pane).toBeVisible();await expect(page.locator('#personGreeting')).toHaveText('Good evening, Emilee');
 await expect(pane).toContainText('Book the dentist');await expect(pane).toContainText('Take out the trash');await expect(pane).not.toContainText('plumber');
 await expect(pane.getByRole('img',{name:/Protein: 30 of 90/})).toBeVisible();
 if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/person-one.png`});
 await page.clock.runFor(46e3);await expect(pane).toBeHidden();
 // The same person walking past again soon after isn't news; someone else is.
 live.see('Emilee');await page.clock.runFor(500);await expect(pane).toBeHidden();
 live.see('Ellie');await expect(pane).toBeVisible();await expect(pane).toContainText('Feed the fish');await expect(pane.locator('.person-food')).toHaveCount(0);
 if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/person-child.png`});
});
test('Two people share the page, tasks can be ticked there, and everything fits',async({page,baseURL})=>{
 await page.setViewportSize({width:1280,height:672});const live=await start(page,baseURL),pane=page.locator('#personPage');
 await page.clock.runFor(61e3);live.see('Emilee');live.see('Somebody Else');
 await expect(page.locator('.person-day')).toHaveCount(1);
 live.see('Mike Krug');
 // The account's owner has no name here, so the page knows Mike by the name added in Settings.
 await expect(page.locator('#personGreeting')).toHaveText('Good evening, Emilee and Mike');await expect(page.locator('.person-day')).toHaveCount(2);
 expect(await pane.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(0);
 if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/person-two.png`});
 await expect(pane).toContainText('Return the library books');await pane.getByLabel('Complete Call the plumber').click();
 await expect(pane).not.toContainText('Call the plumber');
 await page.click('#personClose');await expect(pane).toBeHidden();
});
test('It stays away while the display is in use, at night, on Security, and when it is off',async({page,baseURL})=>{
 const live=await start(page,baseURL),pane=page.locator('#personPage'),never=async()=>{live.see('Emilee');await page.clock.runFor(1000);await expect(pane).toBeHidden();};
 await page.mouse.click(600,5);await never();
 await page.clock.runFor(61e3);await page.click('#settingsBtn');await page.clock.runFor(61e3);await never();await page.click('#settingsDialog [data-close]');
 await page.evaluate(()=>document.querySelector('[data-app=security]').click());await page.clock.runFor(61e3);await never();
 await page.evaluate(()=>document.querySelector('[data-app=home]').click());await page.clock.setSystemTime(new Date('2026-09-15T23:10:00-05:00'));await page.clock.runFor(61e3);await never();
});
test('The switch connects this device, shows the address, and disconnects again',async({page,baseURL})=>{
 const live=await start(page,baseURL,{on:false});expect(live.socket).toBe(null);
 await page.click('#settingsBtn');await expect(page.locator('#personLinkRow')).toBeHidden();await page.locator('#personOn').check();
 await expect(page.locator('#personLink')).toHaveValue(new RegExp(`/api/seen/${address}$`));await expect.poll(()=>live.joins).toBe(1);
 await page.click('#personPreview');await expect(page.locator('#personPage')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('#personPage')).toBeHidden();
 await page.click('#settingsBtn');await page.locator('#personOn').uncheck();await expect(page.locator('#personLinkRow')).toBeHidden();
});
test('A line that goes quiet is opened again',async({page,baseURL})=>{
 const live=await start(page,baseURL);live.silent=true;
 await page.clock.runFor(26e3);await page.clock.runFor(26e3);live.silent=false;await page.clock.runFor(10e3);
 await expect.poll(()=>live.joins).toBe(2);
});
for(const [name,width,height] of [['phone',390,844],['wide',1920,1080]])test(`The page fits a ${name}`,async({page,baseURL})=>{
 await page.setViewportSize({width,height});const live=await start(page,baseURL);await page.clock.runFor(61e3);live.see('Emilee');
 await expect(page.locator('#personPage')).toBeVisible();expect(await page.locator('#personPage').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/person-${name}.png`});
});
