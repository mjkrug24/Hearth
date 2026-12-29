import {dateKey,parseDay,addDays,isDateKey} from './calendar-model.js';
import {normalizedFood,nextDue,stableUUID} from './planning.js';
import {foodMeasure,ingredientUnits,singularWord,tidyFood} from './nutrition.js';
import {withNutrition} from './recipes.js';
import {taskChecklist} from './task-checklist.js';

export const kinds=['tasks','groceries','pantry','meals','recipes'];
export const mealSlots=['breakfast','lunch','dinner'];
export const foodKey=i=>normalizedFood(i.name)+'|'+i.unit;
export const ingredientKey=i=>normalizedFood(tidyFood(i.name,i.unit).name)+'|'+foodMeasure(i.name,i.unit).unit;
export const ingredientBaseAmount=i=>Number(i.amount)*foodMeasure(i.name,i.unit).factor;
// A pantry or grocery name covers a recipe ingredient when it is the same food or ends with it, so
// penne pasta counts toward pasta and cheddar cheese toward cheese. A word that makes it a different
// food stops the match: chocolate milk is not milk, and a sweet potato is not a potato.
const otherFoods=new Map(Object.entries({
 milk:'chocolate almond oat soy coconut rice cashew condensed evaporated powdered strawberry banana hemp macadamia',
 butter:'peanut almond cashew apple sunflower cocoa shea nut seed cookie pumpkin',
 cheese:'cream cottage string',potato:'sweet',onion:'green spring fried crispy',
 sugar:'brown powdered confectioners icing coconut maple',cream:'sour ice whipped',
 bean:'green string jelly coffee vanilla espresso',water:'coconut tonic rose',yogurt:'frozen',corn:'candy',
 flour:'almond coconut rice oat chickpea cassava tapioca corn',rice:'cauliflower broccoli',
 bread:'banana zucchini pumpkin garlic monkey',syrup:'chocolate cough',chip:'chocolate potato tortilla banana kale pita',
}).map(([food,words])=>[food,new Set(words.split(' '))]));
// Bell and chili peppers are not the pepper a recipe seasons with.
const onlyWith=new Map([['pepper',new Set(['black','ground','cracked','whole','fresh'])]]);
// Words too general to stand for one food: only the same name counts.
const exactOnly=new Set(['sauce','powder','soda','seasoning','spice','mix','dressing','meat','extract','paste']);
const foodWords=name=>{
 const words=normalizedFood(tidyFood(name).name).replace(/[^a-z0-9\s'-]/g,' ').trim().split(/\s+/).filter(Boolean);
 if(words.length)words.push(singularWord(words.pop()));
 return words;
};
export const sameFood=(a,b)=>foodWords(a).join(' ')===foodWords(b).join(' ');
export function coversFood(stock,ingredient){
 const have=foodWords(stock),want=foodWords(ingredient),extra=have.length-want.length;
 if(!want.length||extra<0||want.some((word,index)=>have[extra+index]!==word))return false;
 const before=have.slice(0,extra),food=want.at(-1);
 if(!before.length)return true;
 if(exactOnly.has(food)||before.some(word=>['and','with','n','&'].includes(word)))return false;
 const allowed=onlyWith.get(food);
 if(allowed)return before.every(word=>allowed.has(word));
 const other=otherFoods.get(food);
 return !other||!before.some(word=>other.has(word));
}
// Stock counts toward an ingredient when it covers the food and measures the same way.
export const stockCovers=(item,portion)=>coversFood(item.name,portion.name)&&foodMeasure(item.name,item.unit).unit===foodMeasure(portion.name,portion.unit).unit;
// The lots an ingredient can draw on, split into the same food and longer names that cover it.
export function splitLots(lots,portion,itemOf=lot=>lot.item){
 const same=[],covering=[];
 for(const lot of lots){const item=itemOf(lot);if(stockCovers(item,portion))(sameFood(item.name,portion.name)?same:covering).push(lot);}
 return {same,covering};
}
export const lotsFor=(lots,portion,itemOf)=>{const {same,covering}=splitLots(lots,portion,itemOf);return [...same,...covering];};
export const pantryAvailableOn=(item,date)=>!isDateKey(item.expires)||item.expires>=date;
export const quantity=n=>Math.round(Number(n)*100)/100;
// Recipe ingredient lines in plain English: "2 potatoes", "2 cups broccoli", "2 salmon fillets",
// "1 tbsp olive oil". Abbreviated and metric units never change; counted units take a plural above one.
const pluralUnits={slice:'slices',loaf:'loaves',serving:'servings',pack:'packs',bag:'bags',box:'boxes',bottle:'bottles',carton:'cartons',can:'cans',cup:'cups',clove:'cloves',fillet:'fillets',pinch:'pinches',
 gallon:'gallons','half gallon':'half gallons',leaf:'leaves',stalk:'stalks',tray:'trays',quart:'quarts',pint:'pints',jar:'jars',bunch:'bunches',head:'heads',package:'packages',container:'containers',tub:'tubs',stick:'sticks',bar:'bars',roll:'rolls',block:'blocks',piece:'pieces'};
const unitAfterName=new Set(['clove','fillet']);
function pluralWord(word){
 const lower=word.toLowerCase();
 if(/s$/.test(lower))return word;
 if(/(potato|tomato|mango)$/.test(lower))return word+'es';
 if(/(ch|sh|x|z)$/.test(lower))return word+'es';
 if(/[^aeiou]y$/.test(lower))return word.slice(0,-1)+'ies';
 if(/(leaf|loaf|half)$/.test(lower))return word.slice(0,-1)+'ves';
 return word+'s';
}
// Pluralizes the last word before any comma or bracket: "onion, diced" → "onions, diced".
function pluralName(name){const match=String(name).match(/^(.*?)([A-Za-z]+)(\s*[,(].*)?$/);return match?match[1]+pluralWord(match[2])+(match[3]||''):name;}
// "3 cups", "1 cup", "0.5 gallon", "2 lb": an amount and its unit for list rows ("each" and abbreviations stay as they are).
export function amountWithUnit(amount,unit){
 const count=quantity(amount),base=String(unit||'each').trim();
 return count+' '+(count>1&&pluralUnits[base.toLowerCase()]?pluralUnits[base.toLowerCase()]:base);
}
export function ingredientLine(amount,unit,name){
 const count=quantity(amount),many=count>1,base=String(unit||'each').trim().toLowerCase(),label=String(name||'').trim();
 if(base==='each'||!base)return count+' '+(many?pluralName(label):label);
 const unitText=many&&pluralUnits[base]?pluralUnits[base]:base;
 if(unitAfterName.has(base))return new RegExp('\\b'+base,'i').test(label)?count+' '+(many?pluralName(label):label):count+' '+label+' '+unitText;
 return count+' '+unitText+' '+label;
}
const groceryUnits=new Map(ingredientUnits.flatMap(unit=>[[unit,unit],[unit==='box'?'boxes':unit+'s',unit]]));
export function groceryUnit(unit){
 const value=String(unit||'each').trim();
 return groceryUnits.get(value.toLowerCase())||value;
}
export function groceryMatches(groceries,name,unit){
 const query=normalizedFood(name);
 return query?groceries.filter(item=>{
  if(item.done)return false;
  const itemName=normalizedFood(item.name);
  return unit===undefined?itemName.includes(query):itemName===query&&groceryUnit(item.unit).toLowerCase()===groceryUnit(unit).toLowerCase();
 }):[];
}
// Units bought whole: half an onion or half a can still means buying one. Returns the whole
// number to buy when the amount is fractional, otherwise null.
const wholeUnits=new Set(['each','loaf','pack','bag','box','bottle','carton','can','fillet']);
export function wholeToBuy(amount,unit){
 const value=Number(amount);
 if(!(value>0)||!wholeUnits.has(String(unit||'each').toLowerCase()))return null;
 const whole=Math.ceil(value-1e-9);
 return whole>value?whole:null;
}
// Names as shown in lists: recipe ingredients are stored lowercase, so start with a capital.
export const listName=name=>{const text=String(name??'');return text.charAt(0).toLocaleUpperCase()+text.slice(1);};

// Things bought before whose names contain the query (two letters or more): pantry items and
// checked-off groceries, most recent first, one per name, leaving out anything already on the list.
export function groceryHistory(pantry,groceries,name,limit=5){
 const query=normalizedFood(name);if(query.length<2)return [];
 const onList=new Set(groceries.filter(item=>!item.done).map(item=>normalizedFood(item.name))),seen=new Set();
 const stamp=item=>String(item.updatedAt||item.createdAt||'');
 return [...groceries.filter(item=>item.done),...pantry]
  .filter(item=>typeof item?.name==='string'&&normalizedFood(item.name).includes(query))
  .sort((a,b)=>stamp(b).localeCompare(stamp(a)))
  .flatMap(item=>{const key=normalizedFood(item.name);if(onList.has(key)||seen.has(key))return [];seen.add(key);return [{name:item.name,unit:item.unit||'each'}];})
  .slice(0,limit);
}
export function groceryQuantityChanges(rows,groceries){
 const updated=new Map();
 for(const row of rows){
  const name=row.name.trim(),unit=groceryUnit(row.unit),amount=quantity(row.amount);
  if(!name||name.length>200||!unit||unit.length>40||!Number.isFinite(amount)||amount<.01||amount>100000)throw Error('Check each grocery name, quantity, and unit.');
  if(row.target){
   const existing=groceryMatches(groceries,name,unit).find(item=>item.id===row.target);
   if(!existing)throw Error('This grocery changed. Review it before saving.');
   const current=updated.get(existing.id)||existing,total=quantity((Number(current.amount)||0)+amount);
   if(total>100000)throw Error(`The total for ${name} cannot exceed 100,000.`);
   updated.set(existing.id,{...current,amount:total});
  }else{
   const id=crypto.randomUUID();
   updated.set(id,{id,kind:'groceries',name,amount,unit,done:false});
  }
 }
 return [...updated.values()].map(item=>({item}));
}
const localDay=()=>dateKey(new Date());
const deadline=item=>isDateKey(item.expires)?item.expires:'9999';
const byExpiry=(a,b)=>deadline(a).localeCompare(deadline(b));
const measuredAmount=item=>{
 const amount=ingredientBaseAmount(item);
 return Number.isFinite(amount)&&amount>0?amount:0;
};
// A base amount (grams, millilitres or a count) in an item's own unit.
const inUnit=(amount,item)=>amount/foodMeasure(item.name,item.unit).factor;
function pantryLots(pantry){
 return pantry.map(item=>({item,remaining:measuredAmount(item)})).sort((a,b)=>byExpiry(a.item,b.item));
}
// Every ingredient draws on stock of the same name first; only then do longer names that cover it
// fill what is left, so a recipe asking for pasta does not use up the penne another ingredient names.
function drawStock(needs,lots){
 const left=needs.map(({portion,required,date})=>remainingAfterStock(splitLots(lots,portion).same,required,date));
 return needs.map(({portion,date},index)=>left[index]>0?remainingAfterStock(splitLots(lots,portion).covering,left[index],date):0);
}
function remainingAfterStock(lots,required,date){
 let remaining=required;
 for(const lot of lots){
  if(!pantryAvailableOn(lot.item,date))continue;
  const used=Math.min(lot.remaining,remaining);
  lot.remaining-=used;
  remaining-=used;
  if(remaining<1e-8)return 0;
 }
 return remaining;
}
export function recipeFor(meal,recipes){
 if(meal.recipeSnapshot)return withNutrition(meal.recipeSnapshot);
 const exact=recipes.find(r=>r.id===meal.recipeId);if(exact)return exact;
 const legacy=recipes[Number(meal.recipeId)];
 if(legacy&&(!meal.name||legacy.name===meal.name))return legacy;
 const named=recipes.filter(r=>r.name===meal.name);return named.length===1?named[0]:undefined;
}
export function migrateMeals(meals,recipes){return meals.map(m=>{const r=recipeFor(m,recipes);return r?{...m,recipeId:r.id,recipeSnapshot:structuredClone(r)}:m;});}
function shoppingRequirements(meals,recipes,pantry,asOf){
 const totals=new Map(),neededOn=meal=>isDateKey(meal.due)&&meal.due>asOf?meal.due:asOf;
 const stock=pantryLots(pantry),needs=[];
 for(const meal of [...meals].sort((a,b)=>neededOn(a).localeCompare(neededOn(b)))){
  const recipe=recipeFor(meal,recipes);
  if(!recipe)throw Error('Choose a replacement recipe for '+meal.name+' before building shopping.');
  const date=neededOn(meal);
  for(const listed of recipe.portions){
   const portion={...listed,...tidyFood(listed.name,listed.unit)};
   const required=measuredAmount(portion)*meal.servings/recipe.servings;
   if(Number.isFinite(required)&&required>0)needs.push({portion,required,date});
  }
 }
 const left=drawStock(needs,stock);
 needs.forEach(({portion,required,date},index)=>{
  const key=ingredientKey(portion),row=totals.get(key)||{portion,required:0,owned:0},remaining=left[index];
  row.required+=required;
  row.owned+=required-remaining;
  if(remaining>0&&lotsFor(stock,portion).some(lot=>lot.remaining>0&&!pantryAvailableOn(lot.item,date)))row.skippedDatedStock=true;
  totals.set(key,row);
 });
 return totals;
}
export function shoppingPreview(meals,recipes,pantry,groceries,asOf=localDay()){
 const totals=shoppingRequirements(meals,recipes,pantry,asOf);
 // The same food on the list counts in full, as before. A longer name that covers it counts only as
 // far as it is still needed, after every ingredient has taken its own name, so nothing counts twice.
 const onList=groceries.map(item=>({item,remaining:measuredAmount(item)})),rows=[...totals];
 const listedFor=rows.map(([,{portion}])=>splitLots(onList,portion).same.reduce((sum,lot)=>{const take=lot.remaining;lot.remaining=0;return sum+take;},0));
 rows.forEach(([,{portion,required,owned}],index)=>{
  for(const lot of splitLots(onList,portion).covering){
   const take=Math.min(lot.remaining,Math.max(0,required-owned-listedFor[index]));
   listedFor[index]+=take;lot.remaining-=take;
  }
 });
 return rows.map(([key,{portion,required,owned,skippedDatedStock}],index)=>{
  const listed=listedFor[index];
  const display=amount=>quantity(inUnit(amount,portion));
  const warnings=[];
  const otherUnits=(items,where)=>items.filter(item=>coversFood(item.name,portion.name)&&!stockCovers(item,portion)&&quantity(item.amount)>0).map(item=>amountWithUnit(item.amount,item.unit)+' '+where);
  const others=[...otherUnits(pantry,'at home'),...otherUnits(groceries,'on the list')];
  if(others.length){
   const food=portion.name.charAt(0).toUpperCase()+portion.name.slice(1);
   warnings.push(`${food}: there is also ${others.join(' and ')}, which can't be counted in ${portion.unit||'each'}. Check it by hand.`);
  }
  if(skippedDatedStock)warnings.push(`${portion.name}: some pantry dates pass before the meal.`);
  const warning=warnings.join(' ');
  return {...portion,required:display(required),owned:display(owned),listed:display(listed),amount:display(Math.max(0,required-owned-listed)),warning};
 });
}
// Pool demand across uncooked plans so pantry stock is only counted once.
const uncookedPlans=(meals,recipes)=>meals.filter(meal=>!meal.done&&recipeFor(meal,recipes));
export function plannedGroceryAmount(item){
 const amount=Number(item.planAmount),total=Number(item.amount);
 return Number.isFinite(amount)&&Number.isFinite(total)&&amount>0&&amount<=total?quantity(amount):0;
}
export function plannedShoppingChanges(meals,recipes,pantry,groceries,asOf=localDay()){
 // Clearing the whole shopping list marks the meals planned by then, so their ingredients stay off it.
 const planned=uncookedPlans(meals,recipes).filter(meal=>!meal.shoppingCleared);
 return shoppingPreview(planned,recipes,pantry,groceries,asOf).filter(row=>row.amount>0).map(row=>{
  const existing=groceries.find(item=>!item.done&&foodKey(item)===foodKey(row));
  return {item:{...existing,id:existing?.id||crypto.randomUUID(),kind:'groceries',name:row.name,unit:row.unit,
   amount:quantity((Number(existing?.amount)||0)+row.amount),planAmount:quantity((existing?plannedGroceryAmount(existing):0)+row.amount),
   done:false,aisle:existing?.aisle||aisleFor(row.name,row.unit)}};
 });
}
// Empties the shopping list or the pantry. Meals already planned stop adding their ingredients to a cleared
// shopping list; planning another meal, or changing one, adds what that meal needs as usual.
export function clearListChanges(kind,home,recipes){
 const items=(home[kind]||[]).map(item=>({item,remove:true}));
 if(!items.length||kind!=='groceries')return items;
 return [...uncookedPlans(home.meals||[],recipes).filter(meal=>!meal.shoppingCleared).map(meal=>({item:{...meal,shoppingCleared:true}})),...items];
}
export function plannedGrocerySources(meals,recipes){
 const sources=new Map();
 for(const meal of uncookedPlans(meals,recipes)){
  for(const portion of recipeFor(meal,recipes).portions){
   const key=ingredientKey(portion);
   if(!sources.has(key))sources.set(key,new Set());
   sources.get(key).add(meal.name);
  }
 }
 return sources;
}
export function shoppingReductions(meals,recipes,pantry,groceries,asOf=localDay()){
 const needs=shoppingRequirements(uncookedPlans(meals,recipes),recipes,pantry,asOf);
 const surplus=new Map();
 // A grocery that covers a planned ingredient under another name shares that ingredient's surplus.
 const needKey=item=>{
  const key=ingredientKey(item);
  if(needs.has(key))return key;
  for(const [need,{portion}] of needs)if(stockCovers(item,portion))return need;
  return key;
 };
 for(const item of groceries){
  const key=needKey(item),need=needs.get(key);
  surplus.set(key,(surplus.get(key)??(need?need.owned-need.required:0))+measuredAmount(item));
 }
 const reductions=[];
 for(const item of groceries){
  if(item.done)continue;
  const key=needKey(item),available=inUnit(surplus.get(key)||0,item);
  const amount=Math.min(plannedGroceryAmount(item),Math.floor((available+1e-8)*100)/100);
  if(amount<=0)continue;
  reductions.push({item,amount});
  surplus.set(key,surplus.get(key)-ingredientBaseAmount({...item,amount}));
 }
 return reductions;
}
export function cookingPreview(meal,recipes,pantry,date=localDay()){
 const r=recipeFor(meal,recipes);if(!r)throw Error('Choose a replacement recipe before cooking this meal.');
 const stock=pantryLots(pantry);
 const warnings=new Set();
 const needs=r.portions.map(portion=>({portion,required:measuredAmount(portion)*meal.servings/r.servings,date}))
  .filter(({required})=>Number.isFinite(required)&&required>0);
 const left=drawStock(needs,stock);
 for(const [index,{portion}] of needs.entries()){
  const lots=lotsFor(stock,portion),remaining=left[index];
  const shortage=quantity(inUnit(remaining,portion));
  if(shortage>0)warnings.add(`${ingredientLine(shortage,portion.unit,portion.name)} not in the pantry.`);
  if(lots.some(({item,remaining})=>remaining>0&&!pantryAvailableOn(item,date))){
   warnings.add(`Pantry ${portion.name} past its date was skipped.`);
  }
  if(pantry.some(item=>coversFood(item.name,portion.name)&&!stockCovers(item,portion))){
   warnings.add(`Pantry ${portion.name} in other units needs checking by hand.`);
  }
 }
 const rows=stock.flatMap(({item,remaining})=>{
  const maximum=Number(item.amount),used=measuredAmount(item)-remaining;
  const amount=Math.min(maximum,quantity(inUnit(used,item)));
  return amount>0?[{...item,amount,maximum}]:[];
 });
 return {rows,warnings:[...warnings]};
}
export function applyChanges(home,changes){const next=structuredClone(home);for(const {item,remove} of changes){next[item.kind]=(next[item.kind]||[]).filter(i=>i.id!==item.id);if(!remove)next[item.kind].push(item);}return next;}
const canonical=(key,value)=>value&&typeof value==='object'&&!Array.isArray(value)
 ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value;

export function itemSignature(item){
 if(!item)return 'null';
 const {pending,updated_at,pb_id,...values}=item;
 return JSON.stringify(values,canonical);
}

export function fingerprint(home){
 return JSON.stringify(kinds.filter(kind=>kind!=='tasks').flatMap(kind=>
  (home[kind]||[]).map(item=>itemSignature(item))).sort());
}

// Undo uses the acknowledged state of each affected row and its revision when available.
export function reverseFoodChanges(before,after,home){
 return before.map(({item},index)=>{
  const saved=after[index];
  const key=item||saved;
  const current=(home[key.kind]||[]).find(row=>row.id===key.id);
  if(itemSignature(current)!==itemSignature(saved)||current?.pending||
     (saved?.updated_at&&current?.updated_at!==saved.updated_at)){
   throw Error('An affected meal or ingredient has changed. Review it before adjusting quantities.');
  }
  return item?{item}:{item:saved,remove:true};
 });
}
export async function advanceChore(item,skipped=false,actor){
 const checklist=taskChecklist(item);
 const recurring=!!item.repeat&&item.repeat!=='none'&&!!item.due;
 const handoff=!skipped&&(recurring||checklist.length||item.lastCompletedBy)&&typeof actor==='string'&&actor&&actor.length<=200?{lastCompletedBy:actor}:{};
 const completed={...item,...handoff,done:true,skipped,
  ...(checklist.length?{checklist:skipped?checklist:checklist.map(step=>({...step,done:true}))}:{})};
 if(!recurring)return [{item:completed}];
 let due=nextDue(item.scheduledDue||item.due,item.repeat);
 if(item.repeat==='monthly'){const anchor=parseDay(item.seriesAnchor||item.scheduledDue||item.due).getDate(),d=parseDay(due);d.setDate(Math.min(anchor,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));due=dateKey(d);}
 const id=item.nextId||await stableUUID(item.id+'|'+due),rotation=item.rotation||[];
 const assignedTo=rotation.length>1?rotation[(Math.max(0,rotation.indexOf(item.assignedTo))+1)%rotation.length]:item.assignedTo;
 return [{item:{...completed,nextId:id}},{item:{...item,...handoff,id,due,scheduledDue:due,seriesAnchor:item.seriesAnchor||item.scheduledDue||item.due,assignedTo,done:false,skipped:false,nextId:null,completedBy:null,completedAt:null,updated_at:undefined,
  ...(checklist.length?{checklist:checklist.map(step=>({...step,done:false}))}:{})}}];
}
export function useSoon(pantry,today=dateKey(new Date())){const end=dateKey(addDays(parseDay(today),7));return pantry.filter(i=>i.expires&&i.expires<=end&&i.amount>0).sort((a,b)=>a.expires.localeCompare(b.expires));}
// The store aisle for a grocery. Pantry staples that share a word with fresh food (peanut butter,
// black pepper, chicken broth) and anything sold in a can or bottle go to Pantry & other.
const aisleRules=[
 ['Frozen',/\bfrozen\b|\bice cream\b/],
 ['Pantry & other',/\b(peanut|almond|cashew|nut) butter\b|\bblack pepper\b|\bpepper flakes\b|\bbroth\b|\bstock\b|\bsauce\b|\bpowder\b|\bcanned\b|\bdried\b|\bpaste\b|\bcoconut milk\b|\bbouillon\b/],
 ['Produce',/\beggplant\b/],
 ['Dairy & eggs',/\bmilk\b|\bcheese\b|\byogurt\b|\bbutter\b|\begg\b|\bcream\b|\bmozzarella\b|\bparmesan\b|\bcheddar\b|\bfeta\b/],
 ['Meat & seafood',/\bchicken\b|\bbeef\b|\bsalmon\b|\bfish\b|\bturkey\b|\bpork\b|\bshrimp\b|\bbacon\b|\bsausage\b|\bham\b|\bsteak\b|\bcod\b|\btilapia\b/],
 ['Produce',/tomato|potato|broccoli|spinach|carrot|onion|fruit|banana|lemon|lime|cucumber|avocado|pepper|garlic|lettuce|kale|apple|berr(y|ies)|mushroom|celery|zucchini|cabbage|ginger|cilantro|parsley|basil|squash|herb/],
];
export function aisleFor(name,unit){
 const n=normalizedFood(name);
 if(['can','bottle'].includes(String(unit||'').toLowerCase())&&!/\bmilk\b|\bcream\b/.test(n))return 'Pantry & other';
 return aisleRules.find(([,pattern])=>pattern.test(n))?.[0]||'Pantry & other';
}

// Typical days a fresh grocery keeps once home (fridge, or counter for bananas, bread and onions), kept on
// the short side of common food-safety guidance. Used only to prefill an editable Expires date when
// groceries are put away; shelf-stable, frozen and unknown foods get no guess. First match wins.
const keepRules=[
 [3,/\b(deli|ham|lunch ?meat|cold cuts?)\b/],
 [7,/\bbacon\b/],
 [2,/\b(chicken|turkey|ground|mince|sausages?|fish|salmon|tuna steak|cod|tilapia|shrimp|prawns?|scallops?)\b/],
 [3,/\b(beef|pork|steak|lamb|chops?|roast)\b/],
 [21,/\beggs?\b/],
 [30,/\bbutter\b/],
 [7,/\b(mozzarella|feta|ricotta|cottage|brie|goat cheese|cream cheese|burrata|paneer)\b/],
 [21,/\b(cheddar|parmesan|swiss|gouda|gruyere|pecorino|provolone|monterey|colby)\b/],
 [7,/\b(milk|cream|yogurt|kefir|cheese|tofu|hummus)\b/],
 [3,/\b(berr(y|ies)|strawberr(y|ies)|raspberr(y|ies)|blueberr(y|ies)|blackberr(y|ies))\b/],
 [7,/\b(green onions?|scallions?|spring onions?|leeks?)\b/],
 [4,/\b(bananas?|avocados?|bread|sourdough|baguette)\b/],
 [5,/\b(lettuce|spinach|kale|arugula|greens|salad|cilantro|parsley|basil|mint|dill|herbs?|mushrooms?|tomato|broccoli|cauliflower|zucchini|squash|asparagus|green beans?|corn|peach(es)?|plums?|grapes?|pears?)\b/],
 [7,/\b(cucumbers?|peppers?|jalape(n|ñ)os?|eggplants?|brussels sprouts?)\b/],
 [14,/\b(celery|cabbage|lemons?|limes?)\b/],
 [21,/\b(apples?|oranges?|carrots?|ginger|potato|beets?|sweet potato)\b/],
 [30,/\b(onions?|garlic|shallots?)\b/],
];
const keepsLong=/\b(chips?|juice|crumbs?|jerky|crackers?|cereal|flour|sugar|oil|vinegar|jam|jelly|honey|syrup|pickles?|soup|beans in)\b/;
export function typicalKeepDays(name,unit){
 const n=normalizedFood(name),aisle=aisleFor(name,unit);
 if(!n||aisle==='Frozen'||keepsLong.test(n)||aisleRules[1][1].test(n)||['can','jar'].includes(String(unit||'').toLowerCase()))return null;
 if(String(unit||'').toLowerCase()==='bottle'&&!/\b(milk|cream|kefir)\b/.test(n))return null;
 return keepRules.find(([,pattern])=>pattern.test(n))?.[0]??null;
}

// Plain text of the groceries still to buy, grouped by aisle, for pasting into a message or another app.
export function shoppingListText(groceries=[],amountOf=item=>Number(item.amount)>0?`${item.amount} ${item.unit||'each'}`:''){
 const active=groceries.filter(item=>item?.name&&!item.done),aisles=new Map();
 for(const item of active){const aisle=item.aisle||aisleFor(item.name,item.unit);if(!aisles.has(aisle))aisles.set(aisle,[]);aisles.get(aisle).push(item);}
 return [...aisles].sort(([a],[b])=>a.localeCompare(b)).map(([aisle,items])=>aisle+'\n'+items.map(item=>{
  const details=[amountOf(item),item.quantity].filter(Boolean).join(', ');
  return '- '+tidyFood(item.name,item.unit).name+(details?` (${details})`:'');
 }).join('\n')).join('\n\n');
}
