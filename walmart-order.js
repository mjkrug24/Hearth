// Reads a Walmart order pasted from the order page (Walmart app or walmart.com) or its invoice: each
// product, how many were bought and how much that comes to. A product is found by its "Qty" line: on
// the order page the title is the nearest line above it, on the invoice they share one line. Prices,
// savings, statuses, totals and the buyer's details are left out.

const attributeLine=/^(multipack quantity|pack quantity|number of [a-z ]+|flavor|size|count|color|scent|style|variety|pack size|capacity)\s*:\s*(.+)$/i;
const labelLine=/^[a-z][a-z '&-]{0,30}:\s*\S/i;
const qtyLine=/^(?:qty|quantity)\s*:?\s*(\d+(?:\.\d+)?)$/i;
const inlineQty=/^(.*?\S)\s+(?:qty|quantity)\s*:?\s*(\d+(?:\.\d+)?)(?=\s|$)(.*)$/i;
const statusEnd=/\s*\b\d+\s+(?:shopped|substituted|weight adjusted|unavailable|refunded|returned|out of stock)$/i;
const weightLine=/^(?:final weight|weight|wt\.?)\s*:?\s*(\d+(?:\.\d+)?)\s*(lbs?|oz|kg|g)\.?$/i;
const unitPriceLine=/^(?:\$\s?(\d[\d,]*(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*¢)\s*\/\s*([a-z][a-z .]*)$/i;
const moneyPattern=/[-–]?\$\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s*¢/g;
const priceWords=/\b(?:was|now|reg|regular|ordered|price|from|savings?|you saved|ea|each|per|total|estimated)\b/gi;
const noiseLine=/^(?:approved substitution|add to cart|review item|buy (?:it )?again|write a (?:product )?review|start a return|return or replace items?|view (?:details|item)|track (?:package|order|delivery)|\d+\s+(?:shopped|substituted|weight adjusted|items?|unavailable|refunded|returned))$/i;

const isPrice=line=>/[$¢]/.test(line)&&!line.replace(moneyPattern,'').replace(priceWords,'').replace(/[^a-z]/gi,'');
const dollars=text=>{const match=String(text).match(/\$\s?(\d[\d,]*(?:\.\d+)?)/);return match?Number(match[1].replace(/,/g,'')):null;};
const looksLikeName=text=>text.length>=3&&text.length<=200&&/[a-z].*[a-z]/i.test(text)&&!isPrice(text)&&!noiseLine.test(text);
const round=(value,places=2)=>Math.round(value*10**places)/10**places;

export function parseWalmartOrder(text){
 const lines=String(text||'').split(/\r?\n|\t+/).map(line=>line.replace(/\s+/g,' ').trim()).filter(Boolean);
 const products=[];let title=null,details={},current=null;
 const begin=(name,count,rest='')=>{
  current={title:name.replace(statusEnd,'').trim(),count,multipack:details.multipack||1,unitPrice:details.unitPrice||null,paid:dollars(rest),weight:null};
  products.push(current);title=null;details={};
 };
 for(const line of lines){
  let match;
  if((match=line.match(attributeLine))){
   if(title&&/quantity/i.test(match[1])&&Number(match[2])>0)details.multipack=Number(match[2]);
   continue;
  }
  if((match=line.match(qtyLine))){if(title)begin(title,Number(match[1]));continue;}
  if((match=line.match(weightLine))){if(current&&!title)current.weight={amount:Number(match[1]),unit:/^lb/i.test(match[2])?'lb':match[2].toLowerCase()};continue;}
  if((match=line.match(unitPriceLine))){
   const price={amount:match[1]?Number(match[1].replace(/,/g,'')):Number(match[2])/100,per:match[3].trim().toLowerCase()};
   if(title)details.unitPrice=price;else if(current&&!current.unitPrice)current.unitPrice=price;
   continue;
  }
  if(isPrice(line)){if(current&&!title&&current.paid==null&&/^\$\s?\d[\d,]*(?:\.\d+)?$/.test(line))current.paid=dollars(line);continue;}
  if(noiseLine.test(line))continue;
  match=line.match(inlineQty);
  if(match&&looksLikeName(match[1].replace(statusEnd,''))){begin(match[1],Number(match[2]),match[3]);continue;}
  if(labelLine.test(line))continue;
  if(looksLikeName(line)){title=line;details={};}
 }
 return products.map(product=>({title:product.title,count:product.count,...amountFor(product)}));
}

// Package sizes, scaled to units recipes use: fluid ounces become tablespoons or cups, and quarts,
// pints and gallons become cups. A weight range ("3.0 - 7.3 lb") is kept as its low and high ends.
const sizePattern=/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*-?\s*(fl\.?\s?oz|ounces?|oz|pounds?|lbs?|kilograms?|kg|grams?|g|milliliters?|ml|liters?|litres?|l|gallons?|gal|quarts?|qt|pints?|pt)\b/gi;
function sizeOf(amount,word){
 const unit=word.toLowerCase().replace(/[\s.]/g,'');
 if(unit==='floz')return amount<8?{amount:amount*2,unit:'tbsp'}:{amount:amount/8,unit:'cup'};
 if(/^(?:ounces?|oz)$/.test(unit))return {amount,unit:'oz'};
 if(/^(?:pounds?|lbs?)$/.test(unit))return {amount,unit:'lb'};
 if(/^(?:kilograms?|kg)$/.test(unit))return {amount,unit:'kg'};
 if(/^(?:grams?|g)$/.test(unit))return {amount,unit:'g'};
 if(/^(?:milliliters?|ml)$/.test(unit))return {amount,unit:'ml'};
 if(/^(?:liters?|litres?|l)$/.test(unit))return {amount,unit:'l'};
 if(/^(?:gallons?|gal)$/.test(unit))return {amount:amount*16,unit:'cup'};
 if(/^(?:quarts?|qt)$/.test(unit))return {amount:amount*4,unit:'cup'};
 return {amount:amount*2,unit:'cup'};
}
export function packageSize(title){
 const text=String(title||'');
 const match=[...text.matchAll(sizePattern)][0];
 if(match){
  const low=sizeOf(Number(match[1]),match[3]),high=match[2]?sizeOf(Number(match[2]),match[3]):null;
  return high?{amount:round(low.amount),unit:low.unit,high:round(high.amount)}:{amount:round(low.amount),unit:low.unit};
 }
 if(/\bhalf[- ]gallon\b/i.test(text))return {amount:8,unit:'cup'};
 if(/\bgallon\b/i.test(text))return {amount:16,unit:'cup'};
 if(/\bquart\b/i.test(text))return {amount:4,unit:'cup'};
 return null;
}
// How many pieces one item holds: "36 Count", "pack of 12", "4 Pack", "(3 pack)", "dozen".
function piecesIn(title){
 const text=String(title||'');
 const count=text.match(/(\d+)\s*-?\s*(?:count|ct)\b/i),dozen=text.match(/(?:(\d+)\s*)?\bdozen\b/i);
 const pack=text.match(/\bpack of\s*(\d+)/i)||text.match(/\((\d+)\s*-?\s*pack\)/i)||text.match(/(\d+)\s*-?\s*(?:pack|pk)\b/i);
 return {count:count?Number(count[1]):dozen?12*Number(dozen[1]||1):0,packs:pack?Number(pack[1]):0};
}
const breadLike=title=>/\bbread\b/i.test(title)&&!/crumb|flour|mix|stick|roll|bun|pudding/i.test(title);

// How much an order line adds to the pantry. Counted things (eggs, tortillas, cans in a pack, produce
// sold each) are counted; bread goes by the loaf; the rest goes by package size, or by the weight
// weighed out when the title gives none. A weight range uses the price paid over the price per pound,
// or else the middle of the range.
function amountFor({title,count,multipack,unitPrice,paid,weight}){
 const pieces=piecesIn(title),packs=Math.max(multipack||1,pieces.packs||1);
 if(/\b(?:each|kits?)\b/i.test(title)||pieces.count||packs>1)return {amount:round(count*(pieces.count||1)*packs),unit:'each'};
 if(breadLike(title))return {amount:count,unit:'loaf'};
 const size=packageSize(title);
 if(size){
  let per=size.amount;
  if(size.high!=null){
   const byPrice=paid&&unitPrice&&/^(?:lb|lbs)$/.test(unitPrice.per)&&size.unit==='lb'?paid/unitPrice.amount:null;
   per=byPrice&&byPrice>=size.amount*0.8&&byPrice<=size.high*1.2?byPrice:(size.amount+size.high)/2;
   per=round(per,1);
  }
  return {amount:round(count*per),unit:size.unit};
 }
 if(weight)return {amount:weight.amount,unit:weight.unit};
 return {amount:count,unit:'each'};
}

// Product names: Walmart titles run brand, descriptions, then the food ("Great Value Greek Plain Nonfat
// Yogurt, 32 oz Tub"), so the name is the food word with up to two words that describe it.
const brands=/^(?:great value|marketside|freshness guaranteed|sam'?s choice|bettergoods|prima della|equate|mainstays|parent'?s choice|clear american|price first|tyson|perdue|foster farms|hormel|oscar mayer|johnsonville|jimmy dean|ball park|smithfield|kraft|heinz|hunt'?s|del monte|dole|green giant|birds eye|campbell'?s|swanson|progresso|barilla|ragu|prego|bertolli|kellogg'?s|general mills|post|quaker|nature valley|chobani|dannon|oikos|yoplait|fage|silk|horizon(?: organic)?|fairlife|land o'? ?lakes|philadelphia|daisy|tillamook|sargento|kerrygold|nature'?s own|sara lee|wonder|pepperidge farm|pillsbury|betty crocker|ben'?s original|uncle ben'?s|mahatma|goya|bush'?s|starkist|bumble bee|hellmann'?s|french'?s|jif|skippy|smucker'?s|hidden valley|old el paso|mission|simple truth|simply|tropicana|minute maid|eggland'?s best|pete and gerry'?s|vital farms|taylor farms|fresh express|earthbound farm|driscoll'?s|chiquita|bob'?s red mill|king arthur|domino|morton|mccormick|planters|blue diamond|wonderful|sun-maid|nabisco|ritz|keebler|lay'?s|tostitos|maruchan|nissin|cholula|tabasco|anderson erickson|mt\.? olive|vlasic|claussen|welch'?s|charmin|bounty)\s+/i;
const foods=new Set(('pasta farfalle penne spaghetti linguine fettuccine rotini macaroni lasagna noodle bowtie slice cheese bar snack pea bean eggnog milk cream creamer yogurt kit salad soup orange cocktail '+
 'beef pork chicken breast thigh drumstick wing turkey ham bacon sausage salsa sauce pepper bread bun roll bagel muffin tortilla wrap mix egg broccoli floret tuna salmon shrimp cod tilapia '+
 'mushroom lettuce heart spinach kale pickle apple banana onion potato tomato carrot celery cucumber avocado lemon lime grape strawberry blueberry raspberry berry melon watermelon pineapple '+
 'peach pear plum cherry juice water coffee tea soda rice oat oatmeal cereal flour sugar butter margarine oil vinegar ketchup mustard mayonnaise mayo dressing honey syrup jam jelly chip cracker '+
 'cookie granola nut cashew pecan walnut seed broth stock corn garlic ginger cabbage zucchini squash cilantro parsley basil pizza dip hummus tofu chickpea lentil quinoa couscous steak chop fillet '+
 'filet roast meatball patty burger frank candy popcorn pretzel cake pie pudding topping spread guacamole sprout asparagus cauliflower jalapeno salt cinnamon vanilla powder yeast relish olive '+
 'applesauce raisin cranberry coconut waffle pancake biscuit croissant cocoa chocolate jerky smoothie lemonade').split(' '));
// Words that describe the package or style rather than the food: skipped before the food's own
// describing words, and never part of the name.
const filler=new Set(('nonfat non-fat plain low-fat lowfat reduced fat fat-free lean light chunk vitamin d large small medium jumbo extra curd minimum milkfat canned frozen steamable chewy protein '+
 'block brick singles soft super ultra all natural family size unsweetened sweetened salted unsalted grade a aa organic boneless skinless sliced fresh whole classic original kosher certified non-gmo '+
 'premium select homestyle traditional mild thick and chunky / & with no added').split(' '));
// Filler words that end a name as soon as they are reached.
const boundary=new Set('classic original kosher certified non-gmo premium select homestyle traditional'.split(' '));
const packaging=/^(?:tray|bag|box|bottle|jar|can|carton|pack|package|loaf|bunch|container|tub|brick|block|chunk|steamable|mild|each)$/i;
const sizeWords=/\b\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*-?\s*(?:fl\.?\s?oz|ounces?|oz|pounds?|lbs?|kilograms?|kg|grams?|g|milliliters?|ml|liters?|litres?|l|gallons?|gal|quarts?|qt|pints?|pt|count|ct|pack|pk|dozen)\b|\bpack of\s*\d+|\(\s*\d+\s*-?\s*pack\s*\)|\([^)]*\)|\b\d+(?:\.\d+)?%/gi;

const singular=word=>/oes$/.test(word)?word.slice(0,-2):/ies$/.test(word)?word.slice(0,-3)+'y':/[^s]s$/.test(word)?word.slice(0,-1):word;
const plain=word=>word.toLowerCase().replace(/^[^a-z0-9%&/]+|[^a-z0-9%&/-]+$/g,'');
const isFood=word=>{const base=plain(word);return foods.has(base)||foods.has(singular(base))||foods.has(base.replace(/s$/,''));};

function productName(title){
 const parts=String(title||'').replace(sizeWords,' ').split(/,| - | – /).map(part=>{
  let text=part.replace(/\s+/g,' ').trim().replace(brands,'');
  if(/^\S+'s\s+\S+\s+\S/.test(text))text=text.replace(/^\S+'s\s+/,'');
  text=text.split(/\s+(?:in|with)\s+/i)[0];
  const words=text.split(' ').filter(Boolean);
  while(words.length>1&&(packaging.test(plain(words[words.length-1]))||filler.has(plain(words[words.length-1]))&&!isFood(words[words.length-1])))words.pop();
  return words;
 }).filter(words=>words.length);
 const part=parts.find(words=>isFood(words[words.length-1]))||parts.find(words=>words.some(isFood));
 if(!part)return parts[0]?.join(' ')||String(title||'').trim();
 let at=part.length-1;while(!isFood(part[at]))at--;
 const name=[part[at]];
 for(let index=at-1;index>=0&&name.length<3;index--){
  const word=plain(part[index]);
  if(!word||boundary.has(word))break;
  if(word==='whole'&&/^(?:wheat|grain)$/i.test(plain(name[0]))){name.unshift(part[index]);continue;}
  if(filler.has(word)){if(name.length>1)break;continue;}
  name.unshift(part[index]);
 }
 return name.join(' ');
}

// Describing words a food name can drop when matching a name Hearth already uses ("White eggs" is eggs).
const weak=new Set(('white brown large small medium jumbo extra fresh whole sliced chopped diced shredded frozen canned organic raw baby mini green red yellow sweet boneless skinless plain '+
 'honeycrisp gala fuji roma russet hass navel vidalia bartlett').split(' '));
const wordsOf=text=>String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean).map(singular);
// The name from these that a product name refers to. Strictly, the product name must be the same food,
// perhaps with plain describing words in front; leniently, any name ending with the same food whose
// words all appear in order ("bread" for Whole wheat bread).
export function matchName(name,names,lenient=false){
 const words=wordsOf(name);let best=null;
 for(const candidate of names){
  const part=wordsOf(candidate);
  if(!part.length||part.length>words.length||part[part.length-1]!==words[words.length-1])continue;
  let fits;
  if(lenient){let at=0;for(const word of words)if(word===part[at])at++;fits=at===part.length;}
  else fits=part.every((word,index)=>words[words.length-part.length+index]===word)&&words.slice(0,words.length-part.length).every(word=>weak.has(word));
  if(fits&&(!best||part.length>best.size))best={name:candidate,size:part.length};
 }
 return best?.name??null;
}

// A pantry name for a product: a food name Hearth already uses when it is the same food, else the
// food named in the title.
export function pantryNameFor(title,known=[]){
 if(probablyNotFood(title)){
  const text=String(title||'').split(/,| - | – /)[0].replace(brands,'').trim().toLowerCase();
  return text.charAt(0).toUpperCase()+text.slice(1);
 }
 const name=productName(title),match=matchName(name,known);
 const chosen=match||name.toLowerCase();
 return chosen.charAt(0).toUpperCase()+chosen.slice(1);
}

// Things a grocery order often includes that don't belong in a food pantry.
const household=/\b(?:paper towels?|toilet paper|bath tissue|facial tissues?|tissues|napkins?|paper plates?|trash bags?|garbage bags?|kitchen bags?|storage bags?|sandwich bags?|freezer bags?|zipper bags?|aluminum foil|foil|plastic wrap|parchment|detergent|dish soap|dishwasher|hand soap|body wash|bar soap|shampoo|conditioner|toothpaste|toothbrush(?:es)?|mouthwash|floss|deodorant|lotion|razors?|shaving|diapers?|wipes|batter(?:y|ies)|light bulbs?|cleaner|disinfect\w*|bleach|sponges?|laundry|fabric softener|dryer sheets|air freshener|candles?|dog food|cat food|cat litter|litter|pet food|ibuprofen|acetaminophen|vitamins|multivitamin|vitamin \w+ (?:tablets|capsules|softgels|gummies)|bandages?|cotton swabs?|cotton balls?|makeup|nail polish)\b/i;
export const probablyNotFood=title=>household.test(String(title||''));
