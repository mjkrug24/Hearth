import test from 'node:test';
import assert from 'node:assert/strict';
import {repeatWeekPlan} from '../meal-week.js';
import {prepPortions} from '../leftovers.js';

test('repeating last week copies meals forward, relinks prep portions and skips planned slots',()=>{
 const snapshot={id:'chili',name:'Chili',servings:6};
 const batch={id:'b',kind:'meals',name:'Chili',recipeId:'chili',recipeSnapshot:snapshot,servings:6,due:'2026-12-06',mealSlot:'dinner',done:true,leftoverServings:0};
 const portions=['2026-12-07','2026-12-08'].map((due,i)=>({id:'p'+i,kind:'meals',name:'Chili',recipeId:'chili',recipeSnapshot:snapshot,servings:1,due,mealSlot:'lunch',done:true,leftoverSourceId:'b'}));
 const older={id:'o',kind:'meals',name:'Soup',servings:2,due:'2026-12-01',done:true,leftoverServings:2};
 const fromOlder={id:'f',kind:'meals',name:'Soup',servings:1,due:'2026-12-09',mealSlot:'lunch',done:true,leftoverSourceId:'o'};
 const legacy={id:'l',kind:'meals',name:'Tacos',recipeId:'tacos',servings:2,due:'2026-12-10'};
 const pasta={id:'x',kind:'meals',name:'Pasta',servings:2,due:'2026-12-12',mealSlot:'dinner'};
 const planned={id:'y',kind:'meals',name:'Pizza',servings:2,due:'2026-12-19',mealSlot:'dinner'};
 const thisWeek={id:'z',kind:'meals',name:'Salad',servings:1,due:'2026-12-14'};
 let n=0;const meals=[batch,...portions,older,fromOlder,legacy,pasta,planned,thisWeek],plan=repeatWeekPlan('2026-12-13',meals,{newId:()=>'new'+n++});
 assert.equal(plan.conflicts,1);
 assert.deepEqual(plan.meals.map(meal=>[meal.name,meal.due,meal.mealSlot,meal.done]),[
  ['Chili','2026-12-13','dinner',false],['Tacos','2026-12-17','dinner',false],['Chili','2026-12-14','lunch',true],['Chili','2026-12-15','lunch',true]
 ]);
 const copied=plan.meals[0];
 assert.equal(copied.servings,6);assert.equal(copied.leftoverServings,undefined);
 assert.notEqual(copied.recipeSnapshot,snapshot);assert.deepEqual(copied.recipeSnapshot,snapshot);
 assert.deepEqual(prepPortions(copied,plan.meals).map(meal=>meal.due),['2026-12-14','2026-12-15']);
 assert.equal(plan.meals[1].recipeSnapshot,undefined);
 assert.deepEqual(repeatWeekPlan('2027-01-03',[batch]).meals,[]);
 // Midweek, days already past are left out, and so are portions of a batch on a past day.
 const midweek=repeatWeekPlan('2026-12-13',meals,{from:'2026-12-16'});
 assert.deepEqual(midweek.meals.map(meal=>meal.name+' '+meal.due),['Tacos 2026-12-17']);
 assert.deepEqual([midweek.past,midweek.conflicts],[1,1]);
});

test('a day total counts one serving of each meal and says when some have no nutrition',async()=>{
 const {dayNutrition}=await import('../meal-week.js');
 const recipes={a:{macros:{protein:30,carbs:40,fat:10,calories:400}},b:{macros:{protein:20.4,carbs:10,fat:5}},c:{}};
 const meals=[{recipeId:'a',servings:4},{recipeId:'b',servings:2},{recipeId:'c',servings:1}];
 assert.deepEqual(dayNutrition(meals,meal=>recipes[meal.recipeId]),{calories:567,protein:50,counted:2,total:3});
 assert.deepEqual(dayNutrition([],()=>null),{calories:0,protein:0,counted:0,total:0});
});

test('the week averages planned nutrition over the days with planned meals',async()=>{
 const {weekNutrition}=await import('../meal-week.js');
 const book={a:{macros:{protein:30,carbs:50,fat:10}},b:{macros:{protein:20,carbs:20,fat:20}}};
 const recipeOf=meal=>book[meal.recipe];
 const week=[[{recipe:'a'},{recipe:'b'}],[],[{recipe:'a'}],[{recipe:'missing'}],[],[],[]];
 // Day one: 410 + 340 kcal, 50 g protein; day three: 410 kcal, 30 g protein.
 assert.deepEqual(weekNutrition(week,recipeOf),{days:2,calories:580,protein:40});
 assert.equal(weekNutrition([[],[{recipe:'missing'}]],recipeOf),null);
});
