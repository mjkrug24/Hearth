import {test,expect} from '@playwright/test';
import {sampleHouse,signedIn} from './security-fixture.js';

const project='https://example-security.supabase.co',publicKey='BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
async function setup(page,baseURL,{answer='granted'}={}){
 const asked=[];let device=null;
 await page.addInitScript(({answer})=>{
  let permission=localStorage.getItem('test-permission')||'default',now=localStorage.getItem('test-push')==='1';
  const keyOf=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const made=key=>({options:{applicationServerKey:key.buffer},toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/this',keys:{p256dh:'p'.repeat(87),auth:'a'.repeat(22)}}),endpoint:'https://fcm.googleapis.com/fcm/send/this',unsubscribe:async()=>{now=false;localStorage.removeItem('test-push');return true;}});
  const manager={getSubscription:async()=>now?made(keyOf(window.testKey)):null,subscribe:async({applicationServerKey})=>{now=true;localStorage.setItem('test-push','1');return made(applicationServerKey);}};
  Object.defineProperty(window,'Notification',{configurable:true,value:class{static get permission(){return permission;}static async requestPermission(){permission=answer;localStorage.setItem('test-permission',answer);return answer;}}});
  Object.defineProperty(navigator.serviceWorker,'ready',{configurable:true,value:Promise.resolve({pushManager:manager})});
 },{answer});
 await page.addInitScript(key=>{window.testKey=key;},publicKey);
 await signedIn(page,baseURL,{security:sampleHouse().answer});
 await page.route(project+'/rest/v1/rpc/hearth_push_device',route=>{
  const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Headers':'apikey, authorization, content-type'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  const request=route.request().postDataJSON().p_request;asked.push(request);
  if(request.action==='save')device={alarm:request.alarm,daily:request.daily,hour:request.hour};if(request.action==='remove')device=null;
  return route.fulfill({headers,json:{key:publicKey,device}});
 });
 await page.goto('/');await page.click('#settingsBtn');return asked;
}
test('One switch sets a phone up, and its choices are saved for it',async({page,baseURL})=>{
 const asked=await setup(page,baseURL);
 await page.locator('#notifyOn').check();await expect(page.locator('#notifyChoices')).toBeVisible();
 expect(asked.at(-1)).toMatchObject({action:'save',endpoint:'https://fcm.googleapis.com/fcm/send/this',alarm:true,daily:true,hour:8,zone:'America/Chicago'});
 await page.selectOption('#notifyHour','7');await expect.poll(()=>asked.at(-1).hour).toBe(7);
 await page.locator('#notifyDaily').uncheck();await expect(page.locator('#notifyHourRow')).toBeHidden();expect(asked.at(-1)).toMatchObject({daily:false,alarm:true});
 if(process.env.SHOTS){await page.locator('#notifyDaily').check();await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);await page.screenshot({path:process.env.SHOTS+'/settings-phone.png'});}
 // Opening Hearth again renews it without asking anything.
 const before=asked.length;await page.reload();await expect.poll(()=>asked.slice(before).map(a=>a.action)).toContain('save');
 await page.click('#settingsBtn');await page.locator('#notifyOn').uncheck();await expect(page.locator('#notifyChoices')).toBeHidden();expect(asked.at(-1).action).toBe('remove');
});
test('Saying no to the browser leaves it off and says how to change it',async({page,baseURL})=>{
 const asked=await setup(page,baseURL,{answer:'denied'});
 await page.locator('#notifyOn').click();await expect(page.locator('#notifyNote')).toContainText('blocked');
 await expect(page.locator('#notifyOn')).not.toBeChecked();expect(asked.filter(a=>a.action==='save')).toEqual([]);
});
test('A link from a notification opens the right page',async({page,baseURL})=>{
 await setup(page,baseURL);await page.goto('/#security');await page.reload();await expect(page.locator('#securityTitle')).toBeVisible();
 await page.goto('/#tasks');await expect(page.locator('#taskForm')).toBeVisible();
});
