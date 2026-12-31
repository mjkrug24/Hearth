import {test,expect} from '@playwright/test';
import {sampleHouse,signedIn} from './security-fixture.js';

async function open(page,baseURL){
 await page.addInitScript(()=>{
  window.said=[];
  Object.defineProperty(window,'speechSynthesis',{value:{cancel(){},speak(speech){window.said.push(speech.text);speech.onstart?.();}}});
 });
 const house=sampleHouse();await signedIn(page,baseURL,{security:house.answer});await page.goto('/');
 return house;
}
const said=page=>page.evaluate(()=>window.said);
const last=page=>expect.poll(async()=>(await said(page)).at(-1),{timeout:12000});

test('With announcements on, the alarm speaks on any page',async({page,baseURL})=>{
 test.setTimeout(75000);const house=await open(page,baseURL);
 await page.getByRole('button',{name:'Security',exact:true}).click();
 await page.getByRole('checkbox',{name:'Say alarm warnings out loud on this device'}).check();
 await last(page).toBe('Alarm announcements are on.');
 await page.getByRole('button',{name:'Arm Away'}).click();await last(page).toBe('Away alarm is turning on. You have 60 seconds to leave.');
 await page.locator('[data-app=home]').click();
 house.alarms[0].state='armed';await last(page).toBe('Away alarm is now on.');
 // Losing the connection and getting it back isn't news.
 const count=(await said(page)).length;house.fail='Hearth can’t reach Home Assistant.';await page.waitForTimeout(5000);house.fail=null;await page.waitForTimeout(5000);expect((await said(page)).length).toBe(count);

 Object.assign(house.alarms[0],{state:'pending',age:3});await last(page).toBe('Warning. You have 25 seconds to disarm the alarm.');
 // The last ten seconds get their own warning.
 await expect.poll(async()=>(await said(page)).at(-1),{timeout:20000}).toBe('10 seconds to disarm the alarm.');
 house.alarms[0].state='triggered';await last(page).toBe('Warning. The Away alarm has been triggered.');
 house.alarms[0].state='disarmed';await last(page).toBe('Away alarm is off.');
});
test('It is off until chosen, and asks for a tap after the page reloads',async({page,baseURL})=>{
 const house=await open(page,baseURL),wake=page.locator('#alarmVoiceWake');
 await expect(wake).toBeHidden();await page.getByRole('button',{name:'Security',exact:true}).click();
 const box=page.getByRole('checkbox',{name:'Say alarm warnings out loud on this device'});
 await expect(box).not.toBeChecked();await page.getByRole('button',{name:'Arm Away'}).click();await expect(page.locator('#securityStateTitle')).toHaveText('Arming…');expect(await said(page)).toEqual([]);
 house.alarms[0].state='disarmed';await box.check();await page.reload();
 await expect(wake).toBeVisible();await wake.click();await expect(wake).toBeHidden();
 await expect.poll(async()=>(await said(page))[0]).toBe('Alarm announcements are on.');
});
