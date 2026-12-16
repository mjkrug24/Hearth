import test from 'node:test';
import assert from 'node:assert/strict';
import {monthDates,dateKey,occursOn,layoutEvents,normalizeEvent,friendlyDay} from '../calendar-model.js';
import {recipes,matches,normalizeCustomRecipe} from '../recipes.js';
test('Six-row months include the last day',()=>{const days=monthDates(new Date(2026,7,1));assert.equal(days.length,42);assert(days.some(d=>dateKey(d)==='2026-08-31'));});
test('Nine hour event covers 480 through 1020; overlaps get lanes',()=>{const day='2026-09-15',e={id:'work',date:day,endDate:day,time:'08:00',end:'17:00'};const result=layoutEvents([e,{...e,id:'lunch',time:'12:00',end:'13:00'}],day);assert.equal(result[0].start,480);assert.equal(result[0].end,1020);assert.equal(result[0].lanes,2);assert.notEqual(result[0].lane,result[1].lane);});
test('Overnight and exclusive all-day ends',()=>{const e={date:'2026-09-15',endDate:'2026-09-16',time:'23:00',end:'01:00'};assert.equal(layoutEvents([e],'2026-09-15')[0].end,1440);assert.equal(layoutEvents([e],'2026-09-16')[0].end,60);assert(!occursOn({...e,allDay:true},'2026-09-16'));});
test('Google timestamp normalization uses local date, not its text offset',()=>{const timestamp='2026-09-16T00:30:00+09:00',e=normalizeEvent({startDateTime:timestamp,endDateTime:'2026-09-16T01:30:00+09:00'}),d=new Date(timestamp);assert.equal(e.date,dateKey(d));assert.equal(Number(e.time.slice(0,2)),d.getHours());});
test('Recipes match ingredient words and have actionable methods',()=>{const result=matches([{name:'2 eggs'},{name:'spinach'},{name:'cheese'},{name:'bell pepper'}]);assert.equal(result[0].name,'Vegetable omelet');assert.equal(result[0].missing.length,0);assert(result[0].steps.length>1);});
test('Every recipe keeps portions that line up with its ingredient list',()=>{
 for(const recipe of recipes){
  assert(Number.isInteger(recipe.servings)&&recipe.servings>=1);
  assert.equal(recipe.portions.length,recipe.ingredients.length,recipe.name+' portion count');
  assert.deepEqual(recipe.portions.map(p=>p.name),recipe.ingredients,recipe.name+' portion names');
  assert(recipe.portions.every(p=>Number.isFinite(p.amount)&&p.amount>0&&typeof p.unit==='string'&&p.unit.length));
 }
});
test('normalizeCustomRecipe normalizes valid data and enforces invariants',()=>{
 const r=normalizeCustomRecipe({
  name:'  Avocado Toast  ',
  minutes:10,
  servings:1,
  portions:[{name:'Bread',amount:2,unit:'each'},{name:'Avocado',amount:1,unit:'each'}],
  steps:'Toast the bread.\nSlice avocado and spread on top.'
 });
 assert.equal(r.name,'Avocado Toast');
 assert.equal(r.servings,1);
 assert.equal(r.minutes,10);
 assert.deepEqual(r.ingredients,['bread','avocado']);
 assert.equal(r.portions.length,2);
 assert.equal(r.portions[0].amount,2);
 assert.equal(r.portions[0].unit,'each');
 assert.equal(r.steps.length,2);
 assert.equal(r.custom,true);
 assert.throws(()=>normalizeCustomRecipe({name:''}),/Recipe name must be between 1 and 100/);
 assert.throws(()=>normalizeCustomRecipe({name:'No ing',portions:[]}),/at least one ingredient/);
 assert.throws(()=>normalizeCustomRecipe({name:'No steps',portions:[{name:'apple',amount:1,unit:'each'}],steps:''}),/at least one instruction/);
});
test('matches works with custom recipe lists',()=>{
 const customRecipe=normalizeCustomRecipe({
  name:'Garlic bread',
  minutes:15,
  servings:2,
  portions:[{name:'bread',amount:1,unit:'each'},{name:'garlic',amount:2,unit:'clove'}],
  steps:['Toast with garlic.']
 });
 const result=matches([{name:'garlic'},{name:'bread'}],[...recipes,customRecipe]);
 assert.equal(result[0].name,'Garlic bread');
 assert.equal(result[0].missing.length,0);
});


test('friendly day names read naturally and keep the year only when it differs',()=>{
 assert.equal(friendlyDay('2026-09-15','2026-09-15'),'Today');
 assert.equal(friendlyDay('2026-09-16','2026-09-15'),'Tomorrow');
 assert.equal(friendlyDay('2026-09-14','2026-09-15'),'Yesterday');
 assert.equal(friendlyDay('2026-09-18','2026-09-15'),new Date(2026,8,18).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}));
 assert.match(friendlyDay('2027-01-04','2026-12-30'),/2027/);
 assert.equal(friendlyDay('2026-11-02','2026-11-01'),'Tomorrow');
 assert.equal(friendlyDay('','2026-09-15'),'');
});

test('shopping list text groups items to buy by aisle with amounts and notes',async()=>{
 const {shoppingListText}=await import('../household-model.js');
 const text=shoppingListText([
  {name:'Milk',amount:2,unit:'cup'},{name:'Bananas',amount:6},{name:'Coffee',quantity:'whole bean',aisle:'Pantry & other'},
  {name:'Eggs',done:true},{name:'Spinach',amount:0,unit:'cup'}
 ]);
 assert.equal(text,'Dairy & eggs\n- Milk (2 cup)\n\nPantry & other\n- Coffee (whole bean)\n\nProduce\n- Bananas (6 each)\n- Spinach');
 assert.equal(shoppingListText([{name:'Eggs',done:true}]),'');
});
