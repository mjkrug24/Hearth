import {parseLabelServing} from '../../nutrition-label.js';

const origin='https://world.openfoodfacts.org';
const validCheck=code=>[...code].reverse().reduce((sum,digit,index)=>sum+Number(digit)*(index%2?3:1),0)%10===0;

export function barcodeCandidates(value){
 const code=typeof value==='string'?value.replace(/[\s-]/g,''):'';
 if(!/^(?:\d{8}|\d{12,14})$/.test(code))return [];
 const candidates=validCheck(code)?[code]:[];
 if(code.length===8&&/^[01]/.test(code)){
  const [system,a,b,c,d,e,last,check]=code;
  const expanded=[0,1,2].includes(Number(last))?system+a+b+last+'0000'+c+d+e+check:
   last==='3'?system+a+b+c+'00000'+d+e+check:last==='4'?system+a+b+c+d+'00000'+e+check:system+a+b+c+d+e+'0000'+last+check;
  if(validCheck(expanded))candidates.push(expanded);
 }
 if(code.length===12&&candidates.length)candidates.push('0'+code);
 if(code.length===13&&code.startsWith('0')&&candidates.length)candidates.push(code.slice(1));
 return candidates;
}

function macrosFor(nutrients,suffix){
 const keys={calories:'energy-kcal',protein:'proteins',carbs:'carbohydrates',fat:'fat'};
 const macros={};
 for(const [field,key] of Object.entries(keys)){
  const value=nutrients?.[key+suffix],amount=Number(value);
  if(value!=null&&value!==''&&Number.isFinite(amount)&&amount>=0&&amount<=(field==='calories'?9000:1000))macros[field]=amount;
 }
 return macros;
}

export function nutritionForProduct(product,code){
 const name=String(product.product_name||product.product_name_en||'').trim().slice(0,200);
 const serving=parseLabelServing(product.serving_size);
 const perServing=serving?macrosFor(product.nutriments,'_serving'):{};
 const perHundred=macrosFor(product.nutriments,'_100g');
 const coverage=macros=>['protein','carbs','fat','calories'].filter(key=>key in macros).length;
 const measuredUnit=product.nutrition_data_per==='100ml'?'ml':'g';
 const nutrition=coverage(perServing)>=coverage(perHundred)&&coverage(perServing)?
  {amount:serving.amount,unit:serving.unit,macros:perServing}:coverage(perHundred)?{amount:100,unit:measuredUnit,macros:perHundred}:null;
 if(nutrition){nutrition.source='reference';nutrition.reference='Open Food Facts '+code;}
 const packageMatch=String(product.quantity??'').trim().match(/^(\d+)\s+slices?\b/i);
 const packageSlices=Number(packageMatch?.[1]);
 const warnings=[];
 if(!nutrition)warnings.push('This product has no usable nutrition values. Enter them from the package.');
 else if(coverage(nutrition.macros)<4)warnings.push('The database has only some nutrition values for this product.');
 return {name,nutrition,...(serving?{serving:{amount:serving.amount,unit:serving.unit}}:{}),servingConversion:serving?.servingConversion??null,
  ...(Number.isSafeInteger(packageSlices)&&packageSlices>0&&packageSlices<=100000?{packageQuantity:{amount:packageSlices,unit:'slice'}}:{}),warnings};
}

async function boundedJSON(response){
 const maxBytes=400_000,reader=response.body?.getReader(),decoder=new TextDecoder();
 if(!reader)return null;
 let count=0,text='';
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)return JSON.parse(text+decoder.decode());
   count+=value.byteLength;
   if(count>maxBytes)throw Error('Food lookup returned too much data.');
   text+=decoder.decode(value,{stream:true});
  }
 }finally{await reader.cancel().catch(()=>{});}
}

export default async function foodLookup(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET'){
  res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed.'});
 }
 const codes=barcodeCandidates(req.query?.barcode);
 if(!codes.length)return res.status(400).json({error:'Check the digits printed below the barcode.'});
 const signal=AbortSignal.timeout(6500);
 try{
  for(const code of codes){
   const url=new URL('/api/v2/product/'+code,origin);
   url.searchParams.set('fields','code,product_name,product_name_en,quantity,serving_size,nutrition_data_per,nutriments');
   const result=await fetch(url,{signal,redirect:'error',headers:{'User-Agent':'Hearth/1.0 (https://hearth.krugcloud.com)','Accept':'application/json'}});
   if(result.status===404){await result.body?.cancel();continue;}
   if(!result.ok){await result.body?.cancel();return res.status(502).json({error:'The food database is unavailable. Try again or enter the label values.'});}
   const data=await boundedJSON(result);
   if(data?.status===1&&data.product)return res.status(200).json(nutritionForProduct(data.product,code));
  }
  return res.status(404).json({error:'This barcode was not found. Try a nutrition-label photo or enter the values.'});
 }catch{return res.status(502).json({error:'Could not reach the food database. Try again or enter the label values.'});}
}
