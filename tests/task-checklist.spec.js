import {test,expect} from '@playwright/test';
import {openList,openApp} from './navigation.js';

const firstDate='2026-12-14',nextDate='2026-12-21';
const chore='Kitchen reset';

test('A recurring chore keeps checked steps through edits and opens the next round unchecked',async({page})=>{
 await page.clock.install({time:new Date(firstDate+'T17:00:00Z')});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await openList(page,'tasks');
 const form=page.locator('#taskForm');
 await form.getByLabel('Task name').fill(chore);
 await form.getByLabel('Task due date').fill(firstDate);
 await form.locator('summary').filter({hasText:'Assignment & repeat'}).click();
 await form.locator('select[name=repeat]').selectOption('weekly');
 await form.locator('.task-checklist-editor summary').click();
 await form.locator('#taskCreateChecklist').fill('Wipe counters\nTake out trash');
 await form.getByRole('button',{name:'Add',exact:true}).click();

 const checklist=page.locator('#taskList .task-checklist');
 await expect(checklist.locator('summary')).toContainText('0 of 2');
 await checklist.locator('summary').click();
 await checklist.getByLabel('Wipe counters').check();
 await expect(checklist.locator('summary')).toContainText('1 of 2');
 await expect(checklist.getByLabel('Wipe counters')).toBeChecked();

 await page.locator('#taskList [data-task-menu]').click();
 await page.locator('#taskList [data-edit-item]').click();
 const editor=page.locator('#itemDialog');
 await editor.locator('.task-checklist-editor summary').click();
 await editor.locator('#taskEditChecklist').fill('Take out trash\nWipe counters');
 await editor.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(editor).toBeHidden();
 await expect(checklist.getByLabel('Wipe counters')).toBeChecked();
 await expect(checklist.getByLabel('Take out trash')).not.toBeChecked();

 await page.getByLabel('Complete '+chore,{exact:true}).click();
 await expect(checklist.locator('summary')).toContainText('Last completed by Me (this device)');
 await expect(checklist.locator('summary')).toContainText('0 of 2');
 const tasks=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).tasks);
 expect(tasks.find(task=>task.due===firstDate).checklist.every(step=>step.done)).toBe(true);
 expect(tasks.find(task=>task.due===nextDate)).toMatchObject({lastCompletedBy:'device',checklist:[
  {label:'Take out trash',done:false},{label:'Wipe counters',done:false}
 ]});
});
