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
