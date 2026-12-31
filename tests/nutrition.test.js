import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMacros,normalizeMacroLogs,recipeMacros,macroCalories,dayCalories,dayMacros,remainingMacros,mealFit,mealEffect,sharedMealFit,nutritionDescription,recipeIngredientNutrition} from '../nutrition.js';
import {hasIngredient,normalizeCustomRecipe} from '../recipes.js';

const targets={protein:100,carbs:100,fat:40};

test('macro input normalizes grams and rejects incomplete or invalid values',()=>{
 assert.deepEqual(normalizeMacros({protein:'12.34',carbs:'0',fat:5}),{protein:12.3,carbs:0,fat:5});
 assert.equal(normalizeMacros({protein:'',carbs:null,fat:''},{optional:true}),null);
 assert.equal(normalizeMacros(null,{optional:true}),null);
 for(const value of [
  {protein:10,carbs:'',fat:5},
  {protein:-1,carbs:10,fat:5},
  {protein:10,carbs:Infinity,fat:5},
  {protein:10,carbs:10,fat:1001}
 ])assert.throws(()=>normalizeMacros(value),/macro|protein|carbs|fat/i);
});

test('recipe macros scale to the portion eaten without changing the recipe',()=>{
 const recipe={macros:{protein:20,carbs:35.5,fat:8}};
 assert.deepEqual(recipeMacros(recipe,1.5),{protein:30,carbs:53.3,fat:12});
 assert.deepEqual(recipe.macros,{protein:20,carbs:35.5,fat:8});
 assert.equal(recipeMacros({},1),null);
 assert.throws(()=>recipeMacros(recipe,0),/servings/i);
});

test('daily totals use consumed log snapshots for only the selected day',()=>{
 const logs=[
  {date:'2026-12-02',macros:{protein:30,carbs:40,fat:10}},
  {date:'2026-12-02',macros:{protein:12.5,carbs:15,fat:4.5}},
  {date:'2026-12-03',macros:{protein:100,carbs:100,fat:100}}
 ];
 assert.deepEqual(dayMacros(logs,'2026-12-02'),{protein:42.5,carbs:55,fat:14.5});
 assert.deepEqual(dayMacros(logs,'2026-12-04'),{protein:0,carbs:0,fat:0});
 assert.deepEqual(remainingMacros(targets,dayMacros(logs,'2026-12-02')),{protein:57.5,carbs:45,fat:25.5});
});

test('meal recommendation order responds to the macros actually remaining',()=>{
 const proteinMeal={macros:{protein:40,carbs:10,fat:5}};
 const carbMeal={macros:{protein:10,carbs:60,fat:5}};
 const needCarbs={protein:90,carbs:10,fat:20};
 const needProtein={protein:10,carbs:90,fat:20};
 assert(mealFit(carbMeal,targets,needCarbs).score>mealFit(proteinMeal,targets,needCarbs).score);
 assert(mealFit(proteinMeal,targets,needProtein).score>mealFit(carbMeal,targets,needProtein).score);
 assert.match(mealFit(carbMeal,targets,needCarbs).reason,/carbs/);
 assert.match(mealFit(proteinMeal,targets,needProtein).reason,/protein/);
});

test('meal fit gives no target-based recommendation without targets or nutrition data',()=>{
 const meal={macros:{protein:20,carbs:30,fat:10}};
 assert.equal(mealFit(meal,null,{protein:0,carbs:0,fat:0}),null);
 assert.equal(mealFit({},targets,{protein:0,carbs:0,fat:0}),null);
 assert.deepEqual(mealFit(meal,targets,targets),{score:0,reason:'Daily targets reached'});
});

test('invalid cached food logs cannot poison daily totals or crash rendering',()=>{
 const valid={id:'food',date:'2026-12-02',name:'Lunch',macros:{protein:30,carbs:40,fat:10}};
 assert.deepEqual(normalizeMacroLogs([null,{},valid,{...valid,id:'bad-date',date:'2026-02-30'},{...valid,id:'bad-macros',macros:{protein:Infinity,carbs:2,fat:3}}]),[valid]);
 assert.deepEqual(dayMacros([null,{date:valid.date,macros:{protein:Infinity,carbs:-1}},valid],valid.date),valid.macros);
});

test('label calories scale with portions and mix with estimated older logs',()=>{
 const values=normalizeMacros({protein:10,carbs:20,fat:5,calories:180});assert.equal(macroCalories(recipeMacros({macros:values},1.5)),270);
 assert.equal(dayCalories([{date:'2026-09-15',macros:values},{date:'2026-09-15',macros:{protein:10,carbs:20,fat:5}},{date:'2026-09-16',macros:values}],'2026-09-15'),345);
 assert.throws(()=>normalizeMacros({protein:1,carbs:1,fat:1,calories:-1}));assert.throws(()=>normalizeMacros({calories:100},{optional:true}));
});

const ingredient=(name,amount,unit,basisAmount,basisUnit,macros)=>({
 name,amount,unit,nutrition:{amount:basisAmount,unit:basisUnit,source:'label',macros}
});

test('ingredient nutrition scales across compatible dimensions and uses documented calories when available',()=>{
 const oats=ingredient('oats',100,'g',1,'oz',{protein:4,carbs:18,fat:2,calories:110});
 const milk=ingredient('milk',1,'cup',2,'tbsp',{protein:1,carbs:1.5,fat:1});
 const result=recipeIngredientNutrition([oats,milk],2);
 assert.deepEqual(result,{macros:{protein:11.1,carbs:37.7,fat:7.5,calories:270},issues:[],calorieSource:'mixed'});
 assert.match(nutritionDescription({...result,macroSource:'ingredients'}),/Some calories estimated/);
});

test('incomplete and incompatible ingredient nutrition cannot produce a partial recipe total',()=>{
 const dry=ingredient('flour',2,'cup',100,'g',{protein:10,carbs:76,fat:1,calories:364});
 const water={name:'mystery powder',amount:1,unit:'cup'};
 const recipe={name:'Dough',servings:4,portions:[dry,water],steps:['Mix.']};
 assert.deepEqual(recipeIngredientNutrition(recipe.portions,4),{macros:null,issues:[
  'flour: cup and g need matching units or a measured conversion.','mystery powder: enter ingredient nutrition.'
 ]});
 const review=normalizeCustomRecipe(recipe);
 assert.equal(review.macros,null);
 assert.equal(review.macroSource,'review');
 assert.match(nutritionDescription(review),/needs review/);
});

test('whole-recipe label values take precedence and log snapshots preserve sources after a recipe changes',()=>{
 const portions=[ingredient('milk',200,'ml',0.1,'l',{protein:3,carbs:5,fat:2,calories:42})];
 const recipe=normalizeCustomRecipe({name:'Milk',servings:2,portions,steps:['Pour.']});
 assert.deepEqual(recipe.macros,{protein:3,carbs:5,fat:2,calories:42});
 assert.equal(recipe.macroSource,'ingredients');
 const entry={id:'milk',name:'Milk',date:'2026-12-02',macroSource:recipe.macroSource,macros:recipeMacros(recipe,2)};
 const revised=normalizeCustomRecipe({...recipe,servings:1});
 assert.deepEqual(revised.macros,{protein:6,carbs:10,fat:4,calories:84});
 assert.deepEqual(normalizeMacroLogs([entry]),[entry]);
 assert.equal(macroCalories(entry.macros),84);
 const label=normalizeCustomRecipe({...recipe,macroSource:'label',macros:{protein:9,carbs:12,fat:5,calories:110}});
 assert.equal(label.macroSource,'label');
 assert.equal(label.macros.calories,110);
 assert.deepEqual(normalizeCustomRecipe(label),label);
});

test('ingredient lookup treats punctuation in label names literally',()=>{
 assert.equal(hasIngredient([{name:'cereal [brand'}],'cereal [brand'),true);
 assert.equal(hasIngredient([{name:'cereal X brand'}],'cereal . brand'),false);
 assert.equal(hasIngredient([{name:'constructor'}],'constructor'),true);
});

test('a serving’s effect lists what is left and what goes over, and a shared fit averages everyone',()=>{
 const meal={macros:{protein:20,carbs:30,fat:10}},consumed={protein:50,carbs:80,fat:10};
 assert.equal(mealEffect(meal,targets,consumed,610),'260 kcal, 30 g protein, 20 g fat left · 10 g carbs over');
 assert.equal(mealEffect(meal,null,consumed,610),'');assert.equal(mealEffect({},targets,consumed,610),'');
 const days=[{label:'Mike',targets,consumed},{label:'Emilee',targets,consumed:{protein:0,carbs:0,fat:0}}],fits=days.map(day=>mealFit(meal,day.targets,day.consumed));
 assert.equal(sharedMealFit(meal,days).score,(fits[0].score+fits[1].score)/2);
 assert.equal(sharedMealFit(meal,days.slice(0,1)).reason,fits[0].reason);
 assert.equal(sharedMealFit(meal,[]),null);
});
