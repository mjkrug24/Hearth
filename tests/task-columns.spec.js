import {test,expect} from '@playwright/test';
import {openApp,openList} from './navigation.js';

test('Add a person, give them tasks, and see each person’s tasks beside the household’s',async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({tasks:[{id:'t1',kind:'tasks',name:'Mow the lawn',assignedTo:'device',done:false},{id:'t2',kind:'tasks',name:'Clean gutters',due:'2020-01-01',done:false}]}));});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await openList(page,'tasks');
 const column=name=>page.locator('section.task-column').filter({has:page.getByRole('heading',{name,exact:true})}),names=page.locator('.task-column h3');
 await expect(names).toHaveText(['Me','Household']);
 await expect(column('Me')).toContainText('Mow the lawn');await expect(column('Household')).toContainText('Clean gutters');
 await page.getByLabel('Add a person').fill('Emilee');await page.getByRole('button',{name:'Add column'}).click();
 await expect(names).toHaveText(['Me','Emilee','Household']);await expect(page.locator('#addPersonForm')).toHaveCount(0);
 const boxes=await Promise.all(['Me','Emilee','Household'].map(name=>column(name).boundingBox()));
 expect(new Set(boxes.map(box=>Math.round(box.y))).size).toBe(1);

 await page.getByRole('button',{name:'Add a task for Emilee'}).click();
 await expect(page.locator('#taskForm [name=name]')).toBeFocused();
 await page.keyboard.type('Book the vet');await page.locator('#taskForm .primary').click();
 await expect(column('Emilee')).toContainText('Book the vet');
 await page.locator('[data-task-menu=t2]').click();await page.getByRole('button',{name:'Give to Emilee'}).click();
 await expect(column('Emilee')).toContainText('Clean gutters');await expect(column('Household')).toContainText('Nothing to do.');
 await page.locator('[data-task-menu=t2]').click();await column('Emilee').locator('[data-edit-item=t2]').click();
 await expect(page.locator('#itemAssignee option:checked')).toHaveText('Emilee');
 await page.selectOption('#itemAssignee',{label:'Me'});await page.getByRole('button',{name:'Save changes'}).click();
 await expect(column('Me')).toContainText('Clean gutters');

 await page.reload();await expect(names).toHaveText(['Me','Emilee','Household']);await expect(column('Emilee')).toContainText('Book the vet');
 await openApp(page,'home');
 await expect(page.locator('.todo-list li',{hasText:'Clean gutters'}).locator('.task-for')).toHaveText('Me');
 await page.locator('#settingsBtn').click();await expect(page.locator('#peopleSetting')).toHaveValue('Emilee');
});
