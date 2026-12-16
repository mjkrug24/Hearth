import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {recipes} from '../recipes.js';

test('Settings downloads a backup of household and personal data without sign-in details',async({page})=>{
 const meal={id:'meal-1',kind:'meals',name:recipes[0].name,recipeId:recipes[0].id,servings:2,due:'2026-09-15',done:false};
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(meal=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({meals:[meal],groceries:[{id:'g1',kind:'groceries',name:'Milk'}],pantry:[]}));
  localStorage.setItem('hearth-favorites-device',JSON.stringify(['tacos']));
  localStorage.setItem('hearth-events',JSON.stringify([{id:'e1',title:'Dentist',start:'2026-09-16T09:00',end:'2026-09-16T10:00'}]));
  localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'secret-token'}));
 },meal);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('#settingsBtn').click();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download a backup'}).click()]);
 expect(download.suggestedFilename()).toBe('hearth-backup-2026-09-15.json');
 const text=await readFile(await download.path(),'utf8'),backup=JSON.parse(text);
 expect(backup).toMatchObject({app:'Hearth',format:1});
 expect(backup.household.meals.map(item=>item.id)).toEqual(['meal-1']);
 expect(backup.household.groceries.map(item=>item.name)).toEqual(['Milk']);
 expect(backup.personal.favorites).toEqual(['tacos']);
 expect(backup.calendar.localEvents.map(event=>event.title)).toEqual(['Dentist']);
 expect(text).not.toContain('secret-token');
 await expect(page.locator('#toast')).toHaveText('Backup downloaded.');
});

test('Restoring a backup adds what is missing and leaves current data alone',async({page})=>{
 const backup={app:'Hearth',format:1,exportedAt:'2026-09-10T12:00:00Z',
  household:{groceries:[{id:'g1',kind:'groceries',name:'Old milk name'},{id:'g2',kind:'groceries',name:'Coffee beans'}],tasks:[{id:'t1',kind:'tasks',name:'Renew passport',due:'2026-09-20'}]},
  personal:{macroLogs:[{id:'m1',date:'2026-09-15',name:'Oatmeal',macros:{protein:10,carbs:50,fat:5,calories:300}}],favorites:['tacos']},
  calendar:{localEvents:[{id:'e9',title:'Book club',date:'2026-09-17',start:'18:00',end:'19:00'}]}};
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({groceries:[{id:'g1',kind:'groceries',name:'Milk'}],pantry:[],meals:[],tasks:[]}));
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('#settingsBtn').click();
 let question='';
 page.once('dialog',dialog=>{question=dialog.message();dialog.accept();});
 await page.locator('#restoreBackupFile').setInputFiles({name:'hearth-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await expect(page.locator('#toast')).toHaveText('Backup restored.');
 expect(question).toBe('Restore 2 list items and recipes, 1 food log entry, 1 calendar event and 1 other saved setting from this backup from Sep 10, 2026? Nothing you have now is changed or removed.');
 const stored=await page.evaluate(()=>({
  home:JSON.parse(localStorage.getItem('hearth-home')),
  logs:JSON.parse(localStorage.getItem('hearth-macro-logs-device')),
  favorites:JSON.parse(localStorage.getItem('hearth-favorites-device')),
  events:JSON.parse(localStorage.getItem('hearth-events'))
 }));
 expect(stored.home.groceries.map(item=>item.name).sort()).toEqual(['Coffee beans','Milk']);
 expect(stored.home.tasks.map(item=>item.name)).toEqual(['Renew passport']);
 expect(stored.logs.map(entry=>entry.name)).toEqual(['Oatmeal']);
 expect(stored.favorites).toEqual(['tacos']);
 expect(stored.events.map(event=>event.title)).toEqual(['Book club']);

 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#restoreBackupFile').setInputFiles({name:'hearth-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await expect(page.locator('#toast')).toHaveText('Everything in this backup is already in Hearth.');
 await page.locator('#restoreBackupFile').setInputFiles({name:'notes.json',mimeType:'application/json',buffer:Buffer.from('{"hello":1}')});
 await expect(page.locator('#toast')).toHaveText('This file is not a Hearth backup.');
});
