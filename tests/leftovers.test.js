import test from 'node:test';
import assert from 'node:assert/strict';
import {applyChanges,plannedShoppingChanges} from '../household-model.js';
import {planLeftovers,remainingLeftovers,removeLeftoverPlan,setLeftoverServings} from '../leftovers.js';

const recipe={id:'soup',name:'Tomato soup',servings:2,portions:[{name:'Tomatoes',amount:2,unit:'can'}],
 steps:['Heat the soup.'],macros:{protein:3,carbs:8,fat:2,calories:62}};
const batch={id:'soup-batch',kind:'meals',recipeId:recipe.id,name:recipe.name,due:'2026-12-10',servings:4,done:true};

test('Leftover counts are explicit even for meals with logged servings',()=>{
 assert.equal(remainingLeftovers({...batch,loggedServings:3}),null);
 assert.equal(remainingLeftovers({...batch,done:false,leftoverServings:2}),null);
 assert.equal(remainingLeftovers(setLeftoverServings(batch,0)),0);
 assert.equal(remainingLeftovers(setLeftoverServings(batch,'2.25')),2.25);
 for(const invalid of ['',null,-1,21,1.1])assert.throws(()=>setLeftoverServings(batch,invalid),/quarter-serving/);
});

test('Planning leftovers reserves shared portions and retains the saved nutrition without shopping',()=>{
 const counted=setLeftoverServings(batch,2.5,[recipe]);
 const revised={...recipe,macros:{protein:10,carbs:20,fat:9,calories:201}};
 const changes=planLeftovers(counted,{date:'2026-12-12',servings:1.5,id:'another-day',recipes:[revised]});
 const home=applyChanges({meals:[counted]},changes);
 const [source,planned]=home.meals;
 assert.equal(remainingLeftovers(source),1);
 assert.equal(remainingLeftovers(counted),2.5);
 assert.equal(planned.done,true);
 assert.equal(planned.leftoverSourceId,batch.id);
 assert.equal(planned.servings,1.5);
 assert.deepEqual(planned.recipeSnapshot.macros,recipe.macros);
 assert.notEqual(planned.recipeSnapshot,source.recipeSnapshot);
 assert.deepEqual(plannedShoppingChanges(home.meals,[revised],[],[]),[]);
 assert.equal(remainingLeftovers(planned),null);
 assert.throws(()=>setLeftoverServings(planned,1),/cooked batch/);
});

test('Leftover planning rejects unknown stock, impossible allocations and missing old recipes',()=>{
 const values={date:'2026-12-12',servings:1,id:'another-day'};
 const counted=setLeftoverServings(batch,2,[recipe]);
 assert.throws(()=>planLeftovers(batch,values),/Count the leftovers/);
 assert.throws(()=>planLeftovers(counted,{...values,servings:3}),/available leftovers/);
 assert.throws(()=>planLeftovers(counted,{...values,servings:0.75}),/at least one serving/);
 assert.throws(()=>planLeftovers(counted,{...values,date:batch.due}),/different meal date/);
 assert.throws(()=>planLeftovers(setLeftoverServings(batch,1),values),/saved recipe/);
});

test('A cooked batch can be saved for a different meal slot on the same date',()=>{
 const counted=setLeftoverServings({...batch,mealSlot:'breakfast'},2,[recipe]);
 const values={date:batch.due,servings:1,id:'lunch-plan'};
 const [{item:source},{item:plan}]=planLeftovers(counted,{...values,mealSlot:'lunch'});
 assert.equal(source.leftoverServings,1);
 assert.equal(plan.mealSlot,'lunch');
 assert.equal(plan.due,batch.due);
 assert.throws(()=>planLeftovers(counted,{...values,mealSlot:'breakfast'}),/different meal date or slot/);
 assert.throws(()=>planLeftovers(counted,{...values,mealSlot:'snacks'}),/Choose a meal slot/);
});

test('Removed leftover plans return portions only on request to the original batch',()=>{
 const counted=setLeftoverServings(batch,2,[recipe]);
 const [{item:source},{item:plan}]=planLeftovers(counted,{date:'2026-12-12',servings:1,id:'another-day'});
 assert.deepEqual(removeLeftoverPlan(plan),[{item:plan,remove:true}]);
 const restored=applyChanges({meals:[source,plan]},removeLeftoverPlan(plan,source,{returnPortions:true}));
 assert.deepEqual(restored.meals,[counted]);
 assert.throws(()=>removeLeftoverPlan(plan,{...source,id:'other-batch'},{returnPortions:true}),/original cooked batch/);
 assert.throws(()=>removeLeftoverPlan(plan,{...source,leftoverServings:20},{returnPortions:true}),/quarter-serving/);
 assert.throws(()=>removeLeftoverPlan(source),/planned leftover meal/);
});
