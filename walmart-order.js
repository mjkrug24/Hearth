// Reads a Walmart order pasted from the Walmart app, walmart.com or an order email: each product,
// how many were bought and its package size. Prices, totals and order details are left out.

// Lines that are never products: order details, totals and page controls.
const noise=/^(?:sub ?total|order total|estimated total|total|tax(?:es)?\b|fees?\b|bag fee|delivery|driver tip|tip\b|savings|you saved|discount|coupon|payment|paid with|card ending|refund|return|start a return|write a review|review\b|buy (?:it )?again|add to cart|view details|track|order\b|order ?#|placed|delivered|shipped|arriv|pick ?up|picked up|\d+ items?\b|items?\b|store purchase|receipt|print|help|walmart\b|sold (?:and shipped )?by|fulfilled by|weight[- ]adjusted|substitut|unavailable|out of stock|not available|price\b|qty\b|quantity\b|was\b|now\b|reg\b|each\b|ea\b)/i;
// Extra details shown under a product, such as "Size: 12 count".
const attribute=/^(size|count|flavor|color|weight|scent|style|pack size|variety)\s*:\s*(.+)$/i;
const priceToken=/[-–]?\$\s?\d[\d,]*(?:\.\d{1,2})?/g;
const quantityMarker=/(?:^|\s)(?:qty|quantity)\s*:?\s*(\d+(?:\.\d+)?)\b/i;

function priceOnly(line){
 return /\$/.test(line)&&line.replace(priceToken,'').replace(/\b(?:each|ea|per|lb|lbs|oz|was|now|reg|price|unit|total)\b|\//gi,'').replace(/[^a-z]/gi,'')==='';
}
function quantityOnly(line){
 const marker=line.match(/^(?:qty|quantity)\s*:?\s*(\d+(?:\.\d+)?)$/i)||line.match(/^[x×]\s*(\d+)$/i)||line.match(/^(\d+)\s*[x×]$/i);
 return marker?Number(marker[1]):null;
}
// Produce sold by weight shows the weight bought on its own line, such as "1.32 lb".
function weightOnly(line){
 const match=line.match(/^(?:(?:qty|quantity|wt\.?|weight)\s*:?\s*)?(\d+(?:\.\d+)?)\s*(lb|lbs|oz|kg|g)$/i);
 return match?{amount:Number(match[1]),unit:{lbs:'lb'}[match[2].toLowerCase()]||match[2].toLowerCase()}:null;
}
// The product part of a line that may also carry a quantity and price: "Eggs, 12 Count Qty: 1 $3.42".
function productPart(line){
 let text=line,count=null;
 const marker=text.match(quantityMarker);if(marker){count=Number(marker[1]);text=text.slice(0,marker.index);}
 const leading=text.match(/^(\d+)\s*[x×]\s+(.+)$/i);if(leading){count=count??Number(leading[1]);text=leading[2];}
 const trailing=text.match(/^(.+?)\s+[x×]\s*(\d+)$/i);if(trailing){count=count??Number(trailing[2]);text=trailing[1];}
 const price=text.search(/\s[-–]?\$\s?\d/);if(price>0)text=text.slice(0,price);
 return {text:text.replace(/[\s|·•]+$/,'').trim(),count,inline:Boolean(marker||leading||trailing||price>0)};
}
const looksLikeName=text=>text.length>=3&&text.length<=200&&/[a-z].*[a-z]/i.test(text)&&!noise.test(text)&&!attribute.test(text)&&!priceOnly(text);

// Package size from a product title, scaled to units Hearth uses: fluid ounces, quarts and pints become cups.
const sizePattern=/(\d+(?:\.\d+)?)\s*-?\s*(fl\.?\s?oz|ounces?|oz|pounds?|lbs?|kilograms?|kg|grams?|g|milliliters?|ml|liters?|litres?|l|gallons?|gal|quarts?|qt|pints?|pt|count|ct|pack|pk|dozen|each|ea)\b/gi;
function sizeOf(amount,word){
 const unit=word.toLowerCase().replace(/\s|\./g,'');
 if(unit==='floz')return {amount:amount/8,unit:'cup',kind:'volume'};
 if(/^(?:ounces?|oz)$/.test(unit))return {amount,unit:'oz',kind:'weight'};
 if(/^(?:pounds?|lbs?)$/.test(unit))return {amount,unit:'lb',kind:'weight'};
 if(/^(?:kilograms?|kg)$/.test(unit))return {amount,unit:'kg',kind:'weight'};
 if(/^(?:grams?|g)$/.test(unit))return {amount,unit:'g',kind:'weight'};
 if(/^(?:milliliters?|ml)$/.test(unit))return {amount,unit:'ml',kind:'volume'};
 if(/^(?:liters?|litres?|l)$/.test(unit))return {amount,unit:'l',kind:'volume'};
 if(/^(?:gallons?|gal)$/.test(unit))return {amount,unit:'gallon',kind:'volume'};
 if(/^(?:quarts?|qt)$/.test(unit))return {amount:amount*4,unit:'cup',kind:'volume'};
 if(/^(?:pints?|pt)$/.test(unit))return {amount:amount*2,unit:'cup',kind:'volume'};
 if(unit==='dozen')return {amount:amount*12,unit:'each',kind:'count'};
 return {amount,unit:'each',kind:'count'};
}
export function packageSize(title){
 const text=String(title||'');
 const sizes=[...text.matchAll(sizePattern)].map(match=>sizeOf(Number(match[1]),match[2]));
 if(/\bhalf[- ]gallon\b/i.test(text))sizes.unshift({amount:0.5,unit:'gallon',kind:'volume'});
 else if(/\bgallon\b/i.test(text)&&!sizes.some(size=>size.unit==='gallon'))sizes.unshift({amount:1,unit:'gallon',kind:'volume'});
 if(/\bdozen\b/i.test(text)&&!/\d\s*dozen/i.test(text))sizes.push({amount:12,unit:'each',kind:'count'});
 if(!sizes.length)return null;
 // Eggs are counted; other food goes by weight or volume when the title gives one.
 const counted=sizes.find(size=>size.kind==='count'),measured=sizes.find(size=>size.kind!=='count');
 const pick=/\beggs?\b/i.test(text)&&counted?counted:measured||counted;
 return {amount:Math.round(pick.amount*100)/100,unit:pick.unit};
}

export function parseWalmartOrder(text){
 const lines=String(text||'').split(/\r?\n|\t+|\s{3,}/).map(line=>line.replace(/\s+/g,' ').trim()).filter(Boolean);
 const items=[];
 for(let index=0;index<lines.length;index++){
  const line=lines[index],count=quantityOnly(line),weight=weightOnly(line),detail=line.match(attribute);
  const current=items[items.length-1];
  if(count!=null){if(current&&!current.counted){current.count=count;current.counted=true;}continue;}
  if(weight){if(current&&!current.weight)current.weight=weight;continue;}
  if(detail){if(current&&/size|count|weight|pack/i.test(detail[1]))current.detail=detail[2];continue;}
  if(priceOnly(line))continue;
  const part=productPart(line);
  if(!looksLikeName(part.text))continue;
  // A product line is followed, before the next product, by its quantity, price or weight.
  let followed=part.inline;
  for(let next=index+1;!followed&&next<lines.length&&next<=index+3;next++){
   const after=lines[next];
   if(quantityOnly(after)!=null||weightOnly(after)||priceOnly(after)){followed=true;break;}
   if(!attribute.test(after))break;
  }
  if(followed)items.push({title:part.text,count:part.count??1,counted:part.count!=null});
 }
 return items.map(({title,count,weight,detail})=>{
  const size=weight||packageSize(title)||(detail?packageSize(detail):null);
  const amount=size?size.amount*count:count;
  return {title,count,amount:Math.round(amount*100)/100,unit:size?.unit||'each'};
 });
}

// Walmart's store brands and common national food brands, left out of pantry names.
const brands=/^(?:great value|marketside|freshness guaranteed|sam'?s choice|bettergoods|prima della|equate|mainstays|parent'?s choice|clear american|price first|tyson|perdue|foster farms|hormel|oscar mayer|johnsonville|jimmy dean|ball park|smithfield|kraft|heinz|hunt'?s|del monte|dole|green giant|birds eye|campbell'?s|swanson|progresso|barilla|ragu|prego|bertolli|kellogg'?s|general mills|post|quaker|nature valley|chobani|dannon|oikos|yoplait|fage|silk|horizon(?: organic)?|fairlife|land o'? ?lakes|philadelphia|daisy|tillamook|sargento|kerrygold|nature'?s own|sara lee|wonder|pepperidge farm|pillsbury|betty crocker|ben'?s original|uncle ben'?s|mahatma|goya|bush'?s|starkist|bumble bee|hellmann'?s|french'?s|jif|skippy|smucker'?s|hidden valley|old el paso|mission|simple truth|simply|tropicana|minute maid|eggland'?s best|pete and gerry'?s|vital farms|cal-organic|taylor farms|fresh express|earthbound farm|driscoll'?s|chiquita|del monte|bob'?s red mill|king arthur|domino|c&h|morton|mccormick|spam|planters|blue diamond|wonderful|sun-maid|nabisco|ritz|keebler|lay'?s|tostitos|frito-lay)\s+/i;
const sizeWords=/\b\d+(?:\.\d+)?\s*-?\s*(?:fl\.?\s?oz|ounces?|oz|pounds?|lbs?|kilograms?|kg|grams?|g|milliliters?|ml|liters?|litres?|l|gallons?|gal|quarts?|qt|pints?|pt|count|ct|pack|pk|dozen|each|ea)\b/gi;
const packaging=/\s+(?:tray|bag|box|bottle|jar|can|carton|pack|package|loaf|bunch|container|tub)$/i;
// The product part of a title: before the first comma or dash, without size or packaging words.
function coreName(title){
 return String(title||'').split(/,| - | – /)[0].replace(sizeWords,'').replace(/\s+/g,' ').trim().replace(packaging,'').trim();
}
// Words compared without plural endings, so "Chicken Breasts" matches "chicken breast".
const singular=word=>/oes$/.test(word)?word.slice(0,-2):/ies$/.test(word)?word.slice(0,-3)+'y':/[^s]s$/.test(word)?word.slice(0,-1):word;
const wordsOf=text=>String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean).map(singular);
// A name fits a product when its words appear in order and it ends with the product's last word,
// so "shredded cheese" fits Shredded Mozzarella Cheese but "chicken" does not fit Chicken Broth.
function fits(words,part){
 if(!part.length||part.length>words.length||part[part.length-1]!==words[words.length-1])return false;
 let at=0;for(const word of words)if(word===part[at])at++;
 return at===part.length;
}
// The most specific of these names that fits the product title.
export function bestNameMatch(title,names){
 const words=wordsOf(coreName(title));let best=null;
 for(const name of names){
  const part=wordsOf(name);
  if(fits(words,part)&&(!best||part.length>best.size||part.length===best.size&&String(name).length>String(best.name).length))best={name,size:part.length};
 }
 return best?.name??null;
}

// A pantry name for a product: a food name Hearth already uses, or the title without store brand and size.
export function pantryNameFor(title,known=[]){
 const match=bestNameMatch(title,known);
 if(match)return match.charAt(0).toUpperCase()+match.slice(1);
 const name=coreName(title).replace(brands,'').replace(/^fresh\s+/i,'').toLowerCase();
 return name?name.charAt(0).toUpperCase()+name.slice(1):String(title||'').trim();
}

// Things a grocery order often includes that don't belong in a food pantry.
const household=/\b(?:paper towels?|toilet paper|bath tissue|facial tissues?|tissues|napkins?|paper plates?|trash bags?|garbage bags?|kitchen bags?|storage bags?|sandwich bags?|freezer bags?|zipper bags?|aluminum foil|foil|plastic wrap|parchment|detergent|dish soap|dishwasher|hand soap|body wash|bar soap|shampoo|conditioner|toothpaste|toothbrush(?:es)?|mouthwash|floss|deodorant|lotion|razors?|shaving|diapers?|wipes|batter(?:y|ies)|light bulbs?|cleaner|disinfect\w*|bleach|sponges?|laundry|fabric softener|dryer sheets|air freshener|candles?|dog food|cat food|cat litter|litter|pet food|ibuprofen|acetaminophen|vitamins?|multivitamin|bandages?|cotton swabs?|cotton balls?|makeup|nail polish)\b/i;
export const probablyNotFood=title=>household.test(String(title||''));
