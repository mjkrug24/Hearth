import {dateKey} from './calendar-model.js';
import {foodKey,ingredientBaseAmount,ingredientKey,pantryAvailableOn,plannedGroceryAmount,quantity,stockCovers} from './household-model.js';
import {aisleFor} from './food-aisles.js';
import {foodMeasure,ingredientUnits} from './nutrition.js';

export const stapleLimit=100;

export function normalizeStapleRule(rule){
 const id=typeof rule?.id==='string'?rule.id:'',name=typeof rule?.name==='string'?rule.name.trim():'';
 const minimum=quantity(rule?.minimum),unit=rule?.unit;
 if(!id||id.length>240||!name||name.length>200||!ingredientUnits.includes(unit)||!Number.isFinite(minimum)||minimum<.01||minimum>100000)return null;
 return {id,name,unit,minimum};
}

export function normalizeStapleRules(value){
 const rules=[],ids=new Set(),ingredients=new Set();
 if(!Array.isArray(value))return rules;
 for(const item of value){
  const rule=normalizeStapleRule(item);
  if(!rule)continue;
  const key=ingredientKey(rule);
  if(ids.has(rule.id)||ingredients.has(key))continue;
  rules.push(rule);ids.add(rule.id);ingredients.add(key);
  if(rules.length===stapleLimit)break;
 }
 return rules;
}

function measured(item){
 const amount=ingredientBaseAmount(item);
 return Number.isFinite(amount)&&amount>0?amount:0;
}

export function stapleRestocks(rules,pantry,groceries,day=dateKey(new Date())){
 return normalizeStapleRules(rules).map(rule=>{
  const factor=foodMeasure(rule.name,rule.unit).factor;
  const matching=groceries.filter(item=>stockCovers(item,rule));
  const owned=pantry.filter(item=>pantryAvailableOn(item,day)&&stockCovers(item,rule))
   .reduce((sum,item)=>sum+measured(item),0)/factor;
  const listed=matching.reduce((sum,item)=>sum+measured(item),0)/factor;
  const pendingQuantity=matching.some(item=>item.done&&!measured(item));
  return {...rule,owned:quantity(owned),listed:quantity(listed),pendingQuantity,
   amount:pendingQuantity?0:quantity(Math.max(0,rule.minimum-owned-listed))};
 });
}

export function stapleShoppingChanges(rows,groceries){
 return rows.filter(row=>row.amount>0).map(row=>{
  if(!Number.isFinite(row.amount)||row.amount>100000)throw Error('The shopping quantity for '+row.name+' is too large.');
  const existing=groceries.find(item=>!item.done&&foodKey(item)===foodKey(row))||
   groceries.find(item=>!item.done&&ingredientKey(item)===ingredientKey(row));
  if(!existing)return {item:{id:crypto.randomUUID(),kind:'groceries',name:row.name,
   amount:row.amount,unit:row.unit,done:false,aisle:aisleFor(row.name,row.unit)}};

  const existingAmount=measured(existing),combined=existingAmount+measured(row);
  const existingFactor=foodMeasure(existing.name,existing.unit).factor,existingTotal=combined/existingFactor;
  const keepUnit=Math.abs(existingTotal-quantity(existingTotal))<1e-8;
  const unit=keepUnit?existing.unit:row.unit,factor=foodMeasure(existing.name,unit).factor;
  const amount=quantity(combined/factor);
  if(amount>100000)throw Error('The shopping quantity for '+row.name+' is too large.');
  const planAmount=plannedGroceryAmount(existing);
  return {item:{...existing,amount,unit,...(!keepUnit&&planAmount?{planAmount:quantity(planAmount*existingFactor/factor)}:{})}};
 });
}
