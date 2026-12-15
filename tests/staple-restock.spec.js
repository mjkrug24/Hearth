import {test,expect} from '@playwright/test';
import {openList,openApp} from './navigation.js';

test('Review a staple restock without duplicating groceries and retain the staple on reload',async({page})=>{
 await page.addInitScript(({pantry,groceries})=>{
  localStorage.setItem('hearth-guest','1');
  if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({pantry,groceries}));
 },{
  pantry:[{id:crypto.randomUUID(),kind:'pantry',name:'Milk',amount:.4,unit:'l'}],
  groceries:[
   {id:crypto.randomUUID(),kind:'groceries',name:'Milk',amount:.3,unit:'l',done:false},
   {id:crypto.randomUUID(),kind:'groceries',name:'Milk',amount:100,unit:'ml',done:true}
  ]
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await openList(page,'shopping');
 await page.locator('#shoppingTab-pantry').click();
 await page.locator('#stapleSettings summary').click();
 await page.locator('#stapleName').fill('Milk');
 await page.locator('#stapleMinimum').fill('1000');
 await page.locator('#stapleUnit').selectOption('ml');
 await page.locator('#stapleSave').click();
 await expect(page.locator('#stapleList')).toContainText('400 ml on hand · Minimum 1000 ml · 400 listed');
 await page.locator('#shoppingTab-list').click();
 await page.locator('#reviewStaples').click();
 const amount=page.getByLabel('Milk quantity',{exact:true});
 await expect(amount).toHaveValue('200');
 await amount.fill('100');
 await page.locator('#confirmPreview').click();
 await expect(page.locator('#previewDialog')).toBeHidden();
 await page.locator('#reviewStaples').click();
 await expect(amount).toHaveValue('100');
 await page.locator('#confirmPreview').click();
 await expect(page.locator('#reviewStaples')).toBeHidden();
 const shopping=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).groceries);
 expect(shopping.filter(row=>!row.done)).toMatchObject([{name:'Milk',amount:.5,unit:'l'}]);
 expect(shopping.filter(row=>row.done)).toMatchObject([{name:'Milk',amount:100,unit:'ml'}]);
 await page.reload();
 await page.locator('#shoppingTab-pantry').click();
 if(!await page.locator('#stapleSettings').evaluate(section=>section.open))await page.locator('#stapleSettings summary').click();
 await expect(page.locator('#stapleList')).toContainText('Minimum 1000 ml');
 await page.getByRole('button',{name:'Edit staple Milk'}).click();
 await page.locator('#stapleMinimum').fill('1200');
 await page.locator('#stapleSave').click();
 await expect(page.locator('#stapleList')).toContainText('Minimum 1200 ml');
 await page.getByRole('button',{name:'Remove staple Milk'}).click();
 await expect(page.locator('#stapleList')).toBeEmpty();
 await expect(page.locator('#reviewPantryStaples')).toBeHidden();
});
