import test from 'node:test';
import assert from 'node:assert/strict';
import {draftMeals} from '../meal-draft.js';

const startDate='2026-12-30';
const portion=(name,amount=1,unit='cup')=>({name,amount,unit});
const recipe=(id,portions,options={})=>({id,name:id,portions,minutes:20,servings:1,...options});

test('draft covers three days, preserves occupied dates, and obeys cook time and explicit swaps',()=>{
 const soup=recipe('Soup',[portion('carrots')]);
 const rice=recipe('Rice',[portion('rice')]);
 const roast=recipe('Roast',[portion('potatoes')],{minutes:90});
 const options={startDate,recipes:[soup,rice,roast],maxMinutes:30,servings:2.5,
  meals:[{due:'2026-12-31',recipeId:soup.id,servings:1,done:true}]};
 const draft=draftMeals(options);
 assert.deepEqual(draft.map(row=>[row.date,row.status,row.recipe?.id]),[
  ['2026-12-30','suggested','Rice'],['2026-12-31','planned',undefined],['2027-01-01','suggested','Rice']
 ]);
 assert.ok(draft.every(row=>!row.options.includes(roast)&&row.servings===2.5));
 const swapped=draftMeals({...options,selections:{[startDate]:'Soup','2027-01-01':null}});
 assert.equal(swapped[0].recipe,soup);
 assert.equal(swapped[2].status,'skipped');
 assert.ok(swapped[2].options.includes(rice));
 assert.ok(draftMeals({...options,meals:[],maxMinutes:10}).every(row=>row.status==='unavailable'));
});

test('draft prioritizes usable stock expiring soon and consumes each lot only once without mutating inputs',()=>{
 const spinach=recipe('Spinach plate',[portion('spinach')]);
 const salad=recipe('Spinach wrap',[portion('spinach')]);
 const oats=recipe('Oats bowl',[portion('oats')]);
 const pantry=[{...portion('spinach'),expires:startDate},{...portion('oats')}];
 const options={startDate,recipes:[oats,spinach,salad],pantry,servings:1};
 const draft=draftMeals(options);
 assert.equal(draft[0].recipe,spinach);
 assert.ok(draft[0].reasons.includes('Uses soon: spinach'));
 assert.equal(draft[1].recipe,oats);
 assert.equal(draft[2].recipe,salad);
 assert.ok(!draft[2].reasons.includes('All ingredients in the pantry'));
 assert.deepEqual(pantry,[{...portion('spinach'),expires:startDate},{...portion('oats')}]);
});

test('known meals reserve stock before suggestions and use only matching unexpired quantities',()=>{
 const known=recipe('Scheduled pesto',[portion('spinach')]);
 const newRecipe=recipe('Spinach wrap',[portion('spinach')]);
 const oats=recipe('Oats bowl',[portion('oats')]);
 const draft=draftMeals({startDate,recipes:[known,newRecipe,oats],servings:1,
  pantry:[{...portion('spinach'),expires:'2026-12-31'},{...portion('spinach',8,'g')},
   {...portion('spinach',8),expires:'2026-12-29'},{...portion('oats')}],
  meals:[{due:'2026-12-31',recipeId:known.id,servings:1}]});
 assert.equal(draft[0].recipe,oats);
 assert.equal(draft[1].status,'planned');
 assert.equal(draft[2].recipe,newRecipe);
 assert.ok(!draft[2].reasons.includes('All ingredients in the pantry'));
});

test('macro suggestions use the selected date and one personal serving',()=>{
 const carbs=recipe('Rice bowls',[portion('rice')],{macros:{protein:3,carbs:80,fat:1}});
 const protein=recipe('Chicken bowls',[portion('chicken')],{macros:{protein:34,carbs:1,fat:4}});
 const targets={protein:50,carbs:100,fat:40};
 const draft=draftMeals({startDate,recipes:[carbs,protein],servings:4,targets,
  logs:[{date:startDate,macros:{protein:0,carbs:100,fat:0}}]});
 assert.equal(draft[0].recipe,protein);
 assert.ok(draft[0].reasons.includes('34 g protein toward your remaining 50 g'));
 assert.equal(draft[1].recipe,carbs);
});
