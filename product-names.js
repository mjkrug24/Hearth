// A short, everyday name for a store product: "Great Value Frozen Cooked Medium Peeled & Deveined Tail-on Shrimp,
// 12 oz Bag" is Shrimp. Only the food and words that make it a different food are kept; everything else a title
// says (brand, size, how it was cut or packed) is dropped.
import {singularWord} from './nutrition.js';
import {probablyNotFood} from './food-aisles.js';

const list=text=>text.trim().split(/\s*,\s*|\s+/);
// Snacks, drinks and candy are known by their own name.
const brandNames=/\b(kit kat|sprite|coca[- ]cola|coke|pepsi|dr\.? pepper|mountain dew|mtn dew|7 ?up|fanta|gatorade|powerade|red bull|monster energy|la croix|bubly|oreos?|doritos|cheetos|fritos|pringles|takis|cheez-its?|goldfish|ritz|triscuits?|wheat thins|pirate['’]?s booty|chex mix|pop-?tarts|eggo|uncrustables|reese['’]?s|snickers|m&m['’]?s|twix|skittles|starburst|hershey['’]?s|nutella|cheerios|lucky charms|frosted flakes|froot loops|spam|velveeta|cool whip|jell-?o|kool-?aid|capri sun)(?![a-z])/i;
const brandForms=/\b(zero sugar|zero|diet|miniatures|minis)\b/i;
// Store and food brands that start a title, some of which look like food (Mt. Olive, Blue Diamond).
const brands=/^(?:ocean spray|blue diamond|red baron|wild planet|sweet baby ray['’]?s|sugar in the raw|butterball|dairypure|bar-s|land o['’]? ?frost|la coste[nñ]a|great value|marketside|freshness guaranteed|sam'?s choice|bettergoods|prima della|equate|mainstays|parent'?s choice|clear american|price first|tyson|perdue|foster farms|hormel|oscar mayer|johnsonville|jimmy dean|ball park|smithfield|kraft|heinz|hunt'?s|del monte|dole|green giant|birds eye|campbell'?s|swanson|progresso|barilla|ragu|prego|bertolli|kellogg'?s|general mills|post|quaker|nature valley|chobani|dannon|oikos|yoplait|fage|silk|horizon(?: organic)?|fairlife|land o'? ?lakes|philadelphia|daisy|tillamook|sargento|kerrygold|nature'?s own|sara lee|wonder|pepperidge farm|pillsbury|betty crocker|ben'?s original|uncle ben'?s|mahatma|goya|bush'?s|starkist|bumble bee|hellmann'?s|french'?s|jif|skippy|smucker'?s|hidden valley|old el paso|mission|simple truth|simply|tropicana|minute maid|eggland'?s best|pete and gerry'?s|vital farms|taylor farms|fresh express|earthbound farm|driscoll'?s|chiquita|bob'?s red mill|king arthur|domino|morton|mccormick|planters|blue diamond|wonderful|sun-maid|nabisco|ritz|keebler|lay'?s|tostitos|maruchan|nissin|cholula|tabasco|anderson erickson|(?:mt\.?|mount) olive|vlasic|claussen|welch'?s|charmin|bounty)\s+/i;
// Household things go by what they are.
const household=list('paper_towels,toilet_paper,facial_tissues,napkins,paper_plates,trash_bags,garbage_bags,storage_bags,sandwich_bags,freezer_bags,aluminum_foil,plastic_wrap,parchment_paper,laundry_detergent,dishwasher_detergent,dish_soap,hand_soap,bar_soap,body_wash,shampoo,conditioner,toothpaste,toothbrushes,mouthwash,floss,deodorant,sunscreen,lotion,razors,diapers,baby_wipes,disinfecting_wipes,wipes,batteries,light_bulbs,bleach,sponges,fabric_softener,dryer_sheets,air_freshener,candles,dog_food,cat_food,cat_litter,ibuprofen,acetaminophen,multivitamins,vitamins,bandages,eye_mask').map(name=>name.replace('_',' '));
const same=[[/\bbath tissue\b/i,'toilet paper'],[/\bdishwasher (?:pods?|pacs?|tabs?|tablets?)\b/i,'dishwasher detergent'],[/\blaundry (?:pods?|pacs?|soap)\b/i,'laundry detergent']];

const foods=new Set(list(`pasta farfalle penne spaghetti linguine fettuccine rotini rigatoni macaroni lasagna orzo ramen noodle bowtie slice cheese bar snack pea bean eggnog milk cream creamer yogurt kit salad soup chili orange clementine cocktail
 beef pork chicken breast thigh drumstick wing turkey ham bacon sausage salami pepperoni bologna hotdog lamb rib salsa sauce pepper bread bun roll bagel muffin tortilla wrap mix egg broccoli floret tuna salmon shrimp crab cod tilapia fish
 mushroom lettuce heart spinach kale arugula pickle apple banana onion potato tomato carrot celery cucumber avocado lemon lime grape strawberry blueberry raspberry blackberry berry melon watermelon cantaloupe pineapple mango kiwi
 peach pear plum cherry juice water coffee tea soda rice oat oatmeal cereal flour sugar butter margarine oil vinegar ketchup mustard mayonnaise mayo dressing honey syrup jam jelly chip cracker puff fry
 cookie granola nut cashew pecan walnut almond pistachio peanut seed broth stock corn garlic ginger cabbage zucchini squash cilantro parsley basil pizza dip hummus tofu chickpea lentil quinoa couscous steak chop fillet
 filet roast meatball patty burger frank candy popcorn pretzel cake pie pudding topping spread guacamole sprout asparagus cauliflower jalapeno salt cinnamon vanilla extract powder yeast relish olive
 applesauce raisin cranberry coconut waffle pancake biscuit croissant cocoa chocolate jerky smoothie lemonade seasoning crumb crouton pouch puree`));
// Words that make it a different food. The rest of a title is left out.
const kinds=new Set(list(`whole-wheat wheat grain multigrain sourdough rye brioche white brown wild jasmine basmati long-grain ground shredded crumbled grated string stuffed smoked baked refried dried roasted diced crushed hard dill sweet sour hot bbq barbecue soy teriyaki marinara alfredo pizza
 greek cottage swiss cheddar mozzarella parmesan provolone american feta gouda ricotta colby monterey jack pepperjack asiago romano brie goat blue sharp mexican italian ranch caesar romaine iceberg butterhead spring baby cherry grape roma bell chipotle chili black kidney pinto navy garbanzo cannellini green yellow red
 mandarin navel honeycrisp gala fuji granny smith russet gold yukon vidalia peanut almond oat coconut vegetable canola avocado sesame olive heavy whipping chocolate strawberry vanilla maple apple balsamic cider rice wine red-wine corn flour angel hair egg elbow trail mountain chicken beef turkey pork tenderloin loin deli lunch
 protein granola fruit graham animal tortilla potato pita sunflower pumpkin cayenne garlic onion lemon powdered self-rising all-purpose bread cake orange cranberry grapefruit tomato instant rolled steel-cut wedge tater ice frozen-dessert hamburger dog`));
const colors=new Set(list('white green yellow red brown black orange')),coloredFoods=new Set(list('onion pepper bean bread rice cabbage mushroom grape potato olive pea lentil lettuce squash vinegar tea sugar'));
const onlyBefore={almond:list('milk butter flour extract'),chocolate:list('milk chip cookie cake syrup candy pudding ice'),ground:list('beef turkey chicken pork cinnamon pepper coffee sausage lamb'),protein:list('bar shake powder pancake snack'),baby:list('dill pickle carrot spinach'),dog:list('bun'),hamburger:list('bun'),sweet:list('potato pea pickle relish corn onion tea'),hard:list('salami'),deli:list('turkey ham chicken meat'),ice:list('cream'),bread:list('crumb flour'),cake:list('mix flour'),orange:list('juice chicken'),apple:list('juice cider pie vinegar'),lemon:list('juice pepper'),fruit:list('snack cocktail cup'),smith:list('apple'),granny:list('smith apple'),
 dried:list('cranberry fruit mango cherry'),roasted:list('red pepper'),baked:list('bean'),diced:list('tomato'),crushed:list('tomato pepper'),pizza:list('sauce dough'),chili:list('powder bean sauce'),corn:list('tortilla chip dog'),flour:list('tortilla'),tomato:list('sauce paste soup juice'),onion:list('soup powder ring'),garlic:list('bread powder salt'),wine:list('vinegar'),rice:list('vinegar cake noodle krispies')};
const cheeses=[['colby jack',/\bcolby[- ]?jack\b/i],['monterey jack',/\bmonterey jack\b/i],['pepper jack',/\bpepper[- ]?jack\b/i],...list('american swiss cheddar mozzarella provolone parmesan gouda feta colby mexican').map(name=>[name,new RegExp(`\\b${name}\\b`,'i')])];
// Fresh and frozen ones keep and are stored so differently that the name says which.
const frozenFoods=new Set(list('broccoli floret spinach corn pea strawberry blueberry raspberry blackberry berry mango peach pineapple cauliflower shrimp salmon cod tilapia chicken breast thigh wing fillet'));
const counted=new Set(list('bar bun roll bagel muffin tortilla waffle pancake biscuit croissant cracker chip cookie egg pretzel noodle strawberry blueberry raspberry blackberry'));

const singular=word=>word==='swiss'||word==='hummus'||word==='asparagus'||word==='couscous'||word==='molasses'?word:word==='fries'?'fry':/(bow)?ties$/.test(word)||/cookies$/.test(word)?word.slice(0,-1):singularWord(word);
const clean=word=>word.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'');
const sentence=text=>text.charAt(0).toUpperCase()+text.slice(1);
const measure='fl\\.?\\s?oz|ounces?|oz|pounds?|lbs?|kilograms?|kg|grams?|g|milliliters?|ml|liters?|litres?|l|gallons?|gal|quarts?|qt|pints?|pt|count|ct|pack|pk|dozen|slices?|rolls?|sheets?|sticks?|loads?|pieces?|servings?|ply|pouches|cans?|bottles?|bags?|inch(?:es)?';
const amounts=new RegExp(`\\b\\d+(?:\\.\\d+)?(?:\\s*[-–]\\s*\\d+(?:\\.\\d+)?)?\\s*-?\\s*(?:(?:mega|double|family|jumbo|super|xl)\\s+)*(?:${measure})\\b|\\bpack of\\s*\\d+|\\([^)]*\\)?|\\b\\d+(?:\\.\\d+)?\\s*%`,'gi');
const claims=/\b(?:no|zero|low|less|reduced|lower|free of) (?:added )?(?:sugar|salt|sodium|fat|calories?|pulp)(?: added)?\b|\b(?:sugar|gluten|caffeine|dairy|fat|cage|lactose|nut)[- ]free\b|\bgrass[- ]fed\b|\bmade with [a-z ]+|\bready to eat\b|\bstyle\b|\bsweet cream(?= (?:unsalted |salted )?butter)/gi;

export function productName(title){
 let text=String(title||'').replace(/[®™©]/g,'').replace(/&amp;/g,'&').replace(/^\s*\([^)]*\)\s*/,'').trim();
 const brand=text.match(brandNames);
 if(brand){const form=text.slice(brand.index).match(brandForms)?.[0]||'';return sentence(brand[0])+(form?' '+(/^zero/i.test(form)?'Zero':form.toLowerCase()):'');}
 for(const [from,to] of same)if(from.test(text)&&probablyNotFood(text))return sentence(to);
 if(probablyNotFood(text)){
  const words=' '+text.toLowerCase().replace(/[^a-z]+/g,' ')+' ',found=household.map(name=>[words.search(new RegExp(` ${name.replace(/s$/,'s?')} `)),name]).filter(([at])=>at>=0).sort((a,b)=>a[0]-b[0]||b[1].length-a[1].length)[0];
  if(found)return sentence(found[1]);
  return sentence(text.replace(amounts,' ').split(/,| - | – /)[0].replace(/\s+/g,' ').trim().split(' ').slice(0,4).join(' ').toLowerCase());
 }
 if(/\b(?:toddler|baby)\b.*\b(?:pouch|puree)/i.test(text))return 'Baby food pouches';
 for(let cut=text.replace(brands,'');cut!==text;cut=text.replace(brands,''))text=cut;
 text=text.replace(/\bfrench fried potatoes\b/gi,'french fries').replace(/\bhot dogs?\b(?! bun)/gi,'hotdogs').replace(/\bpepper jack\b/gi,'pepperjack').replace(/\bhalf (?:&|and) half\b/gi,'halfandhalf').replace(/\bwhole (wheat|grain)\b/gi,'whole-$1').replace(claims,' ').replace(amounts,' ');
 if(/\bhalfandhalf\b/.test(text))return 'Half and half';
 const parts=text.split(/,| - | – /).map(part=>part.trim().split(/\s+(?:in|with|for)\s+/i)[0].split(/[\s/]+/).map(clean).filter(Boolean)).filter(words=>words.length);
 // "Peanut, Almond & Chocolate Bars" lists flavors; peanuts are the food.
 const isFood=word=>foods.has(singular(word))&&!/^(peanut|almond|cashew)$/.test(word);
 const part=parts.find(words=>isFood(words.at(-1)))||parts.find(words=>words.some(isFood));
 if(!part){const words=(parts[0]||[]).slice(0,4);return sentence(words.join(' ')||String(title||'').trim());}
 let at=part.length-1;while(!isFood(part[at]))at--;
 // "Cheese slices" are cheese, and "chicken breast" is one food.
 if(singular(part[at])==='slice'&&part.slice(0,at).some(word=>word==='cheese'))at=part.lastIndexOf('cheese',at);
 const head=singular(part[at]),kept=[part[at]];
 for(let index=at-1;index>=0&&kept.length<4;index--){
  const word=part[index],base=singular(word),next=singular(kept[0]);
  if(kept.some(other=>singular(other)===base))continue;
  if(colors.has(base)&&!coloredFoods.has(head)&&base!=='orange')continue;
  if(onlyBefore[base]&&!onlyBefore[base].includes(next)&&!onlyBefore[base].includes(head))continue;
  if(base==='protein'&&!onlyBefore.protein.includes(next)||!foods.has(base)&&!kinds.has(base))continue;
  // One word is enough to tell most foods apart; only words that go together make a longer name.
  kept.unshift(word);
 }
 if(head==='cheese'||head==='slice'){
  const type=cheeses.find(([,pattern])=>pattern.test(title))?.[0];
  if(type&&head==='cheese'){const form=/\bshredded\b/i.test(title)?'shredded ':'',sharp=type==='cheddar'&&/\bsharp\b/i.test(title)?'sharp ':'';return sentence(form+sharp+type+' cheese');}
 }
 if(/\bfrozen\b/i.test(title)&&frozenFoods.has(head)&&kept[0]!=='frozen')kept.unshift('frozen');
 if(head==='butter'&&kept.every(word=>['butter','cream','sweet'].includes(word)))return 'Butter';
 if(counted.has(singular(kept.at(-1)))&&singular(kept.at(-1))===kept.at(-1))kept[kept.length-1]=kept.at(-1).replace(/y$/,'ie')+'s';
 return sentence(kept.join(' ').replace('whole-','whole ').replace('pepperjack','pepper jack').replace('hotdogs','hot dogs').replace(/^fries$/,'french fries'));
}
