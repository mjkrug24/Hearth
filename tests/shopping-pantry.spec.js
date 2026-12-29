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
 await expect(page.locator('#pantryList .pantry-log')).toHaveCount(1);
 await page.getByRole('button',{name:'Buy again: Butter'}).click();
 await expect(page.locator('#activeGroceries')).toContainText('Butter');
 await expect(page.getByRole('button',{name:'Buy again: Butter'})).toHaveCount(0);
 await page.locator('[data-pantry-menu=p1]').click();
 await page.getByRole('button',{name:'Add to shopping list: Milk'}).click();
 await expect(page.locator('#toast')).toContainText('Milk is already on your shopping list.');
 expect((await saved(page)).groceries.map(item=>item.name).sort()).toEqual(['Butter','Milk']);
});

test('Items show a matching picture, and your own photo replaces it in both lists',async({page})=>{
 await setup(page);
 const list=page.locator('#activeGroceries .item-picture'),pantry=page.locator('#pantryList .list-row',{hasText:'Milk'}).locator('.item-picture');
 await expect(list).toHaveAttribute('src','/images/food/milk.webp');
 expect(await list.evaluate(async image=>{await image.decode();return image.naturalWidth;})).toBeGreaterThan(0);
 const edit=async()=>{await page.locator('[data-pantry-menu=p1]').click();await page.getByRole('button',{name:'Edit Milk'}).last().click();};
 await edit();
 await page.fill('#itemName','Oat cookies');await expect(page.locator('#itemPhotoPreview img')).toHaveAttribute('src','/images/food/cookie.webp');await page.fill('#itemName','Milk');
 await page.setInputFiles('#itemPhotoFile',{name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('x')});
 await expect(page.locator('#itemPhotoStatus')).toContainText('not a picture');
 await page.setInputFiles('#itemPhotoFile',{name:'milk.png',mimeType:'image/png',buffer:png});
 await expect(page.locator('#itemPhotoPreview img')).toHaveClass(/photo/);
 await page.getByRole('button',{name:'Save changes'}).click();
 await expect(page.locator('#itemDialog')).toBeHidden();
 await expect(pantry).toHaveAttribute('src',/^data:image\/jpeg/);await expect(list).toHaveAttribute('src',/^data:image\/jpeg/);
 await page.reload();await expect(pantry).toHaveAttribute('src',/^data:image\/jpeg/);
 await edit();await page.click('#itemPhotoClear');await page.getByRole('button',{name:'Save changes'}).click();
 await expect(pantry).toHaveAttribute('src','/images/food/milk.webp');
});
