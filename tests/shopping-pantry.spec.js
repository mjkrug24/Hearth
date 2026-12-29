import {test,expect} from '@playwright/test';
import {openList,showList} from './navigation.js';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
async function setup(page,width=1440){
 await page.setViewportSize({width,height:900});
 await page.addInitScript(()=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({groceries:[{id:'g1',kind:'groceries',name:'Milk',amount:1,unit:'gal',done:false}],pantry:[{id:'p1',kind:'pantry',name:'Milk',amount:1,unit:'gal'},{id:'p2',kind:'pantry',name:'Butter',amount:0,unit:'each'},{id:'p3',kind:'pantry',name:'Rice',amount:2,unit:'cup'}]}));});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await openList(page,'shopping');
}
const saved=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')));

test('Wide screens show what to buy beside the pantry; narrower ones switch with tabs',async({page})=>{
 await setup(page);
 const buy=page.locator('#groceriesPanel'),pantry=page.locator('#pantryPanel');
 await expect(buy).toBeVisible();await expect(pantry).toBeVisible();await expect(page.locator('#listSections')).toBeHidden();
 const [a,b]=[await buy.boundingBox(),await pantry.boundingBox()];
 expect(b.x).toBeGreaterThanOrEqual(a.x+a.width);expect(Math.abs(a.y-b.y)).toBeLessThan(2);
 await page.setViewportSize({width:800,height:900});
 await expect(buy).toBeVisible();await expect(pantry).toBeHidden();
 await showList(page,'pantry');
 await expect(buy).toBeHidden();await expect(pantry).toBeVisible();
});

test('Buy again puts a used-up item on the list once',async({page})=>{
 await setup(page);
 await expect(page.locator('#pantryList .buy-again')).toHaveCount(1);
 await page.getByRole('button',{name:'Buy again: Butter'}).click();
 await expect(page.locator('#activeGroceries')).toContainText('Butter');
 await expect(page.getByRole('button',{name:'Buy again: Butter'})).toHaveCount(0);
 // Milk is already listed, so its editor doesn't offer it; rice isn't.
 await page.locator('#pantryList [data-edit-item=p1]').click();
 await expect(page.locator('#itemActions')).toContainText('Used up');await expect(page.locator('#itemActions')).not.toContainText('Add to shopping list');
 await page.keyboard.press('Escape');await page.locator('#pantryList [data-edit-item=p3]').click();
 await page.getByRole('button',{name:'Add to shopping list'}).click();await expect(page.locator('#itemDialog')).toBeHidden();
 await expect(page.locator('#activeGroceries')).toContainText('Rice');
 expect((await saved(page)).groceries.map(item=>item.name).sort()).toEqual(['Butter','Milk','Rice']);
});

test('Items show a matching picture, and your own photo replaces it in both lists',async({page})=>{
 await setup(page);
 const list=page.locator('#activeGroceries .item-picture'),pantry=page.locator('#pantryList .list-row',{hasText:'Milk'}).locator('.item-picture');
 await expect(list).toHaveAttribute('src','/images/items/milk.webp');
 expect(await list.evaluate(async image=>{await image.decode();return image.naturalWidth;})).toBeGreaterThan(0);
 const edit=()=>page.locator('#pantryList [data-edit-item=p1]').click();
 await edit();
 await page.fill('#itemName','Oat cookies');await expect(page.locator('#itemPhotoPreview img')).toHaveAttribute('src','/images/items/lebkuchen.webp');await page.fill('#itemName','Milk');
 await page.setInputFiles('#itemPhotoFile',{name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('x')});
 await expect(page.locator('#itemPhotoStatus')).toContainText('not a picture');
 await page.setInputFiles('#itemPhotoFile',{name:'milk.png',mimeType:'image/png',buffer:png});
 await expect(page.locator('#itemPhotoPreview img')).toHaveClass(/photo/);
 await page.getByRole('button',{name:'Save changes'}).click();
 await expect(page.locator('#itemDialog')).toBeHidden();
 await expect(pantry).toHaveAttribute('src',/^data:image\/jpeg/);await expect(list).toHaveAttribute('src',/^data:image\/jpeg/);
 await page.reload();await expect(pantry).toHaveAttribute('src',/^data:image\/jpeg/);
 await edit();await page.click('#itemPhotoClear');await page.getByRole('button',{name:'Save changes'}).click();
 await expect(pantry).toHaveAttribute('src','/images/items/milk.webp');
});

test('Shopping and Pantry share categories, and a pantry item can be moved to another',async({page})=>{
 const row=(id,kind,name,x={})=>({id,kind,name,amount:1,unit:'each',done:false,...x});
 await page.setViewportSize({width:1440,height:900});
 await page.addInitScript(items=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify(items));},{
  groceries:[row('a','groceries','Paper towels',{aisle:'Pantry & other'}),row('b','groceries','Oats',{aisle:'Pantry & other'}),row('c','groceries','Spinach',{aisle:'Produce'})],
  pantry:[row('d','pantry','Hand soap'),row('e','pantry','Rice'),row('f','pantry','Milk'),row('g','pantry','Ghee')]});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await page.locator('[data-nav=lists]').click();
 const heads=list=>page.locator(list+' .list-group>h3');
 await expect(heads('#activeGroceries')).toHaveText(['Dry goods','Produce','Other']);
 await expect(heads('#pantryList')).toHaveText(['Dairy & eggs','Dry goods','Other']);
 const group=name=>page.locator('#pantryList .list-group').filter({has:page.getByRole('heading',{name,exact:true})});
 await expect(group('Other')).toContainText('Hand soap');await expect(group('Dry goods')).toContainText('Ghee');
 await page.locator('#pantryList [data-edit-item=g]').click();
 await page.getByLabel('Category').fill('Dairy & eggs');await page.getByRole('button',{name:'Save changes'}).click();
 await expect(group('Dairy & eggs')).toContainText('Ghee');
 // Renaming something nobody filed by hand moves it by itself; the one filed by hand stays.
 await page.locator('#pantryList [data-edit-item=e]').click();await page.locator('#itemName').fill('Shampoo');await page.getByRole('button',{name:'Save changes'}).click();
 await expect(group('Other')).toContainText('Shampoo');
 await page.reload();await expect(group('Dairy & eggs')).toContainText('Ghee');await expect(group('Other')).toContainText('Shampoo');
});
