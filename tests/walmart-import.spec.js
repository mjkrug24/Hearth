import {test,expect} from '@playwright/test';
import {openApp,openList,showList} from './navigation.js';

const day='2026-09-15';
// In the format of an order copied from its page on walmart.com.
const order=`Approved substitution

Great Value Large White Eggs 36 Count
8.1¢/oz
Qty 2
$11.64
$5.82 ea

Add to cart
Review item
58 shopped

Marketside Fresh Spinach, 10 oz
Multipack Quantity: 1
29.7¢/oz
Qty 1
$2.97

Add to cart
Review item

Freshness Guaranteed Boneless, Skinless Chicken Breasts, 3.0 - 7.3 lb Tray
$2.23/lb
Qty 1
Ordered price $11.15
$10.97

Add to cart
Review item
5 weight adjusted

Fresh Roma Tomato, Each
$1.48/lb
Qty 5
Final weight 1.32 lbs
$1.95

Add to cart
Review item

Bounty Select-A-Size Paper Towels, 6 Double Rolls
Qty 1
$12.97

Add to cart
Review item`;

async function setup(page,home){
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(home=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify(home));},home);
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
}

test('A pasted Walmart order fills the pantry and takes bought groceries off the list',async({page})=>{
 await setup(page,{groceries:[{id:'g-eggs',kind:'groceries',name:'Eggs',amount:12,unit:'each',done:false},{id:'g-bread',kind:'groceries',name:'Bread',amount:1,unit:'loaf',done:false}],pantry:[]});
 await openList(page,'shopping');await showList(page,'pantry');
 await page.getByRole('button',{name:'Import Walmart order'}).click();
 const dialog=page.locator('#orderImportDialog');
 await expect(dialog).toBeVisible();
 await expect(page.locator('#openWalmartOrders')).toBeFocused();
 await page.getByText('Paste an order instead').click();

 // Text without products is refused with a hint.
 await page.fill('#orderText','Thanks for shopping with us!');
 await dialog.getByRole('button',{name:'Review items'}).click();
 await expect(page.locator('#orderImportStatus')).toContainText('No products found');
 await expect(dialog).toBeVisible();

 await page.fill('#orderText',order);
 await expect(page.locator('#orderImportStatus')).toHaveText('Found 5 products: Eggs, Spinach, Chicken breasts and 2 more.');
 await dialog.getByRole('button',{name:'Review items'}).click();

 const review=page.locator('#previewDialog');
 await expect(review.locator('#previewTitle')).toHaveText('Put away Walmart order');
 await expect(review.getByLabel('Eggs quantity')).toHaveValue('72');
 await expect(review.locator('.preview-row',{hasText:'Eggs'})).toContainText('Comes off your shopping list');
 await expect(review.getByLabel('Spinach quantity')).toHaveValue('10');
 await expect(review.getByLabel('Spinach unit')).toHaveValue('oz');
 // Names a recipe already uses are kept, so cooking finds this food in the pantry.
 await expect(review.getByLabel('Tomato quantity')).toHaveValue('5');
 await expect(review.getByLabel('Tomato unit')).toHaveValue('each');
 // A tray sold by weight range: the price paid over the price per pound.
 await expect(review.getByLabel('Chicken breasts quantity')).toHaveValue('4.9');
 await expect(review.getByLabel('Chicken breasts unit')).toHaveValue('lb');
 // Household goods wait in a closed group at 0, so they are left out unless given an amount.
 await expect(review.locator('.preview-group > summary')).toHaveText('Probably not food (1)');
 await expect(review.getByLabel('Select-a-size paper towels quantity')).toHaveValue('0');
 // Guessed names can be changed before saving.
 await review.getByLabel('Chicken breasts pantry name').fill('Chicken breast');
 await review.getByRole('button',{name:'Add 4 items to pantry'}).click();
 await expect(review).toBeHidden();

 await expect(page.locator('#pantryList .item-copy strong')).toHaveText(['Eggs','Chicken breast','Spinach','Tomato'],{useInnerText:true});
 await expect(page.locator('#pantryList')).not.toContainText('paper towels');
 await showList(page,'list');
 await expect(page.locator('#groceryList')).toContainText('Bread');
 await expect(page.locator('#groceryList')).not.toContainText('Eggs');
});

test('After an import, the message points to recipes the pantry can now make',async({page})=>{
 const stock=(name,amount,unit)=>({id:crypto.randomUUID(),kind:'pantry',name,amount,unit,expires:''});
 await setup(page,{groceries:[],pantry:[stock('black beans',1,'can'),stock('rice',2,'cup'),stock('tomato',1,'each')]});
 await openList(page,'shopping');await showList(page,'pantry');
 await page.getByRole('button',{name:'Import Walmart order'}).click();
 await page.getByText('Paste an order instead').click();
 await page.fill('#orderText','Fresh Hass Avocados, Each\nQty 2\n$1.96\nSubtotal\n$1.96');
 await page.locator('#orderImportDialog').getByRole('button',{name:'Review items'}).click();
 await expect(page.locator('#previewDialog').getByLabel('Avocado quantity')).toHaveValue('2');
 await page.locator('#previewDialog').getByRole('button',{name:'Add 1 item to pantry'}).click();
 await expect(page.locator('#toast')).toContainText('Walmart order is in your pantry. You have everything for 1 recipe.');
 await page.locator('#toast').getByRole('button',{name:'Show recipes'}).click();
 await expect(page.locator('#mealTab-recipes')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#recipePantry')).toBeChecked();
 await expect(page.locator('#recipeList')).toContainText('Bean & rice bowls');
});

test('Shop at Walmart offers the order import once the order arrives',async({page})=>{
 await setup(page,{groceries:[{id:'g-milk',kind:'groceries',name:'Milk',amount:1,unit:'gallon',done:false}],pantry:[]});
 await openList(page,'shopping');
 await page.click('#shopWalmart');
 await page.getByRole('button',{name:'Import it into your pantry'}).click();
 await expect(page.locator('#walmartDialog')).toBeHidden();
 await expect(page.locator('#orderImportDialog')).toBeVisible();
 await page.locator('#orderImportDialog').getByRole('button',{name:'Close order import'}).click();
 await expect(page.locator('#orderImportDialog')).toBeHidden();
 await openApp(page,'home');
});
