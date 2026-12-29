// What a grocery is bought as. The list keeps the amount recipes need (2 cups of milk); this works out
// the packages that cover it (1 half gallon), and what they come to once they are put away (8 cups).
import {byFoodEnding,foodMeasure,ingredientMeasure,ingredientUnits,tidyFood} from './nutrition.js';
import {amountWithUnit,quantity,sameFood,wholeToBuy} from './household-model.js';

// Common US store sizes, smallest first: "label = what is inside". "by the pound" foods round up to the half pound.
const table=`
milk, whole milk, skim milk, lactose free milk: half gallon = 8 cup, gallon = 16 cup
chocolate milk, almond milk, oat milk, soy milk, orange juice, apple juice, juice, lemonade, iced tea: half gallon = 8 cup, gallon = 16 cup
eggnog, buttermilk: quart = 4 cup, half gallon = 8 cup
coconut milk: 13.5 fl oz can = 27 tbsp
half and half, cream, heavy cream, whipping cream, creamer: pint = 2 cup, quart = 4 cup
sour cream: 8 oz tub = 8 oz, 16 oz tub = 16 oz
cottage cheese: 16 oz tub = 16 oz, 24 oz tub = 24 oz
ricotta, ricotta cheese: 15 oz tub = 15 oz
yogurt, greek yogurt: 32 oz tub = 32 oz
cream cheese: 8 oz block = 8 oz
butter: 1 lb box = 4 stick
cheese, cheddar, mozzarella, provolone, swiss, parmesan, feta, gouda, monterey jack, colby jack: 8 oz pack = 8 oz, 16 oz pack = 16 oz
egg: dozen = 12 each, 18-pack = 18 each
chicken, chicken breast, chicken thigh, chicken wing, drumstick, beef, ground beef, ground turkey, turkey breast, turkey, pork, pork chop, pork shoulder, steak, roast, brisket, stew meat, salmon, cod, tilapia, fish, ham, rib, tenderloin: by the pound
deli turkey, deli ham, deli meat, lunch meat: 9 oz pack = 9 oz, 16 oz pack = 16 oz
shrimp, sausage, italian sausage: 1 lb pack = 1 lb
bacon: 12 oz pack = 12 oz, 16 oz pack = 16 oz
pasta, penne, spaghetti, farfalle, bowtie, bowty, macaroni, linguine, rigatoni, fettuccine, fusilli, rotini, cavatappi, ziti, orzo, angel hair, angel hair noodle, lasagna noodle, egg noodle: 16 oz box = 16 oz
rice, white rice, brown rice, jasmine rice, basmati rice: 2 lb bag = 2 lb, 5 lb bag = 5 lb
quinoa, lentil, couscous: 1 lb bag = 1 lb
oat, oatmeal, rolled oat: 18 oz canister = 18 oz, 42 oz canister = 42 oz
flour: 5 lb bag = 5 lb
sugar: 4 lb bag = 4 lb
brown sugar, powdered sugar: 2 lb bag = 2 lb
salt: 26 oz container = 26 oz
olive oil: 17 fl oz bottle = 34 tbsp, 34 fl oz bottle = 68 tbsp
oil, vegetable oil, canola oil, avocado oil: 48 fl oz bottle = 6 cup
sesame oil: 8 fl oz bottle = 16 tbsp
peanut butter, almond butter: 16 oz jar = 16 oz, 40 oz jar = 40 oz
jam, jelly, preserve: 18 oz jar = 18 oz
honey, maple syrup, syrup: 12 oz bottle = 12 oz
mayonnaise, mayo: 15 fl oz jar = 30 tbsp, 30 fl oz jar = 60 tbsp
ketchup: 20 oz bottle = 20 oz
mustard, dijon mustard: 8 oz bottle = 16 tbsp
bbq sauce, barbecue sauce, teriyaki sauce: 18 oz bottle = 32 tbsp
soy sauce, worcestershire sauce, fish sauce: 10 fl oz bottle = 20 tbsp
hot sauce, sriracha: 5 fl oz bottle = 10 tbsp
vinegar: 16 fl oz bottle = 32 tbsp
dressing, ranch: 16 fl oz bottle = 32 tbsp
salsa: 16 oz jar = 16 oz
pickle, dill pickle: 24 oz jar = 24 oz
pasta sauce, spaghetti sauce, marinara, marinara sauce, alfredo sauce: 24 oz jar = 3 cup
tomato sauce, crushed tomato, diced tomato: 15 oz can = 1.75 cup
tomato paste: 6 oz can = 10 tbsp
broth, stock, chicken broth, beef broth, vegetable broth: 32 fl oz carton = 4 cup
hummus: 10 oz tub = 10 oz
black bean, kidney bean, pinto bean, white bean, cannellini bean, chickpea, bean: 15 oz can = 1.5 cup
fruit cocktail, mandarin orange, canned pineapple, canned corn: 15 oz can = 15 oz
tuna: 5 oz can = 5 oz
bread, sourdough: loaf = 20 slice
tortilla: 10-count pack = 10 each
bagel, english muffin: 6-count pack = 6 each
hamburger bun, hot dog bun, hot dog, burger bun: 8-count pack = 8 each
american slice: 24-count pack = 24 each
broccoli, cauliflower, cabbage: head = 1 head
lettuce, romaine, romaine lettuce, green leaf lettuce: head = 1 head
broccoli floret, green bean, pea, sweet pea, corn, edamame, mixed vegetable: 12 oz bag = 12 oz
spinach, baby spinach, arugula, spring mix, kale: 10 oz bag = 10 oz
carrot: 2 lb bag = 2 lb
celery: bunch = 10 each
green onion, scallion: bunch = 6 each
basil, cilantro, parsley, mint, dill, thyme, rosemary: bunch = 1 cup
mushroom: 8 oz pack = 8 oz
garlic: head = 12 clove
tomato, onion, potato, sweet potato, bell pepper, cucumber, zucchini, avocado, apple, banana, peach, pear, mango, lemon, lime, jalapeno, shallot, ginger, eggplant: single = 1 each
cherry tomato, grape tomato: pint = 2 cup
strawberry: 16 oz pack = 16 oz
blueberry, raspberry, blackberry: 6 oz pack = 6 oz
grape: 2 lb bag = 2 lb
almond, cashew, walnut, pecan, peanut, nut: 16 oz bag = 16 oz
chocolate chip: 12 oz bag = 12 oz
raisin: 12 oz box = 12 oz
breadcrumb, panko: 15 oz canister = 15 oz`;
const byFood=new Map();
for(const line of table.trim().split('\n')){
 const [foods,sizes]=line.split(': ');
 const value=sizes==='by the pound'?{pounds:true}:{sizes:sizes.split(', ').map(text=>{
  const [label,inside]=text.split(' = '),[,amount,unit]=inside.match(/^([\d.]+) (.+)$/);
  return {label,amount:Number(amount),unit};
 })};
 for(const food of foods.split(', '))byFood.set(food,value);
}
const spices={sizes:[{label:'spice jar',amount:24,unit:'tsp'}]};
const pinches=new Set(['tsp','tbsp','pinch']);
// Units someone buys by as they are: the amount on the list is already a number of packages.
const storeUnits=new Set(['half gallon','gallon','quart','pint','dozen','head','loaf','pack','bag','box','bottle','carton','can','jar','bunch','fillet','serving','lb','kg','l']);
const unitOf=item=>String(item.unit||'each').trim().toLowerCase();
const measured=unit=>['g','ml'].includes(ingredientMeasure(unit).unit);

function entryFor(name,unit){
 const food=tidyFood(name,unit);
 // Dried and ground herbs, extracts and powders come in small jars whatever the plant is.
 if(/\b(dried|powder|extract|seasoning|flakes|cumin|paprika|cinnamon|oregano|nutmeg|turmeric|black pepper|salt and pepper)\b/i.test(food.name)&&pinches.has(food.unit))return spices;
 return byFoodEnding(byFood,food.name)||(pinches.has(food.unit)?spices:null);
}
export function validPack(pack){
 const amount=Number(pack?.amount),unit=pack?.unit;
 return Number.isFinite(amount)&&amount>0&&amount<=100000&&ingredientUnits.includes(unit)?{amount,unit}:null;
}
const inside=(name,size)=>{const measure=foodMeasure(name,size.unit);return {unit:measure.unit,amount:size.amount*measure.factor};};
const near=(a,b)=>Math.abs(a-b)<=Math.max(a,b)*.02;

// The sizes a food is sold in, with the one this household last bought first when it isn't a usual one.
export function sizesFor(item,pack=item.pack){
 const entry=entryFor(item.name,item.unit),sizes=entry?.sizes||[],own=validPack(pack);
 if(!own||entry?.pounds)return {sizes,own:null,pounds:!!entry?.pounds};
 const usual=sizes.find(size=>{const a=inside(item.name,size),b=inside(item.name,own);return a.unit===b.unit&&near(a.amount,b.amount);});
 if(usual)return {sizes,own:usual,pounds:false};
 const bought={label:`${quantity(own.amount)}${own.unit==='each'?'-count':' '+own.unit} pack`,...own};
 return {sizes:[...sizes,bought],own:bought,pounds:false};
}
const packText=(count,size)=>/^\d/.test(size.label)?(count===1?size.label:`${count} × ${amountWithUnit(count,size.label.match(/\S+$/)[0]).replace(/^\S+\s/,size.label.replace(/\S+$/,''))}`):size.label==='single'?String(count):amountWithUnit(count,size.label);

// {text, count, size, total:{amount,unit}} for an amount on the list, or null to show it as written.
export function purchaseFor(item,pack=item.pack){
 const need=Number(item.amount),food=tidyFood(item.name,item.unit),unit=food.unit.toLowerCase();
 if(!(need>0))return null;
 const {sizes,own,pounds}=sizesFor(item,pack);
 if(pounds){
  const grams=foodMeasure(food.name,unit);
  if(grams.unit!=='g')return null;
  const amount=Math.max(1,Math.ceil(need*grams.factor/453.59237*2-.05)/2);
  return {text:amountWithUnit(amount,'lb'),count:1,size:null,total:{amount,unit:'lb'}};
 }
 if(!sizes.length||storeUnits.has(unit)&&!(unit==='lb'&&!own&&sizes[0].unit!=='lb'))return null;
 const counted=sizes.some(size=>size.unit==='each'),choices=own?[own]:sizes;
 let size,count;
 if(unit==='each'&&!counted){
  // "Milk, 1" means one of whatever it comes in; a larger number of an unmeasured thing is left alone.
  if(need!==1)return null;
  size=choices[0];count=1;
 }else if(unit==='each'&&sizes[0].label==='single')return null;
 else{
  const measure=foodMeasure(food.name,unit),wanted=need*measure.factor;
  const fitting=choices.map(choice=>({choice,...inside(food.name,choice)})).filter(choice=>choice.unit===measure.unit);
  // Nothing to compare by (a spoonful of something sold by weight): one of the smallest covers it.
  if(!fitting.length){if(!measured(unit))return null;size=choices[0];count=1;}
  else{
   const enough=fitting.find(choice=>choice.amount>=wanted*.98)||fitting.at(-1);
   size=enough.choice;count=Math.max(1,Math.ceil(wanted/enough.amount-.02));
  }
 }
 return {text:packText(count,size),count,size,total:{amount:quantity(size.amount*count),unit:size.unit}};
}

const fractions=[[.125,'⅛'],[.25,'¼'],[1/3,'⅓'],[.375,'⅜'],[.5,'½'],[.625,'⅝'],[2/3,'⅔'],[.75,'¾'],[.875,'⅞']];
function countText(value){
 const whole=Math.floor(value+.02),part=value-whole;
 if(Math.abs(part)<=.02&&whole)return String(whole);
 const fraction=fractions.find(([size])=>Math.abs(part-size)<=.02);
 return fraction?(whole||'')+fraction[1]:String(quantity(value));
}
const kitchenUnits=new Set(['cup','each','head','loaf','bunch','stick','can','jar','bottle','carton','box','bag','pack']);
// An amount in the words a cook would use: 34 tbsp is 2⅛ cups, 0.88 of a gallon is 14 cups, half an onion is ½.
export function kitchenAmount(amount,unit,{us=false}={}){
 let value=Number(amount),measure=String(unit||'each').trim();
 const name=measure.toLowerCase();
 if(['gallon','half gallon','quart','pint'].includes(name)&&Math.abs(value-Math.round(value))>.02){value*=ingredientMeasure(name).factor/ingredientMeasure('cup').factor;measure='cup';}
 else if(name==='tsp'&&value>=3){value/=3;measure='tbsp';}
 else if(us&&name==='g'||us&&name==='kg'){
  const grams=value*(name==='kg'?1000:1);
  if(grams>=28){value=grams/28.349523125;measure='oz';if(value>=16){value/=16;measure='lb';}value=Math.round(value*10)/10;}
 }else if(us&&(name==='ml'||name==='l')){const cups=value*(name==='l'?1000:1)/236.5882365;if(cups>=.25){value=Math.round(cups*4)/4;measure='cup';}}
 if(name==='tbsp'&&(value>=16||value===8||value===12)){value=Math.round(value/16*8)/8;measure='cup';}
 const text=kitchenUnits.has(measure.toLowerCase())?countText(value):String(quantity(value));
 return measure.toLowerCase()==='each'?text:text+' '+amountWithUnit(value,measure).replace(/^\S+\s/,'');
}

const isReminder=item=>Number(item.amount)===1&&!(Number(item.planAmount)>0);
// What the shopping row shows: how much to buy, and what it is for when that differs.
export function buyingText(item,pack){
 if(!(Number(item.amount)>0))return {buy:'',need:''};
 // "1 oz of trail mix" that no recipe asked for is only a reminder to buy one.
 const reminder=isReminder(item);
 const food=tidyFood(item.name,item.unit),purchase=purchaseFor(item,pack),need=kitchenAmount(item.amount,food.unit,{us:true});
 if(purchase){
  const total=inside(food.name,purchase.total),wanted=foodMeasure(food.name,food.unit);
  const exact=total.unit===wanted.unit&&near(total.amount,Number(item.amount)*wanted.factor);
  return {buy:purchase.text,need:exact||reminder?'':need};
 }
 if(reminder&&measured(food.unit)&&!storeUnits.has(food.unit.toLowerCase()))return {buy:'1',need:''};
 const whole=wholeToBuy(item.amount,food.unit);
 return whole?{buy:kitchenAmount(whole,food.unit),need}:{buy:kitchenAmount(item.amount,food.unit,{us:true}),need:''};
}

// A purchased grocery as it goes into the pantry: the whole package, in the unit already used there for the
// same food, or else one that small amounts can be taken from (a gallon becomes 16 cups).
export function stockFor(item,pantry=[]){
 const food=tidyFood(item.name,item.unit),unit=food.unit.toLowerCase();
 const same=pantry.filter(row=>sameFood(row.name,food.name)),purchase=purchaseFor(item,item.pack||same.find(row=>validPack(row.pack))?.pack);
 let amount=wholeToBuy(item.amount,unit)??(Number(item.amount)||0),measure=food.unit,packages=null,text='';
 if(purchase){({amount,unit:measure}=purchase.total);packages=purchase.size?purchase.count:null;text=purchase.text;}
 else if(['gallon','half gallon','quart','pint'].includes(unit)){text=amountWithUnit(amount,unit);packages=amount;amount*=ingredientMeasure(unit).factor/ingredientMeasure('cup').factor;measure='cup';}
 else if(unit==='dozen'){text=amountWithUnit(amount,unit);packages=amount;amount*=12;measure='each';}
 else if(unit==='loaf'&&foodMeasure(food.name,'slice').unit==='g'){text=amountWithUnit(amount,unit);packages=amount;amount*=20;measure='slice';}
 if(!text)return {name:food.name,...(isReminder(item)&&measured(unit)&&!storeUnits.has(unit)?{amount:1,unit:'each'}:{amount,unit:measure}),packages:null,text:''};
 // Only a unit small amounts come out of is worth keeping: not "0.5 gallon" or a stale gram count.
 const kept=same.find(row=>['cup','tbsp','oz','lb','slice','clove','each','stick'].includes(unitOf(row))&&foodMeasure(food.name,row.unit).unit===foodMeasure(food.name,measure).unit);
 if(kept&&unitOf(kept)!==measure){amount*=foodMeasure(food.name,measure).factor/foodMeasure(food.name,kept.unit).factor;measure=kept.unit;}
 return {name:food.name,amount:quantity(amount),unit:measure,packages,text};
}

// Buying something again: one of the packages it comes in, as a number of store units where there is one.
export function buyAgain(item){
 const {sizes,own,pounds}=sizesFor(item),size=own||sizes[0],name=tidyFood(item.name,item.unit).name;
 const pack=own?{pack:validPack(item.pack)}:{};
 if(pounds)return {name,amount:1,unit:'lb'};
 if(!own&&['can','jar','bottle','carton','box','bag','pack'].includes(unitOf(item)))return {name,amount:1,unit:item.unit};
 if(!size)return {name,amount:1,unit:measured(item.unit)?'each':item.unit||'each'};
 if(size.label==='single')return {name,amount:1,unit:'each'};
 if(ingredientUnits.includes(size.label))return {name,amount:1,unit:size.label,...pack};
 return {name,amount:size.amount,unit:size.unit,...pack};
}

// The size of package just bought, remembered on the pantry item so the next list suggests the same one.
export function packBought(name,amount,unit,packages){
 if(!(packages>0)||entryFor(name,unit)?.pounds)return null;
 const pack=validPack({amount:quantity(Number(amount)/packages),unit});
 return pack&&(measured(unit)||pack.amount>1)?pack:null;
}
export const packFor=(item,pantry)=>validPack(item.pack)||validPack(pantry.find(row=>validPack(row.pack)&&sameFood(row.name,item.name))?.pack);
