// A picture for every shopping and pantry item: your own photo when there is one, otherwise an
// illustration chosen from the item's name, otherwise one for its aisle.
// Illustrations are Microsoft's Fluent Emoji (MIT; see images/food/LICENSE.txt).
import {escapeHTML as esc} from './calendar-model.js';
import {aisleFor} from './household-model.js';
import {normalizedFood} from './planning.js';

// First match wins, so foods that borrow another food's word come before it: peanut butter before
// butter, tomato sauce before tomato, apple juice before apple.
const rules=[
 ['dog','dog (food|treat)s?|kibble|puppy'],['cat','cat (food|treat|litter)s?|kitty litter'],
 ['baby-bottle','(baby|infant) (food|formula)|formula|diapers?'],
 ['toilet-paper','toilet paper|paper towels?|tissues?|napkins?|bath tissue'],
 ['soap','(dish|hand|laundry|bar|body) (soap|wash|detergent|pods?)|soap|detergent|bleach|cleaner|cleaning|wipes'],
 ['sponge','sponges?|scrubbers?'],['lotion','shampoo|conditioner|lotion|sunscreen'],['toothbrush','toothbrush(es)?|toothpaste|floss|mouthwash'],
 ['battery','batter(y|ies)'],['bulb','light ?bulbs?'],['pill','vitamins?|medicine|ibuprofen|tylenol|advil|aspirin|pills?'],
 ['cheese','(american|provolone|swiss|cheese) slices?'],['nuts','trail mix|mixed nuts'],['chocolate','(protein|granola|energy|cereal|candy) bars?'],['candy','fruit (snacks?|leather)'],['milk','egg ?nog'],['grapes','fruit (cocktail|cups?|salad)'],['salad','(caesar|salad) (salad )?kits?'],['pasta','bow ?ties?|farfalle|angel hair|cavatappi|fusilli|rotini|ziti'],
 ['peanuts','peanuts?|peanut butter'],['nuts','almond butter|(?<!coco)nuts?|almonds?(?! milk)|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?'],
 ['ice-cream','ice cream|gelato|sorbet|frozen yogurt|popsicles?'],
 ['popcorn','popcorn'],['pretzel','pretzels?|crackers?'],['fries','fries|tater tots|hash browns?|(potato|tortilla|corn) chips|chips(?=$)'],
 ['chocolate','chocolate(?! milk)|cocoa|brownies?'],['cookie','cookies?|biscuits?|graham'],['candy','cand(y|ies)|gummy|gummies|gum|marshmallows?'],
 ['cupcake','cupcakes?|muffins?|frosting'],['cake','cakes?(?! flour)|cheesecake'],['pie','pies?'],['donut','do(ugh)?nuts?'],
 ['juice','juices?|lemonade|kool-?aid|capri sun'],['soda','sodas?|cola|coke|pepsi|sprite|pop|ginger ale|seltzer|energy drinks?|gatorade'],
 ['beer','beers?|cider(?! vinegar)|hard seltzer'],['wine','wines?(?! vinegar)|prosecco|champagne'],['whiskey','whiske?y|bourbon|vodka|rum|gin|tequila'],
 ['coffee','coffee|espresso|k-?cups?|creamer'],['tea','teas?|matcha'],['water','(bottled |sparkling )?water'],['ice','ice(?= cubes?|$)'],
 ['olive','olives?|olive oil'],['oil','oils?|cooking spray'],
 ['pasta','spaghetti sauce|marinara|pasta sauce|alfredo'],
 ['can','(tomato|enchilada|pizza) (sauce|paste|puree)|(canned|diced|crushed|stewed) (tomato|tomatoes)|passata|canned'],
 ['soup','soups?|stews?|broth|stock|bouillon|chili(?! powder| flakes)'],
 ['jar','vinegar|mustard|mayo(nnaise)?|ketchup|catsup|relish|salsa|(soy|hot|bbq|barbecue|fish|worcestershire|teriyaki) sauce|sauce|jam|jelly|preserves|pickles?|capers|syrup|pesto|hummus|tahini|dressing|vanilla|sriracha|dip'],
 ['honey','honey|agave'],
 ['coconut','coconuts?'],['milk','milks?|half (and|&) half|(heavy|whipping|light) cream|whipped cream|cream(?! cheese| of)|kefir|buttermilk'],
 ['bowl','yogh?urts?|cereal|oats?|oatmeal|granola|cheerios|pudding'],
 ['bean','(black|pinto|kidney|white|navy|butter|cannellini|garbanzo|refried|lima|baked) beans?|(?<!green )beans(?=$)|chickpeas?|lentils?'],
 ['cheese','cheeses?|cheddar|mozzarella|parmesan|feta|gouda|provolone|ricotta|brie|queso'],
 ['butter','butter|margarine|ghee|lard|shortening'],['eggplant','eggplants?|aubergines?'],['egg','eggs?'],
 ['pizza','pizzas?'],['taco','tacos?'],['burrito','burritos?|quesadillas?'],['hamburger','(ham)?burgers?|(ham)?burger buns?|slider'],
 ['hot-dog','hot ?dogs?|sausages?|bratwurst|brats?|kielbasa|chorizo|pepperoni|salami'],['sandwich','sandwich(es)?|deli meat|lunch meat|subs?'],
 ['flatbread','tortillas?|wraps?|pitas?|naan|flatbreads?'],['bagel','bagels?'],['croissant','croissants?|pastr(y|ies)|crescent rolls?'],
 ['baguette','baguettes?|french bread|sourdough|ciabatta|breadcrumbs|rolls?|buns?'],['waffle','waffles?'],['pancakes','pancakes?|bisquick'],['bread','bread|toast|loaf|loaves'],
 ['bacon','bacon|pancetta|prosciutto'],['chicken','chicken|turkey|wings?|drumsticks?|duck'],
 ['meat','ribs?|ham|pork|lamb|carnitas'],['steak','beef|steaks?|brisket|roast|sirloin|veal|venison|meatballs?|mince'],
 ['shrimp','shrimps?|prawns?'],['crab','crab'],['lobster','lobster'],['fish','fish|salmon|tuna|cod|tilapia|halibut|trout|sardines?|anchov(y|ies)|walleye|catfish'],
 ['ramen','ramen|(rice|egg|udon|soba) noodles?|noodles?|pho'],['pasta','pasta|spaghetti|macaroni|penne|linguine|fettuccine|lasagna|rigatoni|orzo|mac (and|&) cheese|ravioli|tortellini'],
 ['rice','rice|quinoa|couscous|risotto'],
 ['wheat','flour|corn ?starch|cornmeal|yeast|baking (powder|soda)|bran|barley|wheat'],
 ['garlic','garlic'],['hot-pepper','(red pepper|chili|chilli) (flakes|powder)|jalape[nñ]os?|serranos?|habaneros?|chil(l)?i(es)?|cayenne|poblanos?'],
 ['salt','salt|(black|white|ground) pepper|peppercorns?|(?<!(?:bell|red|green|yellow|orange|sweet) )pepper(?=$)|season(ing|ings)|spices?|cumin|paprika|cinnamon|nutmeg|turmeric|curry|oregano|sugar|sweetener|stevia'],
 ['bell-pepper','bell peppers?|(red|green|yellow|orange|sweet) peppers?|peppers|capsicums?'],
 ['carrot','carrots?'],['broccoli','broccoli|broccolini'],['cucumber','cucumbers?|zucchinis?|courgettes?'],['tomato','tomato(es)?'],
 ['sweet-potato','sweet potato(es)?|yams?'],['potato','potato(es)?|russets?'],['onion','onions?|shallots?'],['corn','corn'],
 ['mushroom','mushrooms?|portobellos?|shiitakes?'],['avocado','avocados?|guacamole'],['peas','peas?|green beans?|edamame|snap peas?'],['ginger','ginger'],
 ['salad','salad'],['herb','cilantro|parsley|basil|mint|dill|thyme|rosemary|sage|chives?|bay lea(f|ves)|herbs?'],
 ['greens','lettuce|spinach|kale|cabbage|romaine|arugula|celery|bok choy|chard|collards?|leeks?|scallions?|brussels? sprouts?|cauliflower|asparagus|greens|artichokes?'],
 ['apple','apples?|applesauce'],['banana','bananas?|plantains?'],['orange','oranges?|clementines?|mandarins?|tangerines?|grapefruits?|cuties'],['lime','limes?'],['lemon','lemons?'],
 ['grapes','grapes?|raisins?'],['strawberry','strawberr(y|ies)|raspberr(y|ies)'],['blueberries','blueberr(y|ies)|blackberr(y|ies)|berr(y|ies)'],
 ['watermelon','watermelons?'],['melon','melons?|cantaloupes?|honeydew'],['pineapple','pineapples?'],['mango','mangos?|mangoes|papayas?'],
 ['peach','peach(es)?|nectarines?|apricots?'],['pear','pears?'],['cherries','cherr(y|ies)|cranberr(y|ies)'],['kiwi','kiwis?']
].map(([picture,words])=>[picture,new RegExp(`(?<![\\p{L}-])(?:${words})(?![\\p{L}])`,'iu')]);
const aislePictures={'Produce':'greens','Dairy & eggs':'milk','Meat & seafood':'steak','Frozen':'ice'};

export function pictureName(name,unit,aisle){
 const text=String(name||'').toLowerCase().replace(/\s+/g,' ').trim();
 return rules.find(([,pattern])=>pattern.test(text))?.[0]||aislePictures[aisle||aisleFor(name,unit)]||'bag';
}

// Photos are small data URLs saved with the item; anything else is ignored.
export const isItemPhoto=value=>typeof value==='string'&&value.length<=photoLimit&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
export const photoLimit=24000;

// One photo covers a food wherever it appears: "Milk" on the list uses the photo saved on "Milk" in the pantry.
export function photosByFood(items){
 const photos=new Map();
 for(const item of items)if(isItemPhoto(item.picture)&&!photos.has(normalizedFood(item.name)))photos.set(normalizedFood(item.name),item.picture);
 return photos;
}
export function itemPicture(item,photos=new Map()){
 const own=isItemPhoto(item.picture)?item.picture:photos.get(normalizedFood(item.name));
 return own?`<img class="item-picture photo" src="${esc(own)}" alt="">`:`<img class="item-picture" src="/images/food/${pictureName(item.name,item.unit,item.aisle)}.webp" alt="" loading="lazy" width="40" height="40">`;
}

// Square, centred and small, so photos sync quickly and dozens fit in device storage.
export async function shrinkPhoto(file){
 if(!file?.type?.startsWith('image/'))throw Error('That file is not a picture. Choose a photo.');
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error('That photo could not be read. Try a JPEG or PNG.');});
 const side=Math.min(bitmap.width,bitmap.height),canvas=document.createElement('canvas');
 try{
  for(const [size,quality] of [[240,.8],[200,.7],[160,.6],[120,.5],[96,.4]]){
   canvas.width=canvas.height=size;
   const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,size,size);
   context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,size,size);
   const image=canvas.toDataURL('image/jpeg',quality);
   if(isItemPhoto(image))return image;
  }
 }finally{bitmap.close?.();}
 throw Error('That photo could not be made small enough. Try another.');
}
