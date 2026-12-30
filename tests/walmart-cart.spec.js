import {test,expect} from '@playwright/test';

const row=(id,name,amount,unit)=>({id,kind:'groceries',name,amount,unit,done:false});
async function open(page){
 await page.addInitScript(groceries=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({groceries}));},
  [row('e','Eggs',30,'each'),row('p','Paper towels',1,'each'),row('s','Salsa',1,'each'),{...row('d','Butter',1,'each'),done:true}]);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await page.locator('[data-nav=lists]').click();
 await page.getByRole('button',{name:'Add to Walmart cart'}).click();
}
const paste=(page,selector,html,text)=>page.locator(selector).evaluate((field,{html,text})=>{
 const data=new DataTransfer();if(html)data.setData('text/html',html);data.setData('text/plain',text);
 field.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
},{html,text});
const order=`<ul><li><a href="https://www.walmart.com/ip/Eggs/172844767?x=1"><img alt="Great Value Large White Eggs, 18 Count" src="x"></a><a href="https://www.walmart.com/ip/Eggs/172844767">Great Value Large White Eggs, 18 Count</a><span>Qty 2</span><a href="https://www.walmart.com/cart">Add to cart</a></li>
 <li><a href="https://www.walmart.com/ip/seort/333333333">Bounty Select-A-Size Paper Towels, 12 Double Rolls</a><div>Qty 1</div></li><li><a href="https://www.walmart.com/ip/Bananas/44390948">Fresh Banana, Each</a><div>Qty 6</div></li></ul><section><a href="https://www.walmart.com/ip/Ad/555555555">Suggested Party Balloons</a><a href="https://www.walmart.com/ip/Ad/666666666">Suggested Salsa, 16 oz</a></section>`;

test('Copied products and a pasted link fill one Walmart cart link',async({page})=>{
 await open(page);
 const dialog=page.locator('#walmartDialog'),ready=page.locator('#walmartReady'),send=page.locator('#walmartSend');
 await expect(ready).toHaveText('0 of 3 items ready.');await expect(send).toBeHidden();
 await expect(page.locator('#walmartTeach')).toHaveAttribute('open','');
 // The Walmart app copies text without links.
 await paste(page,'#walmartPaste','','Great Value Large White Eggs, 18 Count\nQty 2');
 await expect(page.locator('#walmartLearned')).toContainText('No product links');
 await paste(page,'#walmartPaste',order,'eggs');
 await expect(page.locator('#walmartLearned')).toContainText('Learned 3 products. 2 of 3 items ready.');
 await expect(page.getByLabel('How many: Eggs')).toHaveValue('2');
 await expect(send).toHaveText('Add 2 items to Walmart cart ↗');
 // The one it doesn't know takes a product link.
 await expect(dialog.getByRole('link',{name:'Find Salsa at Walmart'})).toHaveAttribute('href','https://www.walmart.com/search?q=Salsa');
 await page.getByLabel('Walmart link for Salsa').fill('https://www.walmart.com/ip/Pace-Chunky-Salsa-Mild-16-oz-Jar/10534084?from=search');
 await expect(ready).toHaveText('3 of 3 items ready.');await expect(page.locator('#walmartMissing')).toBeHidden();
 await page.getByLabel('How many: Paper towels').fill('0');
 await expect(send).toHaveAttribute('href','https://www.walmart.com/sc/cart/addToCart?items=172844767_2,10534084_1');
 await expect(send).toHaveText('Add 2 items to Walmart cart ↗');
 await page.context().route('https://www.walmart.com/**',route=>route.fulfill({body:'cart'}));
 await page.evaluate(()=>{const real=window.open;window.open=(...args)=>{window.asked=args;return real(...args);};});
 const [tab]=await Promise.all([page.waitForEvent('popup'),send.click()]);
 // On a computer it is a smaller window over Hearth, which stays where it was.
 await tab.waitForURL('https://www.walmart.com/sc/cart/**');expect(await tab.evaluate(()=>window.opener)).toBeNull();
 expect(await page.evaluate(()=>window.asked[2])).toMatch(/^popup,width=\d+,height=\d+/);
 await expect(dialog).toBeVisible();await expect(page.locator('#walmartOpened')).toContainText('in its own window');await tab.close();
 await expect(page.locator('#walmartAfter')).toContainText('Pressing the button again adds everything a second time.');
 // Next time they are all remembered, and a choice can be changed.
 await page.reload();await page.locator('#shopWalmart').click();await expect(ready).toHaveText('3 of 3 items ready.');await expect(page.locator('#walmartTeach')).not.toHaveAttribute('open');
 // Past orders need the bookmarks bar, so they open in an ordinary tab.
 await page.evaluate(()=>{window.asked=null;const real=window.open;window.open=(...args)=>{window.asked=args;return real(...args);};});
 await page.locator('#walmartTeach summary').click();const [past]=await Promise.all([page.waitForEvent('popup'),dialog.getByRole('link',{name:'a past order'}).click()]);await past.close();
 expect(await page.evaluate(()=>window.asked)).toBeNull();
 await page.getByRole('button',{name:'Change the product for Eggs'}).click();
 await page.getByLabel('Walmart link for Eggs').fill('https://www.walmart.com/ip/Egglands-Best-12-Count/999999999');
 await expect(send).toHaveAttribute('href',/999999999_3/);
});
test('Importing an order copied with its links teaches the products too',async({page})=>{
 await open(page);
 await page.getByRole('button',{name:'Import it into your pantry'}).click();
 await paste(page,'#orderText',order,'Great Value Large White Eggs, 18 Count');
 await page.locator('#orderImportDialog').getByRole('button',{name:'Close order import'}).click();
 await page.locator('#shopWalmart').click();await expect(page.locator('#walmartReady')).toContainText('2 of 3 items ready.');
});

test('The Send to Hearth bookmark brings a whole order over in one click',async({page,baseURL})=>{
 await open(page);
 const bookmark=await page.locator('#walmartDialog .walmart-bookmark').getAttribute('href');expect(bookmark).toMatch(/^javascript:/);
 // In Hearth itself the button only says what to do with it.
 await page.locator('#walmartDialog .walmart-bookmark').click();await expect(page.locator('#toast')).toContainText('bookmarks bar');
 const walmart=await page.context().newPage();
 await page.context().route('https://www.walmart.com/**',route=>route.fulfill({contentType:'text/html',body:order}));
 await walmart.goto('https://www.walmart.com/orders/1');
 const run=()=>walmart.evaluate(code=>{(0,eval)(decodeURIComponent(code.slice('javascript:'.length)));},bookmark);
 const [hearth]=await Promise.all([walmart.waitForEvent('popup'),run()]);
 const dialog=hearth.locator('#walmartOrderDialog');
 await expect(dialog).toContainText('3 products found.');expect(new URL(hearth.url()).hash).toBe('');expect(hearth.url()).toContain(baseURL);
 await dialog.getByText('Show products').click();await expect(dialog.locator('li')).toHaveText(['Great Value Large White Eggs, 18 Count Qty 2','Bounty Select-A-Size Paper Towels, 12 Double Rolls Qty 1','Fresh Banana, Each Qty 6']);
 // Nothing is saved until asked.
 expect(await hearth.evaluate(()=>localStorage.getItem('hearth-walmart-products-device'))).toBeNull();
 await dialog.getByRole('button',{name:'Remember these products'}).click();
 await hearth.locator('#toast').getByRole('button',{name:'Open Walmart cart'}).click();
 await expect(hearth.locator('#walmartReady')).toContainText('2 of 3 items ready.');
 // The same order can go in the pantry.
 const [again]=await Promise.all([walmart.waitForEvent('popup'),run()]);
 await again.getByLabel('Also put this order in my pantry').check();await again.getByRole('button',{name:'Remember these products'}).click();
 await expect(again.locator('#previewTitle')).toHaveText('Put away Walmart order');await expect(again.getByLabel('Eggs quantity')).toHaveValue('36');
 // Started from the pantry's import window, the order is already meant for the pantry.
 await hearth.locator('#walmartDialog [data-close]').first().click();await hearth.getByRole('button',{name:'Import Walmart order'}).click();
 const [orders]=await Promise.all([hearth.waitForEvent('popup'),hearth.getByRole('link',{name:'Open my Walmart orders'}).click()]);await orders.close();
 const [third]=await Promise.all([walmart.waitForEvent('popup'),run()]);
 await expect(third.getByLabel('Also put this order in my pantry')).toBeChecked();
 // Elsewhere, or with nothing to read, it explains instead.
 await walmart.setContent('<p>Loading</p>');let said='';walmart.once('dialog',box=>{said=box.message();box.accept();});await run();expect(said).toContain('Open a past order');
});
test('A whole copied page works with one button',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await open(page);
 await page.evaluate(async html=>navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob(['order'],{type:'text/plain'})})]),order);
 await page.getByRole('button',{name:'Use what I copied'}).click();
 await expect(page.locator('#walmartLearned')).toContainText('Learned 3 products. 2 of 3 items ready.');
});
test('A bad address after # changes nothing',async({page})=>{
 await open(page);
 await page.evaluate(()=>{document.querySelector('#walmartDialog').close();location.hash='#walmart-order='+encodeURIComponent('[["x",1,"<img src=x onerror=alert(1)>"]]');});
 await expect(page.locator('#walmartOrderDialog')).toContainText('No products came through.');await expect(page.locator('#walmartOrderDialog .primary')).toBeDisabled();
});
test.describe('On a touch screen',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:1280,height:800}});
 test('Walmart keeps its ordinary link',async({page})=>{
  await open(page);await paste(page,'#walmartPaste',order,'eggs');
  await page.context().route('https://www.walmart.com/**',route=>route.fulfill({contentType:'text/html',body:'cart'}));
  const [tab]=await Promise.all([page.waitForEvent('popup'),page.locator('#walmartSend').tap()]);await tab.close();
  await expect(page.locator('#walmartOpened')).toHaveText('Opened Walmart in a new tab.');
 });
});
test('A blocked window falls back to a new tab',async({page})=>{
 await open(page);await paste(page,'#walmartPaste',order,'eggs');
 await page.context().route('https://www.walmart.com/**',route=>route.fulfill({contentType:'text/html',body:'cart'}));
 await page.evaluate(()=>{window.open=()=>null;});
 const [tab]=await Promise.all([page.waitForEvent('popup'),page.locator('#walmartSend').click()]);await tab.close();
 await expect(page.locator('#walmartOpened')).toHaveText('Opened Walmart in a new tab.');
});
