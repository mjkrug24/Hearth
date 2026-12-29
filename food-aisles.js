// Which category a grocery or pantry item belongs to. Shopping and Pantry both group by it.
import {normalizedFood} from './planning.js';

export const dryGoods='Dry goods',otherAisle='Other';
export const aisles=['Produce','Dairy & eggs','Meat & seafood','Frozen',dryGoods,otherAisle];

// Things a grocery order often includes that aren't food.
const household=/\b(?:paper towels?|toilet paper|bath tissue|tissues?|napkins?|(?:paper|plastic|foam) (?:plates?|cups?|bowls?)|plastic (?:forks?|spoons?|knives|utensils|cutlery)|(?:trash|garbage|kitchen|storage|sandwich|freezer|zipper|ziploc|zip ?lock|lunch|vacuum) bags?|ziploc|aluminum foil|foil|plastic wrap|cling wrap|parchment|wax paper|coffee filters?|(?:water|air|furnace|hvac|fridge) filters?|toothpicks?|detergent|dishwasher|soap|body wash|shampoo|conditioner|toothpaste|toothbrush(?:es)?|mouthwash|floss|deodorant|lotion|sunscreen|razors?|shaving|tampons?|diapers?|wipes?|batter(?:y|ies)|light ?bulbs?|cleaner|cleaning|disinfect\w*|bleach|sponges?|scrubbers?|laundry|fabric softener|softener salt|dryer sheets?|lysol|clorox|windex|swiffer|febreze|air freshener|candles?|(?:dog|cat|bird) (?:food|treats?|seed)|cat litter|litter|pet food|ibuprofen|acetaminophen|tylenol|advil|medicine|vitamins|multivitamins?|vitamin \w+ (?:tablets|capsules|softgels|gummies)|bandages?|band-?aids?|cotton (?:swabs?|balls?)|q-?tips?|makeup|(?:eye|face|sheet) masks?|nail polish|(?:greeting|birthday|gift) cards?|wrapping paper|gift wrap|(?:packing|duct|scotch) tape)\b/i;
export const probablyNotFood=title=>household.test(String(title||''));

// Shelf foods that share a word with fresh ones: peanut butter, black pepper, chicken broth.
const shelfStable=/\b(peanut|almond|cashew|nut) butter\b|\bblack pepper\b|\bpepper flakes\b|\bbroth\b|\bstock\b|\bsauce\b|\bpowder\b|\bcanned\b|\bdried\b|\bpaste\b|\bcoconut milk\b|\bbouillon\b/;
export const keepsOnShelf=name=>shelfStable.test(name);
const rules=[
 ['Frozen',/\bfrozen\b|\bice cream\b|\bpopsicles?\b|\bsherbet\b|\bsorbet\b/],
 [dryGoods,shelfStable],
 ['Dairy & eggs',/\bcreamer\b|\beggnog\b/],
 // Packaged foods named after what they are made with: fruit snacks, egg noodles, potato chips.
 [dryGoods,/\b(soups?|noodles?|ramen|pasta|juice|chips?|crackers?|cereal|jam|jelly|jell-?o|candy|cookies?|snacks?|bars?|cocktail|pickles?|dressing|seasoning|salt|applesauce|crumbs?|croutons?|breads?|bagels?|buns?|rolls?|tortillas?|muffins?|cakes?|pies?|jerky|pudding|syrup|vinegar|oil|extract|gum|granola|popcorn|pretzels?|spices?|soda|coffee|tea|pesto|flour|starch|cornstarch|flakes|rice|oats?|oatmeal|ground (ginger|mustard|cinnamon))\b|\b(trail|cake|pancake|baking|snack|drink|nut) mix\b/],
 ['Produce',/\beggplants?\b|\blettuce\b|\bspring mix\b|\bsalad kits?\b/],
 ['Dairy & eggs',/\bmilk\b|\bbuttermilk\b|\bhalf and half\b|\bcheese\b|\byogurt\b|\bkefir\b|\bbutter\b|\bmargarine\b|\begg\b|\bcream\b|\bamerican slices?\b|\b(mozzarella|parmesan|cheddar|feta|provolone|ricotta|gouda|swiss|colby|brie)\b/],
 ['Meat & seafood',/\bchicken\b|\bbeef\b|\bsalmon\b|\bfish\b|\bturkey\b|\bpork\b|\bshrimp\b|\bbacon\b|\bsausages?\b|\bham\b|\bsteaks?\b|\bcod\b|\btilapia\b|\b(lamb|veal|brisket|ribs|crab|lobster|scallops?|meatballs?|pepperoni|salami|prosciutto|chorizo|bratwursts?|brats|hot dogs?|burgers?|hamburgers?)\b/],
 ['Produce',/tomato|potato|broccoli|spinach|carrot|onion|fruit|banana|lemon|lime|cucumber|avocado|pepper|garlic|lettuce|kale|apple|berr(y|ies)|mushroom|celery|zucchini|cabbage|ginger|cilantro|parsley|basil|squash|herb|\b(oranges?|clementines?|mandarins?|grapes?|pears?|peach(es)?|plums?|nectarines?|apricots?|cherr(y|ies)|mango(es|s)?|melons?|cantaloupes?|kiwis?|corn|asparagus|cauliflower|radish(es)?|beets?|salad|greens|arugula|sprouts?|green beans?|leeks?|scallions?|shallots?|jalape(n|ñ)os?|artichokes?|okra|turnips?|mint|dill|rosemary|thyme|chives)\b/],
];

export function aisleFor(name,unit){
 const n=normalizedFood(name),sold=String(unit||'').toLowerCase();
 if(probablyNotFood(n))return otherAisle;
 if(['can','bottle'].includes(sold)&&!/\bmilk\b|\bcream\b/.test(n))return dryGoods;
 // Mandarin oranges by weight are the canned or cupped kind.
 if(sold==='oz'&&/\bmandarin oranges?\b/.test(n))return dryGoods;
 return rules.find(([,pattern])=>pattern.test(n))?.[0]||dryGoods;
}
// An item's own category when someone chose one. "Pantry & other" was split into Dry goods and Other, and shelf
// foods once filed under Produce by name (fruit cocktail, salt and pepper) follow the rules above.
export function aisleOf(item){
 const saved=String(item?.aisle||'').trim(),usual=aisleFor(item?.name,item?.unit);
 if(!saved||saved==='Pantry & other'||saved==='Produce'&&usual===dryGoods)return usual;
 return saved;
}
// By name, with Other at the end.
export const byAisle=(a,b)=>Number(a===otherAisle)-Number(b===otherAisle)||a.localeCompare(b);
export function groupByAisle(items){
 const groups=new Map();
 for(const item of items){const aisle=aisleOf(item);groups.set(aisle,[...(groups.get(aisle)||[]),item]);}
 return [...groups].sort(([a],[b])=>byAisle(a,b));
}
