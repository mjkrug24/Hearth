import test from 'node:test';
import assert from 'node:assert/strict';
import {preferredPantryUnit,normalizePantryNutrition,normalizeServingConversion,pantryNutritionForUnit} from '../pantry-model.js';
import {nutritionFromCameraText,nutritionFromLabelText} from '../nutrition-label.js';
import {barcodeCandidates,nutritionForProduct} from '../api/_lib/food-lookup.js';
import {validateChanges} from '../api/_lib/household.js';

test('Bread purchases default to slices and preserve explicit measured and specialty units',()=>{
 assert.equal(preferredPantryUnit('Whole wheat bread','loaf'),'slice');
 assert.equal(preferredPantryUnit('White bread','g'),'g');
 assert.equal(preferredPantryUnit('Bread flour','bag'),'bag');
});

test('Nutrition uses confirmed count-to-weight equivalences and preserves known zeroes',()=>{
 const nutrition=normalizePantryNutrition({amount:100,unit:'g',macros:{protein:9,carbs:40,fat:0,calories:200}});
 const servingConversion=normalizeServingConversion({amount:28,unit:'g',quantity:1,quantityUnit:'slice'});
 assert.deepEqual(servingConversion,{amount:1,unit:'slice',quantity:28,quantityUnit:'g'});
 assert.deepEqual(pantryNutritionForUnit({nutrition,servingConversion},'slice'),{...nutrition,amount:100/28,unit:'slice'});
 assert.deepEqual(normalizePantryNutrition({amount:1,unit:'slice',macros:{fat:0}}).macros,{fat:0});
 assert.equal(pantryNutritionForUnit({nutrition:{amount:1,unit:'slice',macros:{calories:65}}},'slice'),null);
 const item={id:crypto.randomUUID(),kind:'pantry',name:'Wheat bread',amount:20,unit:'slice',nutrition,servingConversion};
 assert.deepEqual(validateChanges([{item}],[])[0].item.details,{amount:20,unit:'slice',nutrition,servingConversion});
});

test('Label OCR text recognizes a serving and explicit package count without guessing missing values',()=>{
 const data=nutritionFromLabelText('Nutrition Facts\n10 servings per container\nServing size 2 slices (56 g)\nCalories 140\nTotal Fat 2g 3%\nTotal Carbohydrate 26g\nProtein 6 g');
 assert.deepEqual(data.nutrition.macros,{calories:140,protein:6,carbs:26,fat:2});
 assert.deepEqual(data.packageQuantity,{amount:20,unit:'slice'});
 assert.deepEqual(data.servingConversion,{amount:2,unit:'slice',quantity:56,quantityUnit:'g'});
 const partial=nutritionFromLabelText('About 15 servings per container\nServing size 1 slice (28g)\nCalories 70\nProtein 3 g');
 assert.deepEqual(partial.nutrition.macros,{calories:70,protein:3});
 assert.equal(partial.packageQuantity,undefined);
 assert.ok(partial.warnings.length);
});

test('Live recognition waits for a readable serving and enough nutrition fields',()=>{
 assert.equal(nutritionFromCameraText('200 calories\nProtein 10g'),null);
 assert.equal(nutritionFromCameraText('Nutrition Facts\nServing size 1 slice (28g)\nCalories 70'),null);
 const result=nutritionFromCameraText('Nutrition Facts\nServing size 1 slice (28g)\nCalories 70\nTotal Fat 1g\nProtein 3g');
 assert.equal(result.nutrition.reference,'Nutrition label camera');
 assert.deepEqual(result.nutrition.macros,{calories:70,fat:1,protein:3});
});

test('Barcode input validates checksums and product metadata keeps nutrition basis and label attribution',()=>{
 assert.deepEqual(barcodeCandidates('036000291452'),['036000291452','0036000291452']);
 assert.deepEqual(barcodeCandidates('036000291453'),[]);
 const product=nutritionForProduct({product_name:'Wheat bread',quantity:'20 slices',serving_size:'1 slice (28g)',
  nutriments:{proteins_serving:3,carbohydrates_serving:12,fat_serving:0,'energy-kcal_serving':60}},'036000291452');
 assert.deepEqual(product.nutrition,{amount:1,unit:'slice',macros:{calories:60,protein:3,carbs:12,fat:0},source:'reference',reference:'Open Food Facts 036000291452'});
 assert.deepEqual(product.packageQuantity,{amount:20,unit:'slice'});
 assert.deepEqual(product.servingConversion,{amount:1,unit:'slice',quantity:28,quantityUnit:'g'});
});
