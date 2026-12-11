import {failure} from './google.js';

const entities={
 amp:'&',apos:"'",quot:'"',lt:'<',gt:'>',nbsp:' ',ndash:'–',mdash:'—',rsquo:'’',lsquo:'‘',
 rdquo:'”',ldquo:'“',frac14:'¼',frac12:'½',frac34:'¾',frac13:'⅓',frac23:'⅔',deg:'°',hellip:'…'
};
const fractions={'¼':'1/4','½':'1/2','¾':'3/4','⅓':'1/3','⅔':'2/3','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8','⅕':'1/5','⅖':'2/5','⅗':'3/5','⅘':'4/5','⅙':'1/6','⅚':'5/6'};
const units=new Map(Object.entries({
 each:'each',cup:'cup',cups:'cup',c:'cup',tablespoon:'tbsp',tablespoons:'tbsp',tbsp:'tbsp',
 teaspoon:'tsp',teaspoons:'tsp',tsp:'tsp',pound:'lb',pounds:'lb',lb:'lb',lbs:'lb',
 ounce:'oz',ounces:'oz',oz:'oz',gram:'g',grams:'g',g:'g',kilograms:'kg',kilogram:'kg',kg:'kg',
 milliliter:'ml',milliliters:'ml',millilitre:'ml',millilitres:'ml',ml:'ml',liter:'l',liters:'l',litre:'l',litres:'l',l:'l',
 clove:'clove',cloves:'clove',can:'can',cans:'can',pack:'pack',packs:'pack',package:'pack',packages:'pack',
 box:'box',boxes:'box',bag:'bag',bags:'bag',bottle:'bottle',bottles:'bottle',carton:'carton',cartons:'carton',
 fillet:'fillet',fillets:'fillet',pinch:'pinch',pinches:'pinch'
}));
const asList=value=>Array.isArray(value)?value:value==null?[]:[value];

function decodeEntities(value){
 return value.replace(/&(#(?:x[\da-f]{1,6}|\d{1,7})|[a-z][a-z\d]*);/gi,(entity,key)=>{
  if(!key.startsWith('#'))return Object.hasOwn(entities,key)?entities[key]:entity;
  const code=/^#x/i.test(key)?Number.parseInt(key.slice(2),16):Number(key.slice(1));
  return code>0&&code<=0x10ffff&&(code<0xd800||code>0xdfff)?String.fromCodePoint(code):entity;
 });
}
function plain(value){
 return typeof value==='string'?decodeEntities(value.replace(/<\/?[a-z][^<>]{0,1024}>/gi,' ')).replace(/\s+/g,' ').trim():'';
}

function measure(value){
 const name=plain(value);
 const review={name,amount:'',unit:'each'};
 const line=name.replace(/[¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]/g,fraction=>' '+fractions[fraction]).trim().replaceAll('⁄','/');
 const match=line.match(/^(\d+(?:\s+|-)\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?|\.\d+)(.*)$/);
 if(!match)return review;
 const remainder=match[2].trim();
 if(!remainder||/^(?:[-–—/,]\s*\d|to\s+\d|or\s+\d)/i.test(remainder))return review;
 const fraction=match[1].match(/^(?:(\d+)(?:\s+|-))?(\d+)\s*\/\s*(\d+)$/);
 const amount=fraction?Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]):Number(match[1]);
 const unitMatch=remainder.match(/^([a-z]+)\b\.?\s*(.+)$/i);
 const unit=units.get(unitMatch?.[1].toLowerCase());
 if(!Number.isFinite(amount)||amount<0.01||amount>10000||(!unit&&!/^\s/.test(match[2])))return review;
 const ingredient=unit?unitMatch[2].replace(/^of\s+/i,'').trim():remainder;
 return {name:ingredient,amount:Math.round(amount*100)/100,unit:unit||'each'};
}

function duration(value){
 if(typeof value!=='string')return 0;
 const match=value.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
 if(!match)return 0;
 return Math.ceil(Number(match[1]||0)*1440+Number(match[2]||0)*60+Number(match[3]||0)+Number(match[4]||0)/60);
}

function servingsFor(value){
 for(const quantity of asList(value)){
  if(typeof quantity!=='string'&&typeof quantity!=='number')continue;
  const match=String(quantity).trim().match(/^(?:(?:makes|serves|yields?)\s+)?(\d+)(?:\s+[a-z][a-z ]*)?$/i);
  const servings=Number(match?.[1]);
  if(Number.isInteger(servings)&&servings>=1&&servings<=20)return servings;
 }
 return '';
}

function* instructions(value,depth=0){
 if(depth>12||!value)return;
 if(typeof value==='string'){
  for(const part of value.split(/(?:<br\b[^>]*>|<\/(?:p|li|div)>|\r?\n)+/i)){
   const step=plain(part);
   if(step)yield step;
  }
 }else if(Array.isArray(value)){
  for(const entry of value)yield* instructions(entry,depth+1);
 }else if(typeof value==='object'){
  yield* instructions(value.itemListElement??value.text??value.name,depth+1);
 }
}

function* recipeNodes(value,depth=0){
 if(depth>12||!value||typeof value!=='object')return;
 if(Array.isArray(value)){
  for(const entry of value)yield* recipeNodes(entry,depth+1);
 }else{
  if(asList(value['@type']).some(type=>typeof type==='string'&&/(?:^|[/:#])recipe$/i.test(type)))yield value;
  for(const key of ['@graph','mainEntity','itemListElement','item'])yield* recipeNodes(value[key],depth+1);
 }
}

function recipeFields(node){
 const name=plain(node.name);
 const ingredients=asList(node.recipeIngredient).filter(line=>plain(line));
 if(!name||!ingredients.length)return null;
 const portions=ingredients.slice(0,100).map(measure);
 const steps=[];
 let stepLength=0,trimmed=ingredients.length>portions.length||name.length>100;
 for(const step of instructions(node.recipeInstructions)){
  const separator=steps.length?1:0;
  const remaining=4000-stepLength-separator;
  if(remaining<=0){trimmed=true;break;}
  steps.push(step.slice(0,remaining));
  stepLength+=step.length+separator;
  if(step.length>remaining){trimmed=true;break;}
 }
 if(!steps.length)return null;
 const prep=duration(node.prepTime),cook=duration(node.cookTime),total=duration(node.totalTime);
 const minutes=total||prep+cook,servings=servingsFor(node.recipeYield);
 const cookingTime=minutes>0&&minutes<=720?minutes:'';
 const warnings=[];
 if(portions.some(portion=>portion.amount===''))warnings.push('Enter amounts for the ingredients with blank quantities.');
 if(!servings)warnings.push('Enter the number of servings.');
 if(!cookingTime)warnings.push('Enter the prep and cook time.');
 else if(!total&&(!prep||!cook))warnings.push('Check the total time. The source includes only part of it.');
 if(trimmed||portions.some(portion=>portion.name.length>100)){
  warnings.push('Some recipe text was shortened to fit the editor. Compare it with the source.');
 }
 return {
  recipe:{name:name.slice(0,100),minutes:cookingTime,servings,
   portions:portions.map(portion=>({...portion,name:portion.name.slice(0,100)})),steps},
  warnings
 };
}

export function extractRecipe(html){
 const openTag=/<!--|<script\b((?:[^<>"']|"[^"]{0,1024}"|'[^']{0,1024}')*)>/gi;
 const closeScript=/<\/script\s*>/gi;
 for(let tag;(tag=openTag.exec(html));){
  if(tag[0]==='<!--'){
   const end=html.indexOf('-->',openTag.lastIndex);
   if(end<0)break;
   openTag.lastIndex=end+3;
   continue;
  }
  const attributes=tag[1],contentStart=openTag.lastIndex;
  closeScript.lastIndex=contentStart;
  const end=closeScript.exec(html);
  if(!end)break;
  openTag.lastIndex=closeScript.lastIndex;
  if(!/(?:^|\s)type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?:\s|$))/i.test(attributes))continue;
  let data;
  try{data=JSON.parse(html.slice(contentStart,end.index).trim().replace(/^<!--\s*|\s*-->$/g,''));}catch{continue;}
  for(const node of recipeNodes(data)){
   const parsed=recipeFields(node);
   if(parsed)return parsed;
  }
 }
 throw failure('No complete recipe was found on this page. Try a direct link to the recipe.',422);
}
