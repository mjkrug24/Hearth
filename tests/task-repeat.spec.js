import {test,expect} from '@playwright/test';
import {openList} from './navigation.js';

test('A task can repeat every other week, and comes back two weeks later',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-09-15T12:00:00-05:00'));
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await openList(page,'tasks');
 await page.getByLabel('Task name',{exact:true}).fill('Recycling');await page.getByLabel('Task due date').fill('2026-09-15');
 await page.getByText('Priority & repeat',{exact:true}).click();await page.locator('#taskForm [name=repeat]').selectOption({label:'every other week'});
 if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/repeat.png'});
 await page.locator('#taskForm .primary').click();
 await expect(page.locator('#taskList')).toContainText('Repeats every other week');
 await page.locator('#taskList .item-open').first().click();await expect(page.locator('#itemRepeat')).toHaveValue('biweekly');await page.locator('#itemDialog [data-close]').first().click();
 await page.getByLabel('Complete Recycling',{exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).tasks.filter(t=>!t.done).map(t=>[t.due,t.repeat]))).toEqual([['2026-09-29','biweekly']]);
});
