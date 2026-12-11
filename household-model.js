import {dateKey,parseDay,addDays} from './calendar-model.js';
import {normalizedFood,nextDue,stableUUID} from './planning.js';

export const kinds=['tasks','groceries','pantry','meals','recipes'];
export const foodKey=i=>normalizedFood(i.name)+'|'+i.unit;
export const quantity=n=>Math.round(Number(n)*100)/100;
export function recipeFor(meal,recipes){
 if(meal.recipeSnapshot)return meal.recipeSnapshot;
 const exact=recipes.find(r=>r.id===meal.recipeId);if(exact)return exact;
 const legacy=recipes[Number(meal.recipeId)];
 if(legacy&&(!meal.name||legacy.name===meal.name))return legacy;
 const named=recipes.filter(r=>r.name===meal.name);return named.length===1?named[0]:undefined;
}
export function migrateMeals(meals,recipes){return meals.map(m=>{const r=recipeFor(m,recipes);return r?{...m,recipeId:r.id,recipeSnapshot:structuredClone(r)}:m;});}
export function shoppingPreview(meals,recipes,pantry,groceries){
 const totals=new Map();
 for(const meal of meals){const r=recipeFor(meal,recipes);if(!r)throw Error('Choose a replacement recipe for '+meal.name+' before building shopping.');
  for(const p of r.portions){const key=foodKey(p),row=totals.get(key)||{...p,required:0};row.required+=p.amount*meal.servings/r.servings;totals.set(key,row);}}
 return [...totals.values()].map(row=>{
  const amount=list=>list.filter(i=>foodKey(i)===foodKey(row)).reduce((n,i)=>n+(Number(i.amount)||0),0);
  const owned=amount(pantry),listed=amount(groceries);
  return {...row,required:quantity(row.required),owned:quantity(owned),listed:quantity(listed),amount:quantity(Math.max(0,row.required-owned-listed)),warning:[...pantry,...groceries].some(i=>normalizedFood(i.name)===normalizedFood(row.name)&&i.unit!==row.unit)?'Different units also listed; review separately.':''};
 });
}
// Pool demand across uncooked plans so pantry stock is only counted once.
const uncookedPlans=(meals,recipes)=>meals.filter(meal=>!meal.done&&recipeFor(meal,recipes));
export function plannedGroceryAmount(item){
 const amount=Number(item.planAmount),total=Number(item.amount);
 return Number.isFinite(amount)&&Number.isFinite(total)&&amount>0&&amount<=total?quantity(amount):0;
}
export function plannedShoppingChanges(meals,recipes,pantry,groceries){
 const planned=uncookedPlans(meals,recipes);
 return shoppingPreview(planned,recipes,pantry,groceries).filter(row=>row.amount>0).map(row=>{
  const existing=groceries.find(item=>!item.done&&foodKey(item)===foodKey(row));
  return {item:{...existing,id:existing?.id||crypto.randomUUID(),kind:'groceries',name:row.name,unit:row.unit,
   amount:quantity((Number(existing?.amount)||0)+row.amount),planAmount:quantity((existing?plannedGroceryAmount(existing):0)+row.amount),
   done:false,aisle:existing?.aisle||aisleFor(row.name)}};
 });
}
export function plannedGrocerySources(meals,recipes){
 const sources=new Map();
 for(const meal of uncookedPlans(meals,recipes)){
  for(const portion of recipeFor(meal,recipes).portions){
   const key=foodKey(portion);
   if(!sources.has(key))sources.set(key,new Set());
   sources.get(key).add(meal.name);
  }
 }
 return sources;
}
export function shoppingReductions(meals,recipes,pantry,groceries){
 const needed=new Map(shoppingPreview(uncookedPlans(meals,recipes),recipes,pantry,[]).map(row=>[foodKey(row),row.amount]));
 const surplus=new Map();
 for(const item of groceries){
  const key=foodKey(item),amount=Number(item.amount);
  if(!Number.isFinite(amount)||amount<=0)continue;
  surplus.set(key,(surplus.get(key)??-(needed.get(key)||0))+amount);
 }
 const reductions=[];
 for(const item of groceries){
  if(item.done)continue;
  const key=foodKey(item),amount=Math.min(plannedGroceryAmount(item),quantity(surplus.get(key)||0));
  if(amount<=0)continue;
  reductions.push({item,amount});
  surplus.set(key,surplus.get(key)-amount);
 }
 return reductions;
}
export function cookingPreview(meal,recipes,pantry){
 const r=recipeFor(meal,recipes);if(!r)throw Error('Choose a replacement recipe before cooking this meal.');
 const available=pantry.map(i=>({...i})).sort((a,b)=>(a.expires||'9999').localeCompare(b.expires||'9999'));
 const rows=[],warnings=[];
 for(const p of r.portions){let needed=quantity(p.amount*meal.servings/r.servings);
  for(const stock of available.filter(i=>foodKey(i)===foodKey(p))){const amount=Math.min(needed,stock.amount||0);if(amount>0){rows.push({...stock,amount,maximum:stock.amount});stock.amount-=amount;needed=quantity(needed-amount);}}
  if(needed>0)warnings.push(p.name+': '+needed+' '+p.unit+' not available in pantry.');
  if(available.some(i=>normalizedFood(i.name)===normalizedFood(p.name)&&i.unit!==p.unit))warnings.push(p.name+': other units need manual review.');
 }
 // A stock row can serve multiple recipe lines. Deduct it once.
 const merged=new Map();for(const row of rows){const prev=merged.get(row.id);if(prev)prev.amount=quantity(prev.amount+row.amount);else merged.set(row.id,{...row,maximum:pantry.find(i=>i.id===row.id).amount});}
 return {rows:[...merged.values()],warnings};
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
export async function advanceChore(item,skipped=false){
 const completed={...item,done:true,skipped};if(!item.repeat||item.repeat==='none'||!item.due)return [{item:completed}];
 let due=nextDue(item.scheduledDue||item.due,item.repeat);
 if(item.repeat==='monthly'){const anchor=parseDay(item.seriesAnchor||item.scheduledDue||item.due).getDate(),d=parseDay(due);d.setDate(Math.min(anchor,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));due=dateKey(d);}
 const id=item.nextId||await stableUUID(item.id+'|'+due),rotation=item.rotation||[];
 const assignedTo=rotation.length>1?rotation[(Math.max(0,rotation.indexOf(item.assignedTo))+1)%rotation.length]:item.assignedTo;
 return [{item:{...completed,nextId:id}},{item:{...item,id,due,scheduledDue:due,seriesAnchor:item.seriesAnchor||item.scheduledDue||item.due,assignedTo,done:false,skipped:false,nextId:null,completedBy:null,completedAt:null,updated_at:undefined}}];
}
export function useSoon(pantry,today=dateKey(new Date())){const end=dateKey(addDays(parseDay(today),7));return pantry.filter(i=>i.expires&&i.expires<=end&&i.amount>0).sort((a,b)=>a.expires.localeCompare(b.expires));}
export function aisleFor(name){const n=normalizedFood(name);return /milk|cheese|yogurt|butter|egg/.test(n)?'Dairy & eggs':/chicken|beef|salmon|fish/.test(n)?'Meat & seafood':/tomato|potato|broccoli|spinach|carrot|onion|fruit|banana|lemon|cucumber|avocado|pepper|garlic/.test(n)?'Produce':/frozen/.test(n)?'Frozen':'Pantry & other';}
