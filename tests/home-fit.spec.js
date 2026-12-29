import {test,expect} from '@playwright/test';

const day='2026-12-14',foods=['Milk','Eggs','Bananas','Rice','Chicken','Butter','Yogurt','Spinach','Onions','Salsa','Bread','Cheese','Apples','Pasta','Coffee','Carrots','Beans','Oats','Honey','Lemons'];
async function open(page,tasks,groceries,size={width:1600,height:1000}){
 await page.setViewportSize(size);
 await page.clock.install({time:new Date(day+'T18:00:00Z')});
 await page.addInitScript(({tasks,foods,day})=>{
  localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-settings',JSON.stringify({people:['Emilee','Ellie']}));
  localStorage.setItem('hearth-home',JSON.stringify({
   tasks:Array.from({length:tasks},(_,index)=>({id:'t'+index,kind:'tasks',name:'Task '+index,due:day,done:false})),
   groceries:foods.map((name,index)=>({id:'g'+index,kind:'groceries',name,amount:1,unit:'each',done:false}))}));
 },{tasks,foods:foods.slice(0,groceries),day});
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.goto('/');await expect(page.locator('.today-shopping')).toBeVisible();await page.clock.runFor(1500);
}
const tasksShown=page=>page.locator('.today-todo .todo-group li:visible').count(),itemsShown=page=>page.locator('.shop-list>li:visible').count();
const boxes=page=>page.evaluate(()=>Object.fromEntries(['today-plan','today-todo','today-shopping'].map(name=>[name,document.querySelector('.'+name).getBoundingClientRect().toJSON()]).concat([['nutrition',document.querySelector('#homeMacroSummary').getBoundingClientRect().toJSON()]])));

test('With few tasks, items to buy fill the space without making the row taller',async({page})=>{
 await open(page,1,0);const plain=(await boxes(page)).nutrition.height;
 await expect(page.locator('.today-shopping')).toContainText('Nothing to buy');
 const other=await page.context().newPage();await open(other,1,20);
 const full=await boxes(other),shown=await itemsShown(other);
 expect(Math.abs(full.nutrition.height-plain)).toBeLessThan(1.5);
 expect(shown).toBeGreaterThan(2);expect(shown).toBeLessThan(20);
 await expect(other.locator('.today-shopping')).toContainText('20 to buy');await expect(other.locator('.today-shopping .text-button')).toContainText(`+${20-shown} more · Open shopping list`);
 // The column ends level with its neighbours and nothing spills out of the card.
 expect(Math.abs(full['today-shopping'].bottom-full['today-plan'].bottom)).toBeLessThan(1.5);
 expect(await other.locator('.today-shopping').evaluate(card=>card.scrollHeight-card.clientHeight)).toBeLessThan(2);
});
test('A short shopping list keeps its own height and To do takes the rest',async({page})=>{
 await open(page,1,2);
 expect(await itemsShown(page)).toBe(2);await expect(page.locator('.today-shopping [data-more]')).toHaveText('');
 const {'today-todo':todo,'today-shopping':shopping}=await boxes(page);expect(todo.height).toBeGreaterThan(shopping.height);
});
test('Tasks get the room first',async({page})=>{
 await open(page,1,20);const roomy=await itemsShown(page);
 const other=await page.context().newPage();await open(other,6,20);
 expect(await tasksShown(other)).toBeGreaterThanOrEqual(4);expect(await itemsShown(other)).toBeLessThan(roomy);
 const busy=await page.context().newPage();await open(busy,20,20);
 expect(await itemsShown(busy)).toBe(0);await expect(busy.locator('.today-todo .today-actions')).toContainText(/\+\d+ more/);await expect(busy.locator('.today-shopping')).toContainText('20 to buy');await expect(busy.locator('.today-shopping [data-more]')).toHaveText('');
 expect(Math.abs((await boxes(busy)).nutrition.height-(await boxes(page)).nutrition.height)).toBeLessThan(1.5);
});
test('Resizing fits the cards again, and a phone shows a short list',async({page})=>{
 await open(page,2,20,{width:390,height:844});
 expect(await itemsShown(page)).toBe(5);await expect(page.locator('.today-shopping .text-button')).toContainText('+15 more');
 await page.setViewportSize({width:1600,height:1000});
 await expect.poll(async()=>{const box=await boxes(page);return Math.abs(box['today-shopping'].bottom-box['today-plan'].bottom)<1.5&&await itemsShown(page)!==0;}).toBe(true);
});
