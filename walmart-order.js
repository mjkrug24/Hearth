// Reads a Walmart order pasted from the order page (Walmart app or walmart.com) or its invoice: each
// product, how many were bought and how much that comes to. A product is found by its "Qty" line: on
// the order page the title is the nearest line above it, on the invoice they share one line. Prices,
// savings, statuses, totals and the buyer's details are left out.

import {probablyNotFood} from './food-aisles.js';
import {productName} from './product-names.js';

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

const singular=word=>/oes$/.test(word)?word.slice(0,-2):/ies$/.test(word)?word.slice(0,-3)+'y':/[^s]s$/.test(word)?word.slice(0,-1):word;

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
 if(probablyNotFood(title))return productName(title);
 const name=productName(title),match=matchName(name,known);
 const chosen=match||name;
 return chosen.charAt(0).toUpperCase()+chosen.slice(1);
}

export {probablyNotFood};
