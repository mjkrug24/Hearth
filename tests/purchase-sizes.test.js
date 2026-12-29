import test from 'node:test';
import assert from 'node:assert/strict';
import {buyAgain,buyingText,kitchenAmount,packBought,purchaseFor,stockFor} from '../purchase-sizes.js';
import {cookingPreview,plannedShoppingChanges,shoppingPreview} from '../household-model.js';
import {validateChanges} from '../api/_lib/household.js';

const item=(name,amount,unit,more={})=>({name,amount,unit,...more});
test('Groceries are bought in store sizes that cover what recipes need',()=>{
 for(const [name,amount,unit,buy,need] of [['milk',2,'cup','1 half gallon','2 cups'],['milk',10,'cup','1 gallon','10 cups'],['milk',20,'cup','2 gallons','20 cups'],['Milk',1,'each','1 half gallon',''],['Milk',2,'gallon','2 gallons',''],
  ['Eggs',4,'each','1 dozen','4'],['Eggs',14,'each','18-pack','14'],['chicken',300,'g','1 lb','10.6 oz'],['chicken',1200,'g','3 lb','2.6 lb'],['olive oil',5,'tbsp','17 fl oz bottle','5 tbsp'],['pasta',238.06,'g','16 oz box','8.4 oz'],
  ['black beans',2,'cup','2 × 15 oz cans','2 cups'],['black beans',2,'can','2 cans',''],['garlic cloves (minced)',4,'each','1 head','4 cloves'],['slices tomatoes',8,'each','2','8 slices'],['slices whole wheat bread',8,'each','1 loaf','8 slices'],
  ['green leaf lettuce leaves',8,'each','1 head','8 leaves'],['paprika',1.5,'tsp','1 spice jar','1.5 tsp'],['salmon',2,'fillet','2 fillets',''],['potato',6,'each','6',''],['cucumber',.5,'each','1','½'],['Dragon scales',3,'oz','3 oz','']])
  assert.deepEqual(buyingText(item(name,amount,unit)),{buy,need},name+' '+amount+' '+unit);
});
test('A reminder to buy one is a package, not one ounce; a planned amount still says what it is for',()=>{
 assert.deepEqual(buyingText(item('Cream cheese',1,'oz')),{buy:'8 oz block',need:''});
 assert.deepEqual(buyingText(item('Cream cheese',1,'oz',{planAmount:1})),{buy:'8 oz block',need:'1 oz'});
 assert.deepEqual(buyingText(item('Mountain trail mix',1,'oz')),{buy:'1',need:''});
});
test('Purchases go away in amounts to cook from, in the unit the pantry already uses',()=>{
 const stock=(...args)=>{const {amount,unit}=stockFor(...args);return [amount,unit];};
 assert.deepEqual(stock(item('milk',2,'cup')),[8,'cup']);assert.deepEqual(stock(item('Milk',1,'gallon')),[16,'cup']);
 assert.deepEqual(stock(item('Eggs',1,'dozen')),[12,'each']);assert.deepEqual(stock(item('Whole wheat bread',2,'loaf')),[40,'slice']);
 assert.deepEqual(stock(item('olive oil',5,'tbsp')),[34,'tbsp']);assert.deepEqual(stock(item('garlic',4,'clove')),[12,'clove']);
 const [amount,unit]=stock(item('spinach',6,'cup'),[item('spinach',0,'cup')]);assert.equal(unit,'cup');assert.ok(amount>9&&amount<10);
 assert.deepEqual(stock(item('tomato',3,'each')),[3,'each']);assert.deepEqual(stock(item('black beans',2,'can')),[2,'can']);
});
test('The size last bought is suggested next time',()=>{
 const pack=packBought('Milk',16,'cup',1);assert.deepEqual(pack,{amount:16,unit:'cup'});
 assert.equal(purchaseFor(item('milk',2,'cup'),pack).text,'1 gallon');
 assert.deepEqual(buyAgain(item('Milk',0,'cup',{pack})),{name:'Milk',amount:1,unit:'gallon',pack});
 assert.equal(buyingText(item('Mountain trail mix',40,'oz',{pack:{amount:40,unit:'oz'}})).buy,'40 oz pack');
 assert.equal(packBought('Bananas',6,'each',6),null);assert.equal(packBought('Ground beef',2.73,'lb',1),null);
 assert.deepEqual(buyAgain(item('Cream cheese',0,'oz')),{name:'Cream cheese',amount:8,unit:'oz'});
 const saved=validateChanges([{item:{id:'0b0e7a52-6b9c-4f0e-9a5e-3c1f0f2f7a11',kind:'pantry',name:'Milk',amount:16,unit:'cup',pack},remove:false}],['me']);
 assert.match(JSON.stringify(saved),/"pack":\{"amount":16,"unit":"cup"\}/);
});
test('Pantry amounts read the way a cook would say them',()=>{
 for(const [amount,unit,text] of [[34,'tbsp','2⅛ cups'],[3,'tbsp','3 tbsp'],[.875,'gallon','14 cups'],[1,'gallon','1 gallon'],[7.75,'cup','7¾ cups'],[.5,'each','½'],[2,'each','2'],[4.59,'lb','4.59 lb'],[24,'tsp','8 tbsp'],[1,'cup','1 cup']])assert.equal(kitchenAmount(amount,unit),text);
});
test('Small recipe amounts draw on whole foods and bulk packages',()=>{
 const recipe={id:'r',name:'Sandwiches',servings:2,portions:[item('slices tomatoes',6,'each'),item('milk',.5,'cup'),item('potatoes',2,'each'),item('garlic cloves (minced)',3,'each')]};
 const meal={id:'m',name:recipe.name,servings:2,recipeSnapshot:recipe},pantry=[item('Tomatoes',3,'each',{id:'t'}),item('Milk',1,'gallon',{id:'k'}),item('Potatoes',5,'lb',{id:'p'}),item('Garlic',1,'head',{id:'g'})];
 assert.deepEqual(plannedShoppingChanges([meal],[],pantry,[]),[]);
 const used=Object.fromEntries(cookingPreview(meal,[],pantry).rows.map(row=>[row.id,row.amount]));
 assert.deepEqual(used,{t:.98,k:.03,p:.76,g:.25});
 assert.equal(shoppingPreview([meal],[],[],[])[0].name,'tomatoes');
});
