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
 assert.equal(text,'Dairy & eggs\n- Milk (2 cup)\n\nDry goods\n- Coffee (whole bean)\n\nProduce\n- Bananas (6 each)\n- Spinach');
 assert.equal(shoppingListText([{name:'Eggs',done:true}]),'');
});

test('ingredientLine reads recipe amounts in plain English',async()=>{
 const {ingredientLine}=await import('../household-model.js');
 assert.equal(ingredientLine(2,'each','potato'),'2 potatoes');
 assert.equal(ingredientLine(1,'each','egg'),'1 egg');
 assert.equal(ingredientLine(3,'each','egg'),'3 eggs');
 assert.equal(ingredientLine(2,'each','bell pepper'),'2 bell peppers');
 assert.equal(ingredientLine(2,'each','berry'),'2 berries');
 assert.equal(ingredientLine(2,'each','onion, diced'),'2 onions, diced');
 assert.equal(ingredientLine(2,'each','oats'),'2 oats');
 assert.equal(ingredientLine(2,'cup','broccoli'),'2 cups broccoli');
 assert.equal(ingredientLine(0.5,'cup','rice'),'0.5 cup rice');
 assert.equal(ingredientLine(1.5,'cup','rice'),'1.5 cups rice');
 assert.equal(ingredientLine(2,'fillet','salmon'),'2 salmon fillets');
 assert.equal(ingredientLine(1,'fillet','salmon'),'1 salmon fillet');
 assert.equal(ingredientLine(3,'clove','garlic'),'3 garlic cloves');
 assert.equal(ingredientLine(2,'clove','garlic clove'),'2 garlic cloves');
 assert.equal(ingredientLine(2,'pinch','salt'),'2 pinches salt');
 assert.equal(ingredientLine(2,'loaf','bread'),'2 loaves bread');
 assert.equal(ingredientLine(2,'tbsp','olive oil'),'2 tbsp olive oil');
 assert.equal(ingredientLine(400,'g','pasta'),'400 g pasta');
 assert.equal(ingredientLine(1/3,'cup','milk'),'0.33 cup milk');
});

test('cooking steps offer timers for the durations they mention, shorter end of a range first',async()=>{
 const {stepTimes,durationText,clockText}=await import('../step-times.js');
 const times=step=>stepTimes(step).map(({text,seconds})=>[text,seconds/60]);
 for(const [step,...expected] of [
  ['Dice 2 potatoes, toss with oil, and roast 15 minutes.',['15 minutes',15]],['Simmer 10–12 min, then rest 5 minutes.',['10–12 min',10],['5 minutes',5]],
  ['Bake 1 hour 15 minutes.',['1 hour 15 minutes',75]],['Roast 1.5 hrs',['1.5 hrs',90]],['Cook 3-4 minutes per side',['3-4 minutes',3]],
  ['Stir every 5 minutes for 20 minutes, then 30 minutes more',['5 minutes',5],['20 minutes',20],['30 minutes',30]],
  ['Bake for 30 to 35 minutes, until bubbly.',['30 to 35 minutes',30]],['Chill 1 1/2 hours or 2½ hours',['1 1/2 hours',90],['2½ hours',150]],
  ['Rest half an hour, then an hour and a half.',['half an hour',30],['an hour and a half',90]],['Simmer one and a half hours',['one and a half hours',90]],
  ['Let stand ten minutes',['ten minutes',10]],['Give it a 30-minute rest',['30-minute',30]],['Cook 30 minutes to 1 hour',['30 minutes',30],['1 hour',60]],
  ['Microwave 90 seconds',['90 seconds',1.5]],['Boil 2 minutes 30 seconds',['2 minutes 30 seconds',2.5]],['Slow cook 8 hours',['8 hours',480]]])assert.deepEqual(times(step),expected,step);
 for(const step of ['Add 2 cups broth','Divide into two servings.','Heat oven to 400°F / 200°C.','Add a second layer','Cook 3000 minutes','Cut into 1 inch half moons'])assert.deepEqual(times(step),[],step);
 assert.deepEqual([300,3600,4500,90].map(durationText),['5 min','1 hr','1 hr 15 min','1 min 30 sec']);assert.deepEqual([0,90,4500].map(clockText),['00:00','01:30','1:15:00']);
});
