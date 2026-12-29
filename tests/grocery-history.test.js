import test from 'node:test';
import {aisleOf,groupByAisle} from '../food-aisles.js';
import assert from 'node:assert/strict';
import {groceryHistory} from '../household-model.js';

test('bought-before suggestions come from the pantry and checked-off groceries, newest first',()=>{
 const pantry=[{name:'Whole milk',unit:'cup',updatedAt:'2026-09-01T00:00:00Z'},{name:'Oat milk',unit:'carton',updatedAt:'2026-09-10T00:00:00Z'},{name:'Eggs',unit:'each'}];
 const groceries=[{name:'Milk',unit:'gallon',done:true,updatedAt:'2026-09-12T00:00:00Z'},{name:'whole milk',unit:'pint',done:true,updatedAt:'2026-08-01T00:00:00Z'},{name:'Almond milk',unit:'carton',done:false}];
 assert.deepEqual(groceryHistory(pantry,groceries,'milk'),[{name:'Milk',unit:'gallon'},{name:'Oat milk',unit:'carton'},{name:'Whole milk',unit:'cup'}]);
 // Nothing already on the list, nothing for a single letter, and at most the limit.
 assert.deepEqual(groceryHistory(pantry,groceries,'almond'),[]);
 assert.deepEqual(groceryHistory(pantry,groceries,'m'),[]);
 assert.equal(groceryHistory(pantry,groceries,'milk',2).length,2);
 assert.deepEqual(groceryHistory([{name:'Rice'}],[],'rice'),[{name:'Rice',unit:'each'}]);
});

test('fractional amounts of whole-bought items say how many to buy',async()=>{
 const {wholeToBuy,listName}=await import('../household-model.js');
 assert.equal(wholeToBuy(0.5,'each'),1);
 assert.equal(wholeToBuy(2.25,'can'),3);
 assert.equal(wholeToBuy(2,'each'),null);
 assert.equal(wholeToBuy(0.5,'cup'),null);
 assert.equal(wholeToBuy(1.5,undefined),2);
 assert.equal(wholeToBuy(0,'each'),null);
 assert.equal(listName('salmon'),'Salmon');
 assert.equal(listName('éclair'),'Éclair');
 assert.equal(listName(''),'');
});

test('groceries land in the right aisle, using the unit for canned and bottled goods',async()=>{
 const {aisleFor}=await import('../food-aisles.js');
 const cases=[['eggs',,'Dairy & eggs'],['eggplant',,'Produce'],['peanut butter',,'Dry goods'],['butter',,'Dairy & eggs'],['black pepper',,'Dry goods'],['bell pepper',,'Produce'],
  ['chicken broth',,'Dry goods'],['chicken',,'Meat & seafood'],['tomato','can','Dry goods'],['tomatoes','each','Produce'],['coconut milk','can','Dry goods'],['milk','bottle','Dairy & eggs'],
  ['frozen peas',,'Frozen'],['ice cream',,'Frozen'],['soy sauce',,'Dry goods'],['heavy cream',,'Dairy & eggs'],['brown rice',,'Dry goods'],
  ['paper towels',,'Other'],['Dawn dish soap','bottle','Other'],['Ziploc bags',,'Other'],['trash bags',,'Other'],['shampoo','bottle','Other'],['dog food',,'Other'],
  ['fruit cocktail','oz','Dry goods'],['fruit snacks',,'Dry goods'],['salt and pepper','pinch','Dry goods'],['egg noodles',,'Dry goods'],['potato chips',,'Dry goods'],['hot dog buns',,'Dry goods'],['Mandarin oranges','oz','Dry goods'],
  ['oranges',,'Produce'],['Caesar salad kit',,'Produce'],['butter lettuce',,'Produce'],['spring mix',,'Produce'],['popcorn',,'Dry goods'],['Eggnog','cup','Dairy & eggs'],['American slices',,'Dairy & eggs'],['Tuna',,'Dry goods'],['tuna steak',,'Meat & seafood'],['Chicken Wings','pack','Meat & seafood'],['Protien Bars','box','Dry goods']];
 for(const [name,unit,aisle] of cases)assert.equal(aisleFor(name,unit),aisle,`${name} (${unit||'no unit'})`);
});

test('typicalKeepDays guesses short keep-by times for fresh food and none for shelf-stable or frozen',async()=>{
 const {typicalKeepDays}=await import('../household-model.js');
 for(const [name,unit,days] of [
  ['Milk','gallon',7],['Greek yogurt','cup',7],['Eggs','each',21],['Cheddar cheese','each',21],['Fresh mozzarella','each',7],
  ['Chicken breast','lb',2],['Ground beef','lb',2],['Pork chops','lb',3],['Deli turkey','lb',3],['Salmon','fillet',2],
  ['Strawberries','pint',3],['Bananas','each',4],['Bread','loaf',4],['Spinach','bag',5],['Bell pepper','each',7],
  ['Green onions','bunch',7],['Onions','each',30],['Sweet potatoes','each',21],['Lemons','each',14],
 ])assert.equal(typicalKeepDays(name,unit),days,name);
 for(const [name,unit] of [
  ['Chicken broth','carton'],['Coconut milk','can'],['Peanut butter','jar'],['Olive oil','bottle'],['Rice','bag'],['Pasta','box'],
  ['Frozen peas','bag'],['Ice cream','each'],['Bread crumbs','box'],['Potato chips','bag'],['Orange juice','carton'],
  ['Black pepper','each'],['Tomato sauce','jar'],['Canned tomatoes','can'],['',''],
 ])assert.equal(typicalKeepDays(name,unit),null,name);
});

test('amountWithUnit pluralizes counted units for list rows and leaves each and abbreviations alone',async()=>{
 const {amountWithUnit}=await import('../household-model.js');
 assert.deepEqual([[3,'cup'],[1,'cup'],[0.5,'gallon'],[2,'gallon'],[1.5,'cup'],[2,'fillet'],[2,'lb'],[3,'g'],[8,'each'],[2,''],[2,'cartons']].map(([n,u])=>amountWithUnit(n,u)),
  ['3 cups','1 cup','0.5 gallon','2 gallons','1.5 cups','2 fillets','2 lb','3 g','8 each','2 each','2 cartons']);
});

test('a chosen category wins, the old combined one is sorted again, and Other comes last',()=>{
 assert.equal(aisleOf({name:'Coffee',aisle:'Farm stand'}),'Farm stand');
 assert.equal(aisleOf({name:'Paper towels',aisle:'Pantry & other'}),'Other');
 assert.equal(aisleOf({name:'Rice',aisle:'Pantry & other'}),'Dry goods');
 assert.equal(aisleOf({name:'Fruit cocktail',unit:'oz',aisle:'Produce'}),'Dry goods');
 assert.equal(aisleOf({name:'Tomatoes',aisle:'Produce'}),'Produce');
 assert.deepEqual(groupByAisle([{name:'Soap'},{name:'Rice'},{name:'Spinach'},{name:'Oats'}]).map(([aisle,items])=>[aisle,items.length]),[['Dry goods',2],['Produce',1],['Other',1]]);
});
