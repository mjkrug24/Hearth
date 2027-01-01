import test from 'node:test';
import assert from 'node:assert/strict';
import {applyChanges,plannedShoppingChanges} from '../household-model.js';
import {clearDayPlan,planLeftovers,planPrepPortions,prepBatchIssue,prepServingsAvailable,remainingLeftovers,removeLeftoverPlan,reservedServings,setLeftoverServings} from '../leftovers.js';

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

test('Meal prep reserves portions from an uncooked batch without adding shopping',()=>{
 const sunday={id:'chili',kind:'meals',recipeId:recipe.id,recipeSnapshot:recipe,name:'Chili',due:'2026-12-13',mealSlot:'dinner',servings:6,done:false};
 const days=['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18'];
 const changes=planPrepPortions(sunday,{days,servings:1,mealSlot:'lunch',ids:days.map(day=>'lunch-'+day),meals:[sunday]});
 assert.equal(changes.length,5);
 const home=applyChanges({meals:[sunday],pantry:[],groceries:[]},changes);
 const portions=home.meals.filter(meal=>meal.leftoverSourceId==='chili');
 assert.deepEqual(portions.map(meal=>[meal.due,meal.mealSlot,meal.servings,meal.done]),days.map(day=>[day,'lunch',1,true]));
 assert.equal(reservedServings(sunday,home.meals),5);
 assert.equal(prepServingsAvailable(sunday,home.meals),1);
 // Shopping still buys the six-serving batch once: two servings per recipe batch, so three times the tomatoes.
 const shopping=plannedShoppingChanges(home.meals,[recipe],[],[],'2026-12-13');
 // Cooked a day late, it is still needed for the lunches; once they have passed too, it isn't.
 assert.equal(plannedShoppingChanges(home.meals,[recipe],[],[],'2026-12-14')[0].item.amount,6);
 assert.deepEqual(plannedShoppingChanges(home.meals,[recipe],[],[],'2026-12-19'),[]);
 assert.equal(shopping.length,1);
 assert.equal(shopping[0].item.amount,6);
 assert.throws(()=>planPrepPortions(sunday,{days:['2026-12-19','2026-12-20'],servings:1,mealSlot:'lunch',ids:['a','b'],meals:home.meals}),/need 2 servings, but only 1 is available/);
 assert.throws(()=>planPrepPortions(sunday,{days:['2026-12-14'],servings:1,mealSlot:'lunch',ids:['c'],meals:home.meals}),/already planned for lunch on 2026-12-14/);
 assert.throws(()=>planPrepPortions(sunday,{days:['2026-12-12'],servings:1,mealSlot:'lunch',ids:['d'],meals:home.meals}),/on or after the day the batch is cooked/);
 assert.throws(()=>planPrepPortions(sunday,{days:['2026-12-13'],servings:1,mealSlot:'dinner',ids:['e'],meals:home.meals}),/already fills that meal/);
 // Removing a portion before cooking returns its serving to the batch.
 const removed=applyChanges(home,removeLeftoverPlan(portions[0],sunday));
 assert.equal(prepServingsAvailable(sunday,removed.meals),2);
});

test('Meal prep after cooking uses the counted leftovers',()=>{
 const cooked=setLeftoverServings({...batch,recipeSnapshot:recipe},3,[recipe]);
 const changes=planPrepPortions(cooked,{days:['2026-12-11','2026-12-12'],servings:1.5,mealSlot:'lunch',ids:['x','y'],meals:[cooked]});
 const home=applyChanges({meals:[cooked]},changes);
 assert.equal(remainingLeftovers(home.meals.find(meal=>meal.id===batch.id)),0);
 assert.equal(home.meals.filter(meal=>meal.leftoverSourceId===batch.id).length,2);
});

test('Batch edits keep prepped portions valid',()=>{
 const sunday={id:'chili',kind:'meals',recipeId:recipe.id,recipeSnapshot:recipe,name:'Chili',due:'2026-12-13',servings:6,done:false};
 const meals=[sunday,...planPrepPortions(sunday,{days:['2026-12-14','2026-12-15'],servings:2,mealSlot:'lunch',ids:['p1','p2'],meals:[sunday]}).map(change=>change.item)];
 assert.equal(prepBatchIssue(sunday,{...sunday,servings:8},meals),'');
 assert.match(prepBatchIssue(sunday,{...sunday,servings:3},meals),/4 servings are reserved/);
 assert.match(prepBatchIssue(sunday,{...sunday,recipeId:'other'},meals),/before changing this recipe/);
 assert.match(prepBatchIssue(sunday,{...sunday,due:'2026-12-15'},meals),/on or before that day/);
 assert.match(prepBatchIssue(sunday,null,meals),/Remove the 2 prepped portions first/);
 assert.equal(prepBatchIssue({...sunday,id:'other'},null,meals),'');
});

test('Planning meal prep from the batch adds, keeps and removes portions in one change',async()=>{
 const {mealPrepPlan,mealPrepSettings}=await import('../leftovers.js');
 let next=0;const id=()=>'new-'+(++next);
 const sunday={id:'chili',kind:'meals',recipeId:recipe.id,recipeSnapshot:recipe,name:'Chili',due:'2026-12-13',mealSlot:'dinner',servings:1,done:false};
 const first=mealPrepPlan(sunday,{days:['2026-12-14','2026-12-15','2026-12-16'],servings:1,mealSlot:'lunch',cookDayServings:1},[sunday],id);
 assert.equal(first.batch.servings,4);
 let home=applyChanges({meals:[sunday]},[{item:first.batch},...first.changes]);
 const batch=home.meals.find(meal=>meal.id==='chili');
 assert.deepEqual(mealPrepSettings(batch,home.meals),{days:['2026-12-14','2026-12-15','2026-12-16'],mealSlot:'lunch',servings:1,cookDayServings:1});
 // Drop Monday, add Thursday, eat two on the cooking day: one removal, one addition, nothing else rewritten.
 const second=mealPrepPlan(batch,{days:['2026-12-15','2026-12-16','2026-12-17'],servings:1,mealSlot:'lunch',cookDayServings:2},home.meals,id);
 assert.equal(second.batch.servings,5);
 assert.deepEqual(second.changes.map(change=>[change.item.due,!!change.remove]),[['2026-12-14',true],['2026-12-17',false]]);
 home=applyChanges(home,[{item:second.batch},...second.changes]);
 assert.deepEqual(home.meals.filter(meal=>meal.leftoverSourceId).map(meal=>meal.due).sort(),['2026-12-15','2026-12-16','2026-12-17']);
 // Turning meal prep off removes every portion and keeps the cooking-day servings.
 const off=mealPrepPlan(home.meals.find(meal=>meal.id==='chili'),{days:[],cookDayServings:2},home.meals,id);
 assert.equal(off.batch.servings,2);
 assert.equal(off.changes.filter(change=>change.remove).length,3);
 assert.throws(()=>mealPrepPlan(sunday,{days:['2026-12-13'],mealSlot:'dinner',cookDayServings:1},[sunday],id),/already has this meal/);
 assert.throws(()=>mealPrepPlan(sunday,{days:['2026-12-12'],mealSlot:'lunch',cookDayServings:1},[sunday],id),/on or after the cooking day/);
 assert.throws(()=>mealPrepPlan({...sunday,done:true},{days:['2026-12-14'],cookDayServings:1},[sunday],id),/already cooked/);
});

test('clearing a day removes its meals, the portions they feed, and returns borrowed leftovers',()=>{
 const batch={id:'chili',kind:'meals',name:'Chili',due:'2026-12-13',servings:6};
 const portions=['2026-12-14','2026-12-15'].map((due,i)=>({id:'p'+i,kind:'meals',name:'Chili',due,servings:1,done:true,leftoverSourceId:'chili'}));
 const cooked={id:'soup',kind:'meals',name:'Soup',due:'2026-12-10',servings:4,done:true,leftoverServings:1};
 const borrowed={id:'soup-lunch',kind:'meals',name:'Soup',due:'2026-12-13',servings:2,done:true,leftoverSourceId:'soup',mealSlot:'lunch'};
 const other={id:'tacos',kind:'meals',name:'Tacos',due:'2026-12-14',servings:2};
 const meals=[batch,...portions,cooked,borrowed,other];
 const plan=clearDayPlan('2026-12-13',meals);
 assert.deepEqual(plan.day.map(meal=>meal.id),['chili','soup-lunch']);
 assert.deepEqual(plan.linked.map(meal=>meal.id),['p0','p1']);
 assert.deepEqual(plan.changes.filter(change=>change.remove).map(change=>change.item.id).sort(),['chili','p0','p1','soup-lunch']);
 assert.equal(plan.changes.find(change=>!change.remove).item.leftoverServings,3);
 const after=applyChanges({meals},plan.changes).meals;
 assert.deepEqual(after.map(meal=>meal.id).sort(),['soup','tacos']);
 assert.deepEqual(clearDayPlan('2026-12-20',meals).changes,[]);
});

test('meal prep portions more than 4 days after cooking should be frozen',async()=>{
 const {freezeDays}=await import('../leftovers.js');
 const sunday='2026-09-13',days=['2026-09-18','2026-09-14','2026-09-17','2026-09-15','2026-09-16','2026-09-19'];
 assert.deepEqual(freezeDays(sunday,days),['2026-09-18','2026-09-19']);
 assert.deepEqual(freezeDays(sunday,['2026-09-14','2026-09-17']),[]);
 // Across the end of daylight saving time the fourth day still fits.
 assert.deepEqual(freezeDays('2026-10-29',['2026-11-02','2026-11-03']),['2026-11-03']);
 assert.deepEqual(freezeDays('',days),[]);
});

test('a cooked batch is split into the cooking-day servings and one container per portion',async()=>{
 const {portionPlan}=await import('../leftovers.js');
 const batch={id:'batch',due:'2026-09-13',mealSlot:'dinner',servings:6};
 const portion=(id,due,slot='lunch',extra={})=>({id,due,mealSlot:slot,servings:1,leftoverSourceId:'batch',...extra});
 const meals=[batch,portion('f','2026-09-18'),portion('m','2026-09-14'),portion('t','2026-09-15'),portion('w','2026-09-16'),portion('h','2026-09-17'),portion('x','2026-09-14','dinner',{done:true}),{id:'other',due:'2026-09-14'}];
 const plan=portionPlan(batch,meals);
 assert.equal(plan.keep,1);
 assert.deepEqual(plan.portions.map(row=>[row.due,row.slot,row.servings,row.freeze]),[['2026-09-14','lunch',1,false],['2026-09-15','lunch',1,false],['2026-09-16','lunch',1,false],['2026-09-17','lunch',1,false],['2026-09-18','lunch',1,true]]);
 assert.equal(portionPlan(batch,[batch]),null);
});

test('a frozen portion due tomorrow gets a thaw reminder today',async()=>{
 const {thawReminders}=await import('../leftovers.js');
 const batch={id:'batch',due:'2026-09-13',mealSlot:'dinner',done:true};
 const portion=(id,due,extra={})=>({id,due,mealSlot:'lunch',leftoverSourceId:'batch',...extra});
 const meals=[batch,portion('thu','2026-09-17'),portion('fri','2026-09-18'),portion('sat','2026-09-19',{done:true}),{id:'plain',due:'2026-09-18'}];
 assert.deepEqual(thawReminders(meals,'2026-09-17').map(meal=>meal.id),['fri']);
 assert.deepEqual(thawReminders(meals,'2026-09-16'),[]);
 assert.deepEqual(thawReminders(meals,'2026-09-18'),[]);
 assert.deepEqual(thawReminders(meals,'bad'),[]);
});
