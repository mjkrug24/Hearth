import test from 'node:test';
import assert from 'node:assert/strict';
import {cartLink,learnProducts,pickProduct,productCount,productFor,productFromLink,productsFromHash,tidyProducts} from '../walmart-cart.js';

test('product numbers come out of the ways Walmart writes its links',()=>{
 assert.deepEqual(productFromLink('https://www.walmart.com/ip/Great-Value-Large-White-Eggs-18-Count/172844767?athbdg=L1600'),{item:'172844767',title:'Great Value Large White Eggs 18 Count'});
 assert.equal(productFromLink('walmart.com/ip/10450114').item,'10450114');
 assert.equal(productFromLink('/ip/Milk/10450114').item,'10450114');
 for(const wrong of ['','https://www.walmart.com/search?q=eggs','https://example.com/12345678','eggs'])assert.equal(productFromLink(wrong),null);
});
test('a remembered product is used for the same food only',()=>{
 const saved=learnProducts([],[{item:'111111',title:'Great Value Large White Eggs, 18 Count'},{item:'222222',title:'Great Value Whole Chocolate Milk, Gallon, 128 fl oz'},{item:'333333',title:'Bounty Select-A-Size Paper Towels, 12 Double Rolls'},{item:'444444',title:'Barilla Farfalle Pasta, 16 oz'}],['eggs','Milk']);
 const found=name=>productFor({name,amount:1,unit:'each'},saved)?.item;
 assert.equal(found('Eggs'),'111111');assert.equal(found('Milk'),undefined);assert.equal(found('Chocolate milk'),'222222');assert.equal(found('Paper towels'),'333333');assert.equal(found('Farfalle pasta'),'444444');assert.equal(found('Toilet paper'),undefined);
});
test('a product picked by hand is not replaced by a pasted order',()=>{
 const picked=pickProduct([],'Eggs',{item:'999999',title:'Eggland’s Best Eggs, 12 Count'});
 assert.equal(productFor({name:'eggs'},learnProducts(picked,[{item:'111111',title:'Great Value Large White Eggs, 18 Count'}],['eggs'])).item,'999999');
});
test('enough packages are ordered for what the list needs',()=>{
 const count=(name,amount,unit,title)=>productCount({name,amount,unit},title);
 assert.equal(count('eggs',30,'each','Great Value Large White Eggs, 18 Count'),2);
 assert.equal(count('eggs',1,'dozen','Great Value Large White Eggs, 18 Count'),1);
 assert.equal(count('milk',2,'cup','Great Value Whole Vitamin D Milk, Gallon, 128 fl oz'),1);
 assert.equal(count('milk',20,'cup','Great Value Whole Vitamin D Milk, Half Gallon, 64 fl oz'),3);
 assert.equal(count('pasta',600,'g','Barilla Farfalle Pasta, 16 oz'),2);
 assert.equal(count('black beans',3,'can','Great Value Black Beans, 15.5 oz'),3);
 assert.equal(count('avocado',2,'each','Fresh Hass Avocados, Each'),2);
 assert.equal(count('banana',1,'each','Fresh Banana, Each'),1);
 assert.equal(count('Paper towels',1,'each','Bounty Select-A-Size Paper Towels, 12 Double Rolls'),1);
});
test('the cart link lists each product once with its total',()=>{
 assert.equal(cartLink([{item:'111111',count:2},{item:'222222',count:1},{item:'111111',count:1},{item:'333333',count:0}]),'https://www.walmart.com/sc/cart/addToCart?items=111111_3,222222_1');
 assert.equal(cartLink([]),'');
});

test('prescriptions are never brought over, and older products get the better names',()=>{
 assert.deepEqual(productsFromHash('#walmart-order='+encodeURIComponent(JSON.stringify([['12345678',1,'Prescription details'],['87654321',2,'Fresh Bell Peppers, 3 Count']]))).map(row=>row.item),['87654321']);
 const saved=tidyProducts([{id:'prescription detail',name:'Prescription details',item:'12345678',title:'Prescription details'},{id:'sugar pear',name:'Sugar pears',item:'222222',title:'Great Value No Sugar Added Canned Sliced Pears, 14.5 oz'},{id:'milk',name:'Milk',item:'333333',title:'My own pick',picked:true}]);
 assert.deepEqual(saved.map(row=>row.name),['Pears','Milk']);assert.equal(productFor({name:'pears'},saved).item,'222222');
});
