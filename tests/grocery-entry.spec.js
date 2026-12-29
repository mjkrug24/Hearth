import {test,expect} from '@playwright/test';
import {openList,showList} from './navigation.js';

const milk={id:'shopping-milk',kind:'groceries',name:'Milk',amount:2,unit:'carton',quantity:'Organic',aisle:'Dairy & eggs',planAmount:1,done:false};
const purchased={...milk,id:'purchased-milk',amount:1,done:true};

const localGroceries=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).groceries);

async function setup(page,items,{shared=false}={}){
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-12-14T18:00:00Z')});
 await page.addInitScript(({items,shared})=>{
  if(shared)localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:'owner',email:'owner@example.com'}}));
  else{
   localStorage.setItem('hearth-guest','1');
   localStorage.setItem('hearth-home',JSON.stringify({groceries:items}));
  }
 },{items,shared});
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.route('**/api/realtime*',route=>route.abort());
 await page.goto('/');
 if(shared)await expect(page.locator('#homeStatus')).toHaveText('Household synced');
}

async function reviewList(page,text){
 await page.locator('#quickAddBtn').click();
 await page.getByRole('button',{name:'Paste list'}).click();
 await page.locator('#quickBulkText').fill(text);
 await page.getByRole('button',{name:'Review list'}).click();
}

test('Shopping suggests unchecked items and adds quantity without losing the notes or meal share',async({page})=>{
 await setup(page,[milk,purchased]);
 await openList(page,'shopping');
 const name=page.getByLabel('Grocery item',{exact:true}),amount=page.getByLabel('Grocery quantity',{exact:true});
 const candidates=page.locator('[data-grocery-match]');
 await name.fill('mil');
 await expect(candidates).toHaveCount(1);
 await expect(candidates).toContainText('2 carton · Organic');
 await candidates.press('Enter');
 await expect(amount).toBeFocused();
 await expect(page.getByLabel('Grocery unit',{exact:true})).toBeDisabled();
 await amount.fill('3');
 await page.getByRole('button',{name:'Add quantity'}).click();
 await expect.poll(()=>localGroceries(page)).toEqual(expect.arrayContaining([expect.objectContaining({...milk,amount:5}),expect.objectContaining(purchased)]));
 expect(await localGroceries(page)).toHaveLength(2);

 await name.fill('Milk');
 await candidates.click();
 await page.getByRole('button',{name:'Add separately'}).click();
 await page.getByLabel('Grocery unit',{exact:true}).selectOption('bottle');
 await page.locator('#groceryForm button.primary').click();
 await expect.poll(async()=>(await localGroceries(page)).length).toBe(3);
 expect((await localGroceries(page)).find(item=>item.unit==='bottle')).toMatchObject({name:'Milk',amount:1,done:false});
});

test('Paste list reviews editable quantities and keeps repeated additions to one chosen row',async({page})=>{
 await setup(page,[milk,purchased]);
 await reviewList(page,'Milk, 2 cartons\n\nMilk, 1 carton\nBread, 1 loaf');
 await expect(page.getByLabel('Item 1 quantity')).toHaveValue('2');
 await expect(page.getByLabel('How to add item 1')).toHaveValue('');
 expect(await localGroceries(page)).toHaveLength(2);
 await page.getByLabel('How to add item 1').selectOption(milk.id);
 await page.getByLabel('How to add item 2').selectOption(milk.id);
 await page.getByLabel('Item 3 quantity').fill('2');
 const dialog=page.locator('#quickDialog');
 expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
 await page.getByRole('button',{name:'Save groceries'}).click();
 await expect(dialog).toBeHidden();
 const groceries=await localGroceries(page);
 expect(groceries).toHaveLength(3);
 expect(groceries).toEqual(expect.arrayContaining([expect.objectContaining({...milk,amount:5}),expect.objectContaining(purchased),expect.objectContaining({name:'Bread',amount:2,unit:'loaf'})]));
});

test('A pasted list rechecks changed quantities and retries the whole offline operation once',async({page})=>{
 let items=[{...milk,updated_at:'v1'}],offline=true;
 const attempts=[],receipts=new Map();
 await page.route('**/api/hearth/snapshot',route=>route.fulfill({json:{
  household:{id:'shared-home',name:'Home',owner:'owner'},members:[{id:'owner',email:'owner@example.com'}],items,events:[],settings:{}
 }}));
 await page.route('**/api/hearth/settings',route=>route.fulfill({json:{}}));
 await page.route('**/api/hearth/apply',route=>{
  const operation=route.request().postDataJSON();
  attempts.push(operation);
  if(offline)return route.abort();
  const receipt=receipts.get(operation.operationId);
  if(receipt)return route.fulfill({json:receipt});
  const saved=operation.changes.map(change=>({...change.item,updated_at:'v3'}));
  const ids=saved.map(item=>item.id);
  items=[...items.filter(item=>!ids.includes(item.id)),...saved];
  const result={items:saved,removed:[]};receipts.set(operation.operationId,result);
  return route.fulfill({json:result});
 });
 await setup(page,items,{shared:true});
 await openList(page,'shopping');
 await reviewList(page,'Milk, 2 cartons\nBread, 1 loaf');
 const target=page.getByLabel('How to add item 1'),save=page.getByRole('button',{name:'Save groceries'});
 await target.selectOption(milk.id);
 items=[{...items[0],amount:4,updated_at:'v2'}];
 await page.clock.fastForward(16000);
 await expect(page.locator('#activeGroceries')).toContainText('4 carton');
 await save.click();
 await expect(page.locator('#quickBulkError')).toContainText('Review the updated item choices');
 await expect(target.locator('option:checked')).toContainText('4 carton');
 expect(attempts).toHaveLength(0);

 await save.click();
 await expect(page.locator('#quickDialog')).toBeHidden();
 await expect(page.locator('#activeGroceries')).toContainText('6 carton');
 expect(attempts[0].changes).toHaveLength(2);
 expect(attempts[0].expected).toEqual([{id:milk.id,updated_at:'v2'}]);
 offline=false;
 await page.locator('#homeStatus').click();
 await page.getByRole('button',{name:'Retry this change'}).click();
 await expect(page.locator('#syncDetails')).toContainText('No pending changes');
 expect(new Set(attempts.map(op=>op.operationId)).size).toBe(1);
 expect(receipts.size).toBe(1);
 expect(items).toHaveLength(2);
 expect(items.find(item=>item.id===milk.id)).toMatchObject({...milk,amount:6});
});

test('On phones the quantity fields appear once an item is started',async({page})=>{
 await setup(page,[]);
 await openList(page,'shopping');
 const options=page.locator('#groceryForm .grocery-options');
 await expect(options).toBeHidden();
 await page.locator('#groceryForm [name=name]').fill('Bananas');
 await expect(options).toBeVisible();
 await page.locator('#groceryForm [name=amount]').fill('6');
 await page.locator('#groceryForm button.primary').click();
 await expect(page.locator('#groceryList')).toContainText('Bananas');
 // The form folds as soon as it resets, so nothing shifts on the next tap.
 await expect(options).toBeHidden();
});

test('On phones the pantry amount, unit and expiration appear once an item is started',async({page})=>{
 await setup(page,[]);
 await openList(page,'shopping');await showList(page,'pantry');
 const details=page.locator('#pantryForm').locator('[name=amount],[name=unit],[name=expires]');
 for(const field of await details.all())await expect(field).toBeHidden();
 await expect(page.locator('#pantryForm .pantry-nutrition')).toBeVisible();
 await page.locator('#pantryForm [name=name]').fill('Rice');
 for(const field of await details.all())await expect(field).toBeVisible();
});

test('A pantry row is one button that opens the item with its actions',async({page})=>{
 await setup(page,[]);
 await openList(page,'shopping');await showList(page,'pantry');
 await page.locator('#pantryForm [name=name]').fill('Olive oil');await page.locator('#pantryForm [name=amount]').fill('10');await page.locator('#pantryForm [name=name]').press('Enter');
 const row=page.locator('#pantryList .list-row').filter({hasText:'Olive oil'});
 await expect(row.getByRole('button')).toHaveCount(1);
 await row.getByRole('button',{name:'Olive oil'}).click();
 await expect(page.locator('#itemName')).toHaveValue('Olive oil');
 await page.locator('#itemActions').getByRole('button',{name:'Delete'}).click();
 await expect(page.locator('#itemDialog')).toBeHidden();await expect(row).toHaveCount(0);
});

test('Copy list puts the groceries still to buy on the clipboard, grouped by aisle',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await setup(page,[{id:'a',kind:'groceries',name:'Milk',amount:2,unit:'cup'},{id:'b',kind:'groceries',name:'Bananas',amount:6,unit:'each'},{id:'c',kind:'groceries',name:'Eggs',done:true}]);
 await openList(page,'shopping');
 await page.locator('#groceryMenu summary').click();await page.getByRole('button',{name:'Copy list'}).click();
 await expect(page.locator('#toast')).toHaveText('Shopping list copied.');
 expect((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n')).toBe('Dairy & eggs\n- Milk (1 half gallon)\n\nProduce\n- Bananas (6)');
});

test.describe('on a touch screen',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
 test('Share list opens the share sheet with the same text, and cancelling does nothing',async({page})=>{
  await page.addInitScript(()=>{window.shared=[];navigator.share=async data=>{window.shared.push(data);if(window.cancelShare){const error=new Error('cancelled');error.name='AbortError';throw error;}};});
  await setup(page,[{id:'a',kind:'groceries',name:'Milk',amount:2,unit:'cup'}]);
  await openList(page,'shopping');
  await page.locator('#groceryMenu summary').click();await page.getByRole('button',{name:'Share list'}).click();
  await expect.poll(()=>page.evaluate(()=>window.shared)).toEqual([{title:'Shopping list',text:'Dairy & eggs\n- Milk (1 half gallon)'}]);
  await page.evaluate(()=>{window.cancelShare=true;});
  await page.locator('#groceryMenu summary').click();await page.getByRole('button',{name:'Share list'}).click();
  await expect.poll(()=>page.evaluate(()=>window.shared.length)).toBe(2);
  await expect(page.locator('#toast')).not.toHaveText(/copied|Could not/);
 });
});

test('Bought before fills a checked-off item and its unit, ready for an amount',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'Greek yogurt',amount:2,unit:'cup',done:true},{id:'b',kind:'groceries',name:'Bananas',amount:6,unit:'each'}]);
 await openList(page,'shopping');
 const name=page.locator('#groceryForm [name=name]');
 await name.fill('yog');
 const suggestions=page.locator('#grocerySuggestions');
 await expect(suggestions).toContainText('Bought before');
 await suggestions.getByRole('button',{name:/Greek yogurt/}).click();
 await expect(name).toHaveValue('Greek yogurt');
 await expect(page.locator('#groceryForm [name=unit]')).toHaveValue('cup');
 const amount=page.locator('#groceryForm [name=amount]');
 await expect(amount).toBeFocused();
 await expect(suggestions).toBeHidden();
 await amount.fill('3');
 await page.locator('#groceryForm button.primary').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).groceries.filter(item=>item.name==='Greek yogurt'&&!item.done).map(item=>[item.amount,item.unit]))).toEqual([[3,'cup']]);
 // An item already on the list isn't offered again.
 await name.fill('bana');
 await expect(suggestions).not.toContainText('Bought before');
});

test('The list capitalizes names and says how many to buy of half-used countable items',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'onion',amount:0.5,unit:'each'},{id:'b',kind:'groceries',name:'tomato',amount:1,unit:'can'},{id:'c',kind:'groceries',name:'olive oil',amount:0.5,unit:'cup'}]);
 await openList(page,'shopping');
 const onion=page.locator('#activeGroceries .list-row',{hasText:'Onion'});
 await expect(onion.locator('strong')).toHaveText('Onion');
 await expect(onion.locator('.item-amount')).toHaveText('1');await expect(onion.locator('small')).toHaveText('Need ½');
 await expect(page.locator('#activeGroceries .list-row',{hasText:'Olive oil'}).locator('.item-amount')).toHaveText('17 fl oz bottle');
 // A canned tomato is shelved with the pantry staples, not produce.
 await expect(page.locator('#activeGroceries .list-group',{hasText:'Tomato'}).locator('h3')).toHaveText('Pantry & other');
});

test('A checked grocery stays in place for a moment, can be unticked there, then moves to Purchased',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'Milk',amount:1,unit:'gallon'},{id:'b',kind:'groceries',name:'Bananas',amount:6,unit:'each'}]);
 await openList(page,'shopping');
 const active=page.locator('#activeGroceries'),putAway=page.locator('#transferPurchased');
 await expect(putAway).toBeVisible();await expect(putAway).toBeDisabled();
 const milk=page.getByRole('checkbox',{name:'Complete Milk'});
 await milk.click();
 await expect(active.locator('.list-row.done',{hasText:'Milk'})).toBeVisible();
 await expect(milk).toBeFocused();
 await expect(putAway).toHaveText('Put away purchased items (1)');
 await expect(page.locator('.purchased')).toBeHidden();
 // A mis-tap is undone in place.
 await milk.click();
 await expect(active.locator('.list-row:not(.done)',{hasText:'Milk'})).toBeVisible();
 await expect(putAway).toBeDisabled();
 // Checked again, it moves to Purchased after a few seconds; focus stays off the text box.
 await milk.click();
 await page.clock.runFor(4500);
 await expect(active).not.toContainText('Milk');
 await expect(page.locator('#groceryList .purchased > summary')).toHaveText('Purchased (1)');
 await expect(page.locator('#groceryForm [name=name]')).not.toBeFocused();
});

test('Clear checked appears once something is ticked and says the items skip the pantry',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'Milk',amount:1,unit:'gallon'},{id:'b',kind:'groceries',name:'Bananas',amount:6,unit:'each'}]);
 await openList(page,'shopping');
 const clear=page.locator('#clearGroceries');
 await expect(clear).toBeHidden();
 await page.getByRole('checkbox',{name:'Complete Milk'}).click();
 await expect(clear).toBeVisible();
 let question='';
 page.once('dialog',dialog=>{question=dialog.message();dialog.accept();});
 await clear.click();
 await expect(page.locator('#activeGroceries')).not.toContainText('Milk');
 expect(question).toBe('Remove 1 checked item from the list without adding it to the pantry?');
 await expect(clear).toBeHidden();
 await expect(page.locator('#activeGroceries')).toContainText('Bananas');
});

test('Putting groceries away fills typical keep-by dates for fresh food, marked as estimates',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'Milk',amount:1,unit:'gallon',done:true},{id:'b',kind:'groceries',name:'Rice',amount:1,unit:'bag',done:true},{id:'c',kind:'groceries',name:'Spinach',amount:1,unit:'bag',done:true}]);
 await openList(page,'shopping');
 await page.locator('#transferPurchased').click();
 const dialog=page.locator('#previewDialog');
 // The clock is 2026-12-14: milk keeps about a week, spinach about five days, rice gets no guess.
 await expect(dialog.getByLabel('Milk expiration date')).toHaveValue('2026-12-21');
 await expect(dialog.getByLabel('Spinach expiration date')).toHaveValue('2026-12-19');
 await expect(dialog.getByLabel('Rice expiration date')).toHaveValue('');
 await expect(dialog.getByText('Estimate · check the package')).toHaveCount(2);
 await expect(dialog.getByLabel('Milk expiration date')).toHaveAccessibleDescription('Estimate · check the package');
 await dialog.getByLabel('Milk expiration date').fill('2026-12-28');
 await expect(dialog.getByText('Estimate · check the package')).toHaveCount(1);
 await dialog.locator('#confirmPreview').click();
 await expect(dialog).toBeHidden();
 const pantry=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).pantry);
 expect(Object.fromEntries(pantry.map(item=>[item.name,item.expires]))).toEqual({Milk:'2026-12-28',Rice:'',Spinach:'2026-12-19'});
});

test('Grocery rows show what to buy in store sizes',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'Broccoli',amount:2,unit:'cup'},{id:'b',kind:'groceries',name:'Rice',amount:1,unit:'cup'},{id:'c',kind:'groceries',name:'Salmon',amount:2,unit:'fillet'}]);
 await openList(page,'shopping');
 const amount=name=>page.locator('#activeGroceries .list-row',{hasText:name}).locator('.item-amount');
 await expect(amount('Broccoli')).toHaveText('1 head');
 await expect(amount('Rice')).toHaveText('2 lb bag');
 await expect(amount('Salmon')).toHaveText(/^2 fillets\b/);
});

test('Empty lists and an unplanned week hide actions that have nothing to act on',async({page})=>{
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();await page.click('#mealTab-week');
 await expect(page.locator('#buildShopping')).toBeHidden();
 await openList(page,'shopping');
 await expect(page.locator('.shopping-tools')).toBeHidden();
 await page.fill('#groceryForm input[name=name]','Milk');await page.locator('#groceryForm').getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shop at Walmart'})).toBeVisible();
 await showList(page,'pantry');
 await expect(page.locator('#pantrySearch')).toBeHidden();
 await page.fill('#pantryForm input[name=name]','Rice');await page.locator('#pantryForm').getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.locator('#pantrySearch')).toBeVisible();
});

test('Choosing a package size sticks through putting it away and buying it again',async({page})=>{
 await setup(page,[{id:'a',kind:'groceries',name:'Milk',amount:1,unit:'each'}]);
 await openList(page,'shopping');
 const row=page.locator('#activeGroceries .list-row');
 await expect(row.locator('.item-amount')).toHaveText('1 half gallon');
 await row.locator('.item-open').click();
 await page.locator('#itemDialog').getByLabel('Buy as').selectOption({label:'Gallon'});
 await expect(page.locator('#itemUnit')).toHaveValue('gallon');
 await page.locator('#itemForm').getByRole('button',{name:'Save changes'}).click();
 await expect(row.locator('.item-amount')).toHaveText('1 gallon');
 await row.locator('input[type=checkbox]').check();await page.locator('#transferPurchased').click();
 await expect(page.locator('#previewDialog').getByLabel('Milk quantity')).toHaveValue('16');
 await expect(page.locator('#previewDialog')).toContainText('1 gallon');
 await page.locator('#confirmPreview').click();
 await showList(page,'pantry');
 const stock=page.locator('#pantryList .list-row');await expect(stock.locator('.item-amount')).toHaveText('16 cups');
 await stock.locator('.item-open').click();await page.locator('#itemActions [data-used-up]').click();
 await showList(page,'shopping');await expect(row.locator('.item-amount')).toHaveText('1 gallon');
});
