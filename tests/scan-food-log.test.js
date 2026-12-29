import test from 'node:test';
import assert from 'node:assert/strict';
import {scannedFood,portionChoices,scannedEntry,rememberScanned} from '../scan-food-log.js';
import {nutritionForProduct} from '../api/_lib/food-lookup.js';

const pick=(food,unit)=>portionChoices(food).find(choice=>choice.unit===unit);
const log=(food,amount,unit)=>scannedEntry({name:'Food',amount,choice:pick(food,unit),macros:food.nutrition.macros,source:'reference',date:'2026-12-29'});

test('Values listed only per 100 g become one serving when the serving size is known',()=>{
 const product=nutritionForProduct({product_name:'Granola',serving_size:'2/3 cup (55 g)',nutriments:{'energy-kcal_100g':400,proteins_100g:10,carbohydrates_100g:60,fat_100g:20}},'036000291452');
 const food=scannedFood(product);
 assert.equal(food.nutrition.amount,55);assert.equal(food.serving,true);
 assert.deepEqual(log(food,1,'serving').macros,{protein:5.5,carbs:33,fat:11,calories:220});
 assert.deepEqual(log(food,110,'g').macros,{protein:11,carbs:66,fat:22,calories:440});
 assert.equal(log(food,2,'serving').name,'Food (2 servings)');
});
test('Without a serving size the amount is weighed, not guessed',()=>{
 const food=scannedFood({nutrition:{amount:100,unit:'g',source:'reference',macros:{calories:250,protein:5,carbs:30,fat:12}}});
 assert.equal(food.serving,false);assert.deepEqual(portionChoices(food).map(choice=>choice.unit),['g','oz']);
 assert.equal(log(food,50,'g').macros.calories,125);
});
test('Slices, servings and grams of the same label agree',()=>{
 const food=scannedFood({nutrition:{amount:2,unit:'slice',macros:{calories:140,protein:6,carbs:26,fat:2}},servingConversion:{amount:2,unit:'slice',quantity:56,quantityUnit:'g'}});
 assert.deepEqual(portionChoices(food).map(choice=>choice.unit),['serving','slice','g','oz']);
 for(const [amount,unit] of [[1,'serving'],[2,'slice'],[56,'g']])assert.equal(log(food,amount,unit).macros.calories,140,unit);
 const weighed=scannedFood({nutrition:{amount:28,unit:'g',macros:{calories:70,protein:3,carbs:13,fat:1}},servingConversion:{amount:1,unit:'slice',quantity:28,quantityUnit:'g'}});
 assert.equal(log(weighed,2,'slice').macros.calories,140);
});
test('An unknown product starts as one serving to fill in, and incomplete values cannot be logged',()=>{
 const food=scannedFood({barcode:'036000291452'});
 assert.equal(food.nutrition,null);assert.equal(food.serving,true);
 assert.throws(()=>scannedEntry({name:'x',amount:1,choice:{unit:'serving',share:1},macros:{protein:3},date:'2026-12-29'}),/protein, carbs, and fat/);
});
test('Remembering a scan keeps what the pantry already knows about the package',()=>{
 const nutrition={amount:1,unit:'slice',macros:{protein:3,carbs:13,fat:1},source:'label'};
 const saved=[{id:'00036000291452',name:'Bread',unit:'loaf',nutrition:null,servingConversion:null,packageQuantity:{amount:18,unit:'loaf'}},{id:'other'}];
 const next=rememberScanned(saved,'036000291452',{name:'Wheat bread',nutrition});
 assert.equal(next.length,2);
 assert.deepEqual({name:next[1].name,unit:next[1].unit,pack:next[1].packageQuantity.amount,protein:next[1].nutrition.macros.protein},{name:'Wheat bread',unit:'loaf',pack:18,protein:3});
 assert.equal(rememberScanned([],'036000291452',{name:'New',nutrition})[0].unit,'each');
});
