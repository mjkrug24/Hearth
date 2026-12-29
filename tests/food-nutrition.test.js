import test from 'node:test';
import assert from 'node:assert/strict';
import {basicFoodNames,basicFoodUnits,basicNutrition,basicNutritionText} from '../food-nutrition.js';
import {ingredientUnits,normalizeIngredientNutrition,nutritionDescription,recipeIngredientNutrition} from '../nutrition.js';
import {canLogPantry,pantryPortion} from '../pantry-log-ui.js';
import {normalizeCustomRecipe,recipes,withNutrition} from '../recipes.js';

test('Basic foods have USDA values in the unit they are measured in',()=>{
 assert.deepEqual(basicNutrition('Chicken breast','lb').macros,{protein:22.5,carbs:0,fat:2.6,calories:120});
 assert.equal(basicNutritionText('Chicken breast','g'),'120 kcal per 100 g');
 assert.equal(basicNutritionText('Large eggs','each'),'72 kcal each');
 assert.equal(basicNutritionText('Olive oil','tbsp',{macros:true}),'119 kcal, 0 g protein, 0 g carbs, 13.5 g fat per tbsp');
 for(const name of ['Tomatoes','roma tomato','2 ripe tomatoes, diced'.slice(2)])assert.match(basicNutrition(name).reference,/^USDA 11529/);
 assert.match(basicNutrition('tomato','can').reference,/^USDA 11531/);
 assert.deepEqual(basicFoodUnits('garlic').slice(0,2),['each','clove']);
});
test('Foods that only share a word, are cooked, or lack a weight for the unit are left alone',()=>{
 for(const name of ['strawberry milk','tomato soup','dried cranberries','chicken, cooked','grilled chicken','apple pie','',null])assert.equal(basicNutrition(name,'cup'),null,String(name));
 assert.equal(basicNutrition('blueberries','bag'),null);assert.equal(basicNutrition('spinach','each'),null);
});
test('Every built-in food gives valid values that roughly agree with its macros',()=>{
 for(const name of basicFoodNames())for(const unit of ingredientUnits){
  const basis=basicNutrition(name,unit);if(!basis)continue;
  assert.ok(normalizeIngredientNutrition(basis),name+' '+unit);
 }
 for(const name of basicFoodNames()){
  const {protein,carbs,fat,calories}=basicNutrition(name,'g').macros,estimate=protein*4+carbs*4+fat*9;
  // Alcohol, and spices that are mostly fibre, don't follow 4/4/9.
  if(!/^USDA (02|1916|1410|1837)/.test(basicNutrition(name,'g').reference))assert.ok(Math.abs(estimate-calories)<=Math.max(30,calories*.36),`${name}: ${calories} vs ${estimate}`);
 }
});
test('Recipes total themselves from basic foods, and a label wins',()=>{
 const recipe={name:'Eggs on toast',servings:1,steps:['Cook.'],portions:[{name:'eggs',amount:2,unit:'each'},{name:'bread',amount:1,unit:'slice'}]};
 const saved=normalizeCustomRecipe(recipe);
 assert.equal(saved.macroSource,'ingredients');assert.equal(saved.macros.calories,221);
 assert.equal(withNutrition(recipe).macros.calories,221);
 const label={amount:1,unit:'slice',source:'label',macros:{protein:5,carbs:20,fat:1,calories:110}};
 assert.equal(recipeIngredientNutrition([recipe.portions[0],{...recipe.portions[1],nutrition:label}],1).macros.calories,254);
 const unknown=normalizeCustomRecipe({...recipe,portions:[...recipe.portions,{name:'secret sauce',amount:1,unit:'tbsp'}]});
 assert.equal(unknown.macros,null);assert.equal(unknown.macroSource,null);
 // With most ingredients known, reading it back gives an estimate that says what is missing.
 const estimate=withNutrition(unknown);
 assert.equal(estimate.macros.calories,221);assert.equal(nutritionDescription(estimate),'Estimate without secret sauce');
 assert.equal(withNutrition({...unknown,portions:[recipe.portions[0],...['a','b'].map(name=>({name,amount:1,unit:'each'}))]}).macros,null);
 // The example recipes' estimates and the built-in values should tell the same story.
 for(const example of recipes){const {macros,issues}=recipeIngredientNutrition(example.portions,example.servings);assert.deepEqual(issues,[],example.name);assert.ok(Math.abs(macros.protein-example.macros.protein)<=12,example.name);}
});
test('Pantry items without a label can be logged from built-in values',()=>{
 assert.equal(canLogPantry({name:'Bananas',amount:3,unit:'each'}),true);
 assert.equal(pantryPortion({name:'Bananas',amount:3,unit:'each'},2).macros.calories,210);
 assert.equal(pantryPortion({name:'Chicken breast',amount:2,unit:'lb'},.5).macros.calories,272);
 assert.equal(canLogPantry({name:'Mystery',amount:3,unit:'each'}),false);
});
test('Names as imported recipes write them are understood',()=>{
 const kcal=(name,unit)=>{const {macros}=recipeIngredientNutrition([{name,amount:1,unit}],1);return macros?.calories;};
 for(const [name,unit,calories] of [['slices tomatoes','each',4],['pints cherry tomatoes','each',54],['garlic cloves (minced)','each',5],['slices provolone cheese','each',98],['slices whole wheat bread (or bread of your choice)','each',81],
  ['all-natural peanut butter (smooth or chunky, your choice)','tbsp',96],['raspberry preserves (or your favorite flavor)','tbsp',56],['green leaf lettuce leaves','each',4],['salt and pepper (to taste)','pinch',0],['block feta cheese','oz',75],
  ['fresh basil (packed and chopped, plus more for serving)','cup',6],['cavatappi pasta (or pasta of choice)','oz',105],['sliced deli turkey','oz',31]])
  assert.ok(Math.abs(kcal(name,unit)-calories)<=2,`${name}: ${kcal(name,unit)} vs ${calories}`);
});
