const number=part=>Number(String(part).replace(',','.'));
const countUnits=new Map([['slice','slice'],['slices','slice'],['piece','each'],['pieces','each'],['serving','serving'],['servings','serving']]);

export function parseLabelServing(value){
 const text=String(value??'').replace(/[‐‑–]/g,'-').toLowerCase();
 const count=text.match(/^(\d+(?:[.,]\d+)?)\s*(slices?|pieces?|servings?)\b/);
 const measured=text.match(/(\d+(?:[.,]\d+)?)\s*(ml|g|kg|l)\b/);
 const physical=measured&&{amount:number(measured[1]),unit:measured[2]};
 if(!count)return physical||null;
 const amount=number(count[1]),unit=countUnits.get(count[2]);
 const servingConversion=physical&&{amount,unit,quantity:physical.amount,quantityUnit:physical.unit};
 return {amount,unit,...(servingConversion?{servingConversion}:{})};
}

export function nutritionFromLabelText(value){
 const text=String(value??'');
 const serving=parseLabelServing(text.match(/\bserving\s+size\s*[:\s]*([^\r\n]+)/i)?.[1]);
 const macros={};
 const patterns={calories:/\bcalories\s*[:\s]*(\d+)/i,protein:/\bprotein\s*[:\s]*(\d+(?:[.,]\d+)?)\s*g\b/i,
  carbs:/\b(?:total\s+)?carbohydrates?\s*[:\s]*(\d+(?:[.,]\d+)?)\s*g\b/i,
  fat:/^\s*(?:total\s+)?fat\s*[:\s]*(\d+(?:[.,]\d+)?)\s*g\b/im};
 for(const [field,pattern] of Object.entries(patterns)){
  const match=text.match(pattern),amount=match?number(match[1]):NaN;
  if(Number.isFinite(amount)&&amount<=(field==='calories'?9000:1000))macros[field]=amount;
 }
 if(!Object.keys(macros).length)throw Error('Could not read the nutrition values. Try a clear photo of the whole label or enter them below.');
 const labeledCount=text.match(/^\s*(\d+)\s+servings\s+per\s+container\b/im)||text.match(/^\s*servings\s+per\s+container\s*[: ]\s*(\d+)\s*$/im);
 const slices=serving?.unit==='slice'&&labeledCount?serving.amount*number(labeledCount[1]):0;
 const warnings=[];
 if(!serving)warnings.push('Check the serving amount and unit.');
 if(!['protein','carbs','fat','calories'].every(field=>field in macros))warnings.push('Some nutrition values could not be read.');
 return {nutrition:{...(serving?{amount:serving.amount,unit:serving.unit}:{}),macros,source:'label',reference:'Nutrition label photo'},
  ...(serving?.servingConversion?{servingConversion:serving.servingConversion}:{}),
  ...(Number.isSafeInteger(slices)&&slices>0&&slices<=100000?{packageQuantity:{amount:slices,unit:'slice'}}:{}),warnings};
}

export function nutritionFromCameraText(text){
 try{
  const result=nutritionFromLabelText(text),{amount,unit,macros}=result.nutrition;
  const minimumFields=/\bnutrition\s+facts\b/i.test(text)?3:4;
  if(!(amount>0&&amount<=100000)||!unit||macros.calories==null||Object.keys(macros).length<minimumFields)return null;
  result.nutrition.reference='Nutrition label camera';
  return result;
 }catch{return null;}
}
