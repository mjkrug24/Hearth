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
const order=`<ul><li><a href="https://www.walmart.com/ip/Eggs/172844767?x=1"><img alt="Great Value Large White Eggs, 18 Count" src="x"></a><a href="https://www.walmart.com/ip/Eggs/172844767">Great Value Large White Eggs, 18 Count</a><a href="https://www.walmart.com/cart">Add to cart</a></li>
 <li><a href="https://www.walmart.com/ip/seort/333333333">Bounty Select-A-Size Paper Towels, 12 Double Rolls</a></li><li><a href="https://www.walmart.com/ip/Bananas/44390948">Fresh Banana, Each</a></li></ul>`;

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
 const [tab]=await Promise.all([page.waitForEvent('popup'),send.click()]);await tab.close();
 await expect(page.locator('#walmartAfter')).toContainText('Pressing the button again adds everything a second time.');
 // Next time they are all remembered, and a choice can be changed.
 await page.reload();await page.locator('#shopWalmart').click();await expect(ready).toHaveText('3 of 3 items ready.');await expect(page.locator('#walmartTeach')).not.toHaveAttribute('open');
 await page.getByRole('button',{name:'Change the product for Eggs'}).click();
 await page.getByLabel('Walmart link for Eggs').fill('https://www.walmart.com/ip/Egglands-Best-12-Count/999999999');
 await expect(send).toHaveAttribute('href',/999999999_3/);
});
test('Importing an order copied with its links teaches the products too',async({page})=>{
 await open(page);
 await page.getByRole('button',{name:'Import it into your pantry'}).click();
 await paste(page,'#orderText',order,'Great Value Large White Eggs, 18 Count');
 await page.locator('#orderImportDialog').getByRole('button',{name:'Cancel'}).click();
 await page.locator('#shopWalmart').click();await expect(page.locator('#walmartReady')).toContainText('2 of 3 items ready.');
});
