import test from 'node:test';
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
 const {aisleFor}=await import('../household-model.js');
 const cases=[['eggs',,'Dairy & eggs'],['eggplant',,'Produce'],['peanut butter',,'Pantry & other'],['butter',,'Dairy & eggs'],['black pepper',,'Pantry & other'],['bell pepper',,'Produce'],
  ['chicken broth',,'Pantry & other'],['chicken',,'Meat & seafood'],['tomato','can','Pantry & other'],['tomatoes','each','Produce'],['coconut milk','can','Pantry & other'],['milk','bottle','Dairy & eggs'],
  ['frozen peas',,'Frozen'],['ice cream',,'Frozen'],['soy sauce',,'Pantry & other'],['heavy cream',,'Dairy & eggs'],['brown rice',,'Pantry & other']];
 for(const [name,unit,aisle] of cases)assert.equal(aisleFor(name,unit),aisle,`${name} (${unit||'no unit'})`);
});
