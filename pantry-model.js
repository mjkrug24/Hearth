import {ingredientMeasure,ingredientUnits,macroNames,normalizeIngredientNutrition} from './nutrition.js';

const measured=unit=>['g','ml'].includes(ingredientMeasure(unit).unit);
const validAmount=value=>Number.isFinite(value)&&value>0&&value<=100000;
const packageUnits=new Set(['each','loaf','pack','bag','box']);

export function preferredPantryUnit(name,unit='each'){
 const words=String(name||'').toLowerCase();
 const bread=/\b(?:bread|sourdough|brioche|rye loaf)\b/.test(words)&&!/(?:flour|crumb|mix|roll|bun|pita|sticks|chips|naan|flatbread)/.test(words);
 return bread&&packageUnits.has(unit)?'slice':unit;
}

export function normalizePantryNutrition(value){
 if(value==null)return null;
 const macros={};
 for(const field of [...macroNames,'calories']){
  const raw=value.macros?.[field];
  if(raw==null||raw==='')continue;
  const number=Number(raw);
  if(!Number.isFinite(number)||number<0||number>(field==='calories'?9000:1000))throw Error('Check the nutrition amounts on the package.');
  macros[field]=Math.round(number*(field==='calories'?1:10))/(field==='calories'?1:10);
 }
 if(!Object.keys(macros).length)return null;
 const amount=Number(value.amount),unit=value.unit;
 if(!validAmount(amount)||!ingredientUnits.includes(unit))throw Error('Enter the amount and unit the nutrition is based on.');
 return {amount,unit,macros,source:value.source==='reference'?'reference':'label',reference:String(value.reference??'').trim().slice(0,120)};
}

export function normalizeServingConversion(value){
 if(value==null)return null;
 const {unit,quantityUnit}=value,amount=Number(value.amount),quantity=Number(value.quantity);
 if(![unit,quantityUnit].every(unit=>ingredientUnits.includes(unit))||measured(unit)===measured(quantityUnit)||!validAmount(amount)||!validAmount(quantity)){
  throw Error('Enter a serving count and its weight or volume from the label.');
 }
 return measured(unit)?{amount:quantity,unit:quantityUnit,quantity:amount,quantityUnit:unit}:{amount,unit,quantity,quantityUnit};
}

export function pantryNutritionForUnit(item,unit){
 try{
  const nutrition=normalizeIngredientNutrition(item?.nutrition);
  if(!nutrition)return null;
  const from=ingredientMeasure(nutrition.unit),to=ingredientMeasure(unit);
  if(from.unit===to.unit)return nutrition;
  const conversion=normalizeServingConversion(item.servingConversion);
  if(!conversion)return nutrition;
  const physical=ingredientMeasure(conversion.quantityUnit);
  if(from.unit===physical.unit&&unit===conversion.unit){
   return {...nutrition,amount:nutrition.amount*from.factor/(conversion.quantity*physical.factor)*conversion.amount,unit};
  }
  if(nutrition.unit===conversion.unit&&to.unit===physical.unit){
   return {...nutrition,amount:nutrition.amount/conversion.amount*conversion.quantity*physical.factor/to.factor,unit};
  }
  return nutrition;
 }catch{return null;}
}
