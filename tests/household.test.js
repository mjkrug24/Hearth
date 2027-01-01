import test from 'node:test';
import assert from 'node:assert/strict';
import {recipes} from '../recipes.js';
import {recipeFor,migrateMeals,shoppingPreview,plannedShoppingChanges,clearListChanges,shoppingReductions,cookingPreview,advanceChore,applyChanges,useSoon,fingerprint,reverseFoodChanges} from '../household-model.js';
import {validateChanges} from '../api/_lib/household.js';
const stock=(name,amount,unit='each',extra={})=>({id:crypto.randomUUID(),kind:'pantry',name,amount,unit,...extra});
const recipe={id:'custom',name:'Dinner',servings:2,minutes:10,ingredients:['tomato'],portions:[{name:'tomato',amount:3,unit:'each'}],steps:['Cook.']};
test('Legacy meal references become stable snapshots and survive reordered/deleted recipes',()=>{const meals=migrateMeals([{name:recipes[2].name,recipeId:2,servings:2}],recipes);assert.equal(meals[0].recipeId,recipes[2].id);assert.deepEqual(recipeFor(meals[0],[]),recipes[2]);const original=recipes[2].name;meals[0].recipeSnapshot.name='Copy';assert.equal(recipes[2].name,original);assert.equal(recipeFor({name:'Lost',recipeId:999},recipes),undefined);});
test('Shopping subtracts pantry and all groceries, retaining unit mismatches',()=>{const rows=shoppingPreview([{recipeSnapshot:recipe,servings:4}],[],[stock('tomatoes',2),stock('tomato',500,'can')],[stock('tomato',1,'each',{done:true})]);assert.equal(rows[0].required,6);assert.equal(rows[0].amount,3);assert.match(rows[0].warning,/^Tomato: there is also 500 cans at home, which can't be counted in each\. Check it by hand\.$/);assert.throws(()=>shoppingPreview([{name:'Missing',recipeId:'missing'}],[],[],[]),/replacement/);});
test('Planned shopping pools uncooked meals and subtracts pantry, purchased, and listed groceries once',()=>{
 const meals=[{recipeSnapshot:recipe,servings:2},{recipeSnapshot:recipe,servings:4},{recipeSnapshot:recipe,servings:20,done:true}];
 const pantry=[stock('tomatoes',2)],listed=stock('tomato',1,'each',{kind:'groceries',done:false,aisle:'Farm stand',notes:'Buy ripe',assignedTo:'alex',updated_at:'2026-12-01T12:00:00Z'}),purchased=stock('tomato',2,'each',{kind:'groceries',done:true});
 const groceries=[listed,purchased],changes=plannedShoppingChanges(meals,[],pantry,groceries);
 assert.equal(changes.length,1);
 assert.deepEqual(changes[0].item,{...listed,amount:5,planAmount:4});
 assert.equal(listed.amount,1);
 assert.equal(purchased.amount,2);
 const next=applyChanges({pantry,groceries,meals},changes);
 assert.deepEqual(plannedShoppingChanges(next.meals,[],next.pantry,next.groceries),[]);
 assert.deepEqual(next.groceries.find(item=>item.id===purchased.id),purchased);
});
test('Planned shopping adds a new row without reopening purchased items and keeps units separate',()=>{
 const mixed={...recipe,portions:[{name:'tomato',amount:3,unit:'each'},{name:'tomato',amount:500,unit:'can'}]};
 const purchased=stock('tomato',1,'each',{kind:'groceries',done:true}),pantry=[stock('tomatoes',100,'can')];
 const changes=plannedShoppingChanges([{recipeSnapshot:mixed,servings:2}],[],pantry,[purchased]);
 assert.equal(changes.length,2);
 assert.deepEqual(changes.map(({item})=>[item.unit,item.amount]),[['each',2],['can',400]]);
 for(const {item} of changes){assert.notEqual(item.id,purchased.id);assert.equal(item.kind,'groceries');assert.equal(item.done,false);assert.equal(item.aisle,item.unit==='can'?'Dry goods':'Produce');}
 assert.notEqual(changes[0].item.id,changes[1].item.id);
 const next=applyChanges({groceries:[purchased]},changes);
 assert.deepEqual(plannedShoppingChanges([{recipeSnapshot:mixed,servings:2}],[],pantry,next.groceries),[]);
});
test('Cooked meals and unresolved recipes do not create automatic shopping entries',()=>{
 assert.deepEqual(plannedShoppingChanges([{recipeSnapshot:recipe,servings:2,done:true},{name:'Unavailable recipe',recipeId:'missing',servings:2}],[],[],[]),[]);
 assert.deepEqual(plannedShoppingChanges([{recipeId:recipe.id,servings:2}],[recipe],[stock('tomato',3)],[]),[]);
});
test('Shopping reductions flag only tracked surplus and respect other plans, purchased rows and units',()=>{
 const manual=stock('tomato',1,'each',{kind:'groceries'});
 const mixed=stock('tomato',5,'each',{kind:'groceries',planAmount:4});
 const bought=stock('tomato',1,'each',{kind:'groceries',done:true,planAmount:1});
 const other=stock('tomato',550,'can',{kind:'groceries'});
 const groceries=[manual,mixed,bought,other];
 const meals=[{recipeSnapshot:recipe,servings:4}];
 assert.deepEqual(shoppingReductions(meals,[],[],groceries),[{item:mixed,amount:1}]);
 assert.deepEqual(shoppingReductions([],[],[],groceries),[{item:mixed,amount:4}]);
 assert.deepEqual(shoppingReductions(meals,[],[],[manual,bought,other]),[]);
});
test('Cooking takes earliest-expiring stock first, reports shortages and never goes negative',()=>{const late=stock('tomato',3,'each',{expires:'2026-10-01'}),early=stock('tomato',1,'each',{expires:'2026-09-16'});const result=cookingPreview({recipeSnapshot:recipe,servings:2},[],[late,early],'2026-09-16');assert.equal(result.rows[0].id,early.id);assert.equal(result.rows[0].amount,1);assert.equal(result.rows[1].amount,2);const shortage=cookingPreview({recipeSnapshot:recipe,servings:4},[],[early,stock('tomato',50,'can')],'2026-09-16');assert.match(shortage.warnings.join(' '),/5 tomatoes not in the pantry\./);assert.match(shortage.warnings.join(' '),/Pantry tomato in other units needs checking by hand\./);});

test('Shopping and cooking use compatible quantities in the original pantry units',()=>{
 const date='2026-09-16',chicken=stock('Chicken',500,'g',{expires:date});
 const meal={servings:2,due:date,recipeSnapshot:{...recipe,portions:[{name:'chicken',amount:1,unit:'lb'}]}};
 assert.deepEqual(plannedShoppingChanges([meal],[],[chicken],[],date),[]);
 const cooking=cookingPreview(meal,[],[chicken],date);
 assert.deepEqual(cooking.rows,[{...chicken,amount:453.59,maximum:500}]);
 assert.deepEqual(cooking.warnings,[]);
 const expired=cookingPreview(meal,[],[chicken],'2026-09-17');
 assert.deepEqual(expired.rows,[]);
 assert.match(expired.warnings.join(' '),/past its date was skipped/);
 assert.equal(plannedShoppingChanges([{...meal,due:'2026-09-17'}],[],[chicken],[],'2026-09-17')[0].item.amount,1);
});

test('Shopping allocates dated lots once and reviews surplus across compatible units',()=>{
 const date='2026-09-16',later='2026-09-17';
 const meal=(due,amount,unit)=>({servings:2,due,recipeSnapshot:{...recipe,portions:[{name:'milk',amount,unit}]}});
 const early=meal(date,0.5,'l'),late=meal(later,250,'ml');
 const pantry=[stock('milk',500,'ml',{expires:date}),stock('milk',0.15,'l')];
 const bought=stock('milk',40,'ml',{kind:'groceries',done:true});
 const [change]=plannedShoppingChanges([late,early],[],pantry,[bought],date);
 assert.equal(change.item.amount,0.06);
 assert.equal(change.item.unit,'l');
 assert.deepEqual(plannedShoppingChanges([late,early],[],pantry,[bought,change.item],date),[]);
 assert.deepEqual(shoppingReductions([late,early],[],pantry,[bought,change.item],date),[]);
 assert.deepEqual(shoppingReductions([early],[],pantry,[bought,change.item],date),[{item:change.item,amount:0.06}]);
});
test('Chore postponement keeps monthly anchor, skip rotates, and repeated advancement has one next ID',async()=>{const task={id:crypto.randomUUID(),kind:'tasks',name:'Clean',due:'2026-02-10',scheduledDue:'2026-01-31',repeat:'monthly',rotation:['a','b'],assignedTo:'a'};const changes=await advanceChore(task,true),again=await advanceChore(task,true);assert.equal(changes[1].item.due,'2026-02-28');assert.equal(changes[1].item.assignedTo,'b');assert.equal(changes[1].item.id,again[1].item.id);assert.equal(changes[0].item.skipped,true);const march=await advanceChore(changes[1].item);assert.equal(march[1].item.due,'2026-03-31');assert.equal(march[1].item.assignedTo,'a');});
test('Compound local changes are immutable and use-soon includes overdue positive stock',()=>{const first=stock('Rice',2),home={pantry:[first],groceries:[]};const next=applyChanges(home,[{item:{...first,amount:1}},{item:stock('Milk',1),remove:true}]);assert.equal(home.pantry[0].amount,2);assert.equal(next.pantry[0].amount,1);assert.equal(useSoon([stock('A',1,'each',{expires:'2026-09-14'}),stock('B',0,'each',{expires:'2026-09-16'}),stock('C',1,'each',{expires:'2026-09-30'})],'2026-09-15').length,1);});
test('Server rejects invalid inventory, recurrence, rotation, and duplicate operations',()=>{const item=stock('Rice',2);assert.throws(()=>validateChanges([{item:{...item,amount:-1}}],[]),/amount/);assert.throws(()=>validateChanges([{item:{...item,expires:'2026-02-31'}}],[]),/expires/);assert.throws(()=>validateChanges([{item},{item}],[]),/Duplicate/);assert.throws(()=>validateChanges([{item:{...item,rotation:['stranger']}}],['owner']),/rotation/);assert.throws(()=>validateChanges([{item:{...item,kind:'tasks',repeat:'daily'}}],[]),/due date/);});

test('Food previews detect unit and serving changes and tolerate unrelated task changes',()=>{
 const pantry=[stock('Tomato',2)],meals=[{id:'meal',kind:'meals',servings:2,recipeSnapshot:recipe}];
 const home={pantry,meals};
 assert.equal(fingerprint(home),fingerprint({...home,tasks:[{id:'task',done:true}]}));
 assert.notEqual(fingerprint(home),fingerprint({...home,meals:[{...meals[0],servings:4}]}));
 assert.notEqual(fingerprint(home),fingerprint({...home,pantry:[{...pantry[0],unit:'g'}]}));
});

test('Undo restores touched inventory and refuses a newer server revision',()=>{
 const original=stock('Tomato',3,'each',{updated_at:'before'});
 const saved={...original,amount:1,updated_at:'saved'};
 const before=[{item:original}],after=[saved];
 assert.deepEqual(reverseFoodChanges(before,after,{pantry:[saved]}),[{item:original}]);
 assert.throws(()=>reverseFoodChanges(before,after,{pantry:[{...saved,updated_at:'later'}]}),/changed/);
 assert.throws(()=>reverseFoodChanges(before,after,{pantry:[{...saved,pending:true}]}),/changed/);
});

test('Shopping review names food kept in units that cannot be counted against the recipe',()=>{
 const recipe={id:'salad',name:'Salad',servings:2,portions:[{name:'olive oil',amount:1,unit:'tbsp'},{name:'eggs',amount:2,unit:'each'}]};
 const meal={id:'m',name:'Salad',recipeId:'salad',servings:2,due:'2026-09-16'};
 const pantry=[{name:'Olive oil',amount:1,unit:'bottle',kind:'pantry'},{name:'Olive oil',amount:0,unit:'jar',kind:'pantry'}];
 const groceries=[{name:'Olive oil',amount:2,unit:'bottle',kind:'groceries'}];
 const [oil,eggs]=shoppingPreview([meal],[recipe],pantry,groceries,'2026-09-15');
 assert.equal(oil.warning,"Olive oil: there is also 1 bottle at home and 2 bottles on the list, which can't be counted in tbsp. Check it by hand.");
 assert.equal(oil.amount,1);
 assert.equal(eggs.warning,'');
});

test('Foods sold by weight count toward recipes that measure them in cups, and the reverse',()=>{
 const salad={id:'salad',name:'Salad',servings:2,minutes:5,ingredients:['spinach','cheese','vanilla extract'],steps:['Toss.'],
  portions:[{name:'spinach',amount:2,unit:'cup'},{name:'cheese',amount:113,unit:'g'},{name:'vanilla extract',amount:1,unit:'tsp'}]};
 const pantry=[stock('Spinach',10,'oz'),stock('cheese',0.5,'cup'),stock('vanilla extract',30,'g')];
 // 2 cups of spinach is 60 g of the 283 g (10 oz) at home; half a cup of shredded cheese is 56.5 g.
 const rows=shoppingPreview([{recipeSnapshot:salad,servings:2}],[],pantry,[]);
 assert.deepEqual(rows.map(row=>[row.name,row.required,row.owned,row.amount]),[['spinach',2,2,0],['cheese',113,56.5,56.5],['vanilla extract',1,0,1]]);
 assert.equal(rows[0].warning,'');assert.equal(rows[1].warning,'');
 // Foods without a known cup weight still keep weight and volume apart.
 assert.match(rows[2].warning,/can't be counted in tsp/);
 const cooked=cookingPreview({recipeSnapshot:salad,servings:2},[],pantry,'2026-09-16');
 assert.deepEqual(cooked.rows.filter(row=>row.name!=='vanilla extract').map(row=>[row.name,row.amount,row.unit]),[['Spinach',2.12,'oz'],['cheese',0.5,'cup']]);
 assert.doesNotMatch(cooked.warnings.join(' '),/spinach|other units needs checking by hand\..*cheese/i);
});

test('Cup weights take the longest matching food name',async()=>{
 const {cupWeight}=await import('../nutrition.js');
 assert.equal(cupWeight('Cream cheese'),232);
 assert.equal(cupWeight('Shredded cheddar cheese'),113);
 assert.equal(cupWeight('Baby spinach'),30);
 assert.equal(cupWeight('chocolate chips'),170);
 assert.equal(cupWeight('Tomatoes'),180);
 assert.equal(cupWeight('Hummus'),246);
 assert.equal(cupWeight('Dragon fruit'),null);
});

test('A longer pantry name covers the recipe ingredient it ends with, but not a different food',async()=>{
 const {coversFood}=await import('../household-model.js');
 for(const [stock,ingredient] of [['Penne pasta','pasta'],['Monterey jack cheese','cheese'],['Brown mushrooms','mushroom'],['Large white eggs','eggs'],['Ground black pepper','pepper'],['Light brown sugar','brown sugar'],['Chicken broth','broth'],['Pasta','pasta']])
  assert.equal(coversFood(stock,ingredient),true,`${stock} covers ${ingredient}`);
 for(const [stock,ingredient] of [['Chocolate milk','milk'],['Peanut butter','butter'],['Cream cheese','cheese'],['Sweet potato','potato'],['Green bell pepper','pepper'],['Brown sugar','sugar'],['Green beans','beans'],['Mac and cheese','cheese'],['Soy sauce','sauce'],['Garlic powder','powder'],['Pasta','penne pasta'],['Chicken breast','chicken']])
  assert.equal(coversFood(stock,ingredient),false,`${stock} does not cover ${ingredient}`);
});

test('Shopping, cooking and leftover groceries count covering names once',async()=>{
 const pasta={id:'pasta',name:'Pasta',servings:2,minutes:20,ingredients:['pasta','cheese','milk'],steps:['Boil.'],
  portions:[{name:'pasta',amount:8,unit:'oz'},{name:'cheese',amount:1,unit:'cup'},{name:'milk',amount:1,unit:'cup'}]};
 const pantry=[stock('Penne pasta',16,'oz'),stock('Monterey jack cheese',8,'oz'),stock('Chocolate milk',16,'cup')];
 const rows=shoppingPreview([{recipeSnapshot:pasta,servings:2}],[],pantry,[]);
 assert.deepEqual(rows.map(row=>[row.name,row.owned,row.amount]),[['pasta',8,0],['cheese',1,0],['milk',0,1]]);
 assert.equal(rows[2].warning,'');
 const cooked=cookingPreview({recipeSnapshot:pasta,servings:2},[],pantry,'2026-09-16');
 assert.deepEqual(cooked.rows.map(row=>[row.name,row.amount,row.unit]),[['Penne pasta',8,'oz'],['Monterey jack cheese',3.99,'oz']]);
 assert.match(cooked.warnings.join(' '),/1 cup milk not in the pantry/);
 // A plan that names both foods: the same name is used first, and a grocery that covers one
 // ingredient is not counted again for the other.
 const both={...pasta,id:'both',ingredients:['pasta','penne pasta'],portions:[{name:'pasta',amount:8,unit:'oz'},{name:'penne pasta',amount:8,unit:'oz'}]};
 const listed=shoppingPreview([{recipeSnapshot:both,servings:2}],[],[],[stock('Penne pasta',8,'oz',{kind:'groceries'})]);
 assert.deepEqual(listed.map(row=>[row.name,row.listed,row.amount]),[['pasta',0,8],['penne pasta',8,0]]);
 const shared=shoppingPreview([{recipeSnapshot:both,servings:2}],[],[stock('Penne pasta',12,'oz')],[]);
 assert.deepEqual(shared.map(row=>[row.name,row.owned,row.amount]),[['pasta',4,4],['penne pasta',8,0]]);
});

test('a cleared shopping list stays clear of meals planned by then, but not of later ones',()=>{
 const recipe={id:'r',name:'Rice',servings:2,portions:[{name:'rice',amount:2,unit:'cup'}],ingredients:['rice'],steps:['Cook'],minutes:10};
 const meal={id:'m',kind:'meals',name:'Rice',recipeId:'r',recipeSnapshot:recipe,servings:2,due:'2026-12-30'};
 const home={meals:[meal,{...meal,id:'done',done:true}],pantry:[],recipes:[],tasks:[],groceries:[{id:'g',kind:'groceries',name:'milk',amount:1,unit:'each'}]};
 const changes=clearListChanges('groceries',home,[]);
 assert.deepEqual(changes.map(({item,remove})=>[item.id,!!remove]),[['m',false],['g',true]]);
 const next=applyChanges(home,changes);
 assert.deepEqual(plannedShoppingChanges(next.meals,[],[],next.groceries,'2026-12-30'),[]);
 assert.equal(plannedShoppingChanges([...next.meals,{...meal,id:'later'}],[],[],next.groceries,'2026-12-30')[0].item.amount,2);
 assert.deepEqual(clearListChanges('pantry',{...home,pantry:[{id:'p',kind:'pantry'}]},[]).map(({item})=>item.id),['p']);
 assert.deepEqual(clearListChanges('groceries',{...home,groceries:[]},[]),[]);
});
