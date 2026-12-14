import {ingredientUnits} from './nutrition.js';
import {normalizePantryNutrition,normalizeServingConversion} from './pantry-model.js';

const packageUnits=new Set(['each','loaf','pack','bag','box','bottle','carton','can']);
export const productCodeKey=code=>typeof code==='string'&&/^(?:\d{8}|\d{12,14})$/.test(code)?code.padStart(14,'0'):'';

export function rememberedProduct(code,records){
 const key=productCodeKey(code);
 if(!key||!Array.isArray(records))return null;
 const record=records.find(item=>item?.id===key);
 if(!record)return null;
 try{return productRecord(code,record,record.packageQuantity?.amount);}
 catch{return null;}
}

export function productRecord(code,item,amount){
 const id=productCodeKey(code),name=String(item.name||'').trim().slice(0,200),unit=item.unit;
 if(!id||!name||!ingredientUnits.includes(unit))return null;
 const packageAmount=Number(amount);
 return {id,name,unit,nutrition:normalizePantryNutrition(item.nutrition),servingConversion:normalizeServingConversion(item.servingConversion),
  ...(packageAmount>0&&packageAmount<=100000?{packageQuantity:{amount:packageAmount,unit}}:{})};
}

export function packagesPurchased(item){
 const unit=item.unit||'each',amount=Number(item.amount)||1;
 return packageUnits.has(unit)&&Number.isSafeInteger(amount)&&amount>0?amount:0;
}
