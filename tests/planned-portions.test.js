import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plannedPortions} from '../meal-week.js';
import {plannedGrocerySources,plannedShoppingChanges,shoppingReductions} from '../household-model.js';

const slotOf=meal=>meal.slot,person=(eats=true,...logged)=>({eats,logged:new Set(logged)});
const names=(meals,...people)=>plannedPortions({meals,people,slotOf}).map(list=>list.map(meal=>meal.id));
const salmon={id:'salmon',slot:'lunch',servings:2},sandwich={id:'sandwich',slot:'lunch',servings:1},pasta={id:'pasta',slot:'dinner',servings:2};
test('Two lunches are shared out, not both counted for everyone',()=>{
 assert.deepEqual(names([sandwich,salmon,pasta],person(),person(),person(false)),[['salmon','pasta'],['salmon','pasta'],[]]);
 assert.deepEqual(names([sandwich,salmon],person(),person(),person()),[['salmon'],['salmon'],['sandwich']]);
});
test('A meal goes no further than its servings',()=>assert.deepEqual(names([sandwich],person(),person()),[['sandwich'],[]]));
test('Logging a meal settles that slot, and uses a serving',()=>{
 assert.deepEqual(names([salmon,sandwich,pasta],person(true,'sandwich'),person()),[['pasta'],['salmon','pasta']]);
 assert.deepEqual(names([sandwich],person(true,'sandwich'),person()),[[],[]]);
});
test('A past meal never marked cooked asks for nothing and holds nothing back',()=>{
 const recipe={id:'r',name:'Rice bowls',servings:1,portions:[{name:'rice',amount:1,unit:'cup'}],steps:['Cook']};
 const meal=(id,due)=>({id,kind:'meals',name:'Rice bowls',recipeId:'r',servings:2,due,done:false}),today='2026-12-31';
 const old=meal('old','2026-12-14'),now=meal('now',today),later=meal('later','2027-01-02'),pantry=[{id:'p',kind:'pantry',name:'rice',amount:2,unit:'cup'}];
 assert.deepEqual(plannedShoppingChanges([old],[recipe],[],[],today),[]);
 assert.equal(plannedShoppingChanges([old,now,later],[recipe],[],[],today)[0].item.amount,4);
 assert.deepEqual(plannedShoppingChanges([old,now],[recipe],pantry,[],today),[]);
 const listed=[{id:'g',kind:'groceries',name:'rice',unit:'cup',amount:5,planAmount:5,done:false}];
 assert.equal(shoppingReductions([old],[recipe],[],listed,today)[0].amount,5);
 assert.equal(plannedGrocerySources([old],[recipe],today).size,0);
});
