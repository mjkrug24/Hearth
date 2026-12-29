// A picture for every shopping and pantry item: your own photo when there is one, otherwise the closest
// picture for the item's name, otherwise one for its aisle.
// Pictures are from Ingredient Atlas (CC0; see images/items/LICENSE.txt).
import {escapeHTML as esc} from './calendar-model.js';
import {aisleFor} from './household-model.js';
import {normalizedFood} from './planning.js';
import {pictureNames} from './food-picture-names.js';

// Words that don't change what the food looks like in a picture.
const plainWords=new Set(`a an the of or and with your favorite choice taste to for fresh organic large small medium big extra jumbo ripe boneless skinless
 lean low fat free reduced nonfat plain sliced slice diced chopped shredded grated minced crumbled cubed peeled thinly finely packed cooked raw whole natural all
 unsalted salted pure virgin block bag box can jar bottle carton pack package bunch head heart stalk clove floret piece pint quart gallon pound lb oz cup baby kirkland`.split(/\s+/));
const oneOf=word=>{
 if(/^(leaves|loaves|halves|knives)$/.test(word))return {leaves:'leaf',loaves:'loaf',halves:'half',knives:'knife'}[word];
 if(/^(cookies|brownies|smoothies|pies|veggies|bowties|ties)$/.test(word)||/(oes)$/.test(word)&&/^(shoes|toes)$/.test(word))return word.slice(0,-1);
 if(/ies$/.test(word))return word.slice(0,-3)+'y';
 if(/(toes|goes|ches|shes|sses|xes)$/.test(word))return word.slice(0,-2);
 return /[^s]s$/.test(word)&&!/(us|is|swiss|molasses)$/.test(word)?word.slice(0,-1):word;
};
const wordsOf=text=>String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\([^)]*\)?/g,' ').replace(/\s&\s/g,' and ')
 .replace(/['’]/g,'').split(/[^a-z\d]+/).filter(Boolean).map(oneOf);
const trimmed=words=>{const kept=words.filter(word=>!plainWords.has(word));return kept.length?kept:words;};

const byName=new Map();
for(const picture of [...pictureNames].sort((a,b)=>a.length-b.length)){
 const words=wordsOf(picture);
 for(const key of [words.join(' '),trimmed(words).join(' ')])if(!byName.has(key))byName.set(key,picture);
}
// Everyday names the pictures don't use themselves.
const also=`
 american-cheese: american, american single, cheese single, american slice
 thin-sliced-cheese: cheese slice, cheese
 havarti: monterey jack, monterey jack cheese, jack cheese, white cheddar, white cheddar cheese
 colby-jack-cheese: colby jack, cojack
 mexican-blend-cheese: mexican cheese, taco cheese, cheese blend, shredded cheese
 mozzarella-cheese: string cheese, mozzarella, cheese stick, cheese curd
 parmesan-cheese: parmesan, parm
 cheddar-cheese: cheddar
 swiss-cheese: swiss
 provolone-cheese: provolone
 gouda-cheese: gouda
 feta: feta cheese
 brie: brie cheese
 ricotta: ricotta cheese
 milk: skim milk, lactose milk, dairy milk
 cream: coffee creamer, creamer, creamer coffee
 half-and-half: half half
 cream-topping-pressurized-whipped-cream: whipped cream, whip cream, cool whip, whipped topping
 egg-white: liquid egg white
 butter: margarine, butter stick
 romaine-lettuce: romaine
 iceberg-lettuce: iceberg
 spring-mix: salad mix, salad kit, caesar salad kit, chopped salad kit, salad, mixed green, garden salad, coleslaw mix, coleslaw
 bell-pepper: sweet pepper, pepper strip, orange bell pepper, orange pepper
 red-bell-pepper: red pepper, bell pepper, capsicum
 green-bell-pepper: green pepper
 yellow-bell-pepper: yellow pepper
 black-pepper: pepper, ground pepper, peppercorn
 jalapeno: jalapeno pepper
 brown-mushrooms: brown mushroom, cremini mushroom, crimini mushroom, cremini, bella mushroom, baby bella
 white-mushroom: button mushroom, mushroom
 portabella-mushroom: portobello, portobello mushroom, portabella
 green-onion: scallion
 onion: yellow onion, sweet onion, vidalia onion, white onion
 potato: russet potato, russet, gold potato, yukon gold potato, yellow potato, baking potato
 red-flesh-skin-potato: red potato
 sweet-potato: yam
 tomato: roma tomato, plum tomato, beefsteak tomato
 grape-tomato: grape tomato
 zucchini: courgette
 frozen-peas: pea, sweet pea, green pea, petite pea
 snow-pea: sugar snap pea, snap pea
 green-bean: string bean
 corn: corn cob, sweet corn
 celery: celery stick
 baby-spinach: spinach leaf
 pickled-jalapenos: pickled jalapeno
 dill-pickles: pickle, dill pickle, pickle spear, pickle chip
 orange: navel orange, mandarin, mandarin orange, cutie, halo, satsuma
 clementine: clementine
 white-florida-grapefruit: grapefruit, white grapefruit
 florida-pink-red-grapefruit: pink grapefruit, red grapefruit, ruby grapefruit
 honeycrisp-apple: gala apple, fuji apple, pink lady apple, apple slice
 red-deliciou-apple: red apple, red delicious apple
 granny-smith-apple: green apple, granny smith
 grapes: grape, red grape, black grape, concord grape
 green-grapes: green grape, white grape, cotton candy grape
 green-kiwifruit: kiwi, kiwifruit
 cantaloupe-melon: cantaloupe
 honeydew-melon: honeydew
 bartlett-pear: pear
 yellow-peach: peach
 sweet-cherry: cherry
 frozen-mixed-berries: berry, mixed berry, berry blend
 pineapple-in-juice: fruit cocktail, fruit cup, fruit salad, canned fruit, mixed fruit, canned pineapple, pineapple chunk, pineapple tidbit, canned peach
 hot-sauce: tabasco, franks red hot, cholula
 salsa: picante, pico de gallo
 ketchup: catsup
 mayonnaise: mayo, miracle whip
 yellow-mustard: mustard
 barbecue-sauce: bbq sauce, bbq
 worcestershire-sauce: worcestershire
 ranch-dressing: ranch, dressing, salad dressing
 marinara-sauce: marinara, pasta sauce, spaghetti sauce, pizza sauce
 condensed-mushroom-soup: cream mushroom, cream mushroom soup, cream chicken soup, gravy
 cream: alfredo sauce, alfredo
 cheese-sauce: queso, nacho cheese, queso dip, cheez whiz
 guacamole: guac
 commercial-hummus: hummus
 pesto-refrigerated-sauce: pesto, basil pesto
 maple-syrup: syrup, pancake syrup
 agave-nectar: agave, agave syrup
 jam: grape jam, jelly jam
 strawberry-preserves: strawberry jam, strawberry jelly
 raspberry-preserves: raspberry jam, raspberry jelly
 jelly: grape jelly
 peanut-butter: creamy peanut butter, pb, jif, skippy
 chocolate-hazelnut-spread: nutella
 pasta: noodle pasta
 vermicelli-noodles: angel hair, angel hair pasta, angel hair noodle, capellini, rice noodle, thin spaghetti
 farfalle: bowtie, bow tie, bowtie pasta, bow tie pasta, farfalle pasta
 elbow-macaroni: macaroni, macaroni noodle, mac cheese, macaroni cheese, elbow noodle
 lasagne-sheets: lasagna, lasagna noodle, lasagne, lasagna sheet
 egg-noodle: noodle
 ramen-noodles: ramen, ramen noodle soup, instant ramen, cup noodle
 brown-long-grain-rice: brown rice, long grain brown rice
 rice: white rice, jasmine rice, basmati rice, long grain rice, minute rice
 rolled-oats: oatmeal, old fashioned oat, oat
 cream-of-wheat: cream wheat
 tortilla: flour tortilla, corn tortilla, wrap, street taco tortilla
 taco-shells: taco, taco shell
 whole-wheat-bread: wheat bread
 white-bread: sandwich bread, bread loaf, loaf, texas toast, brioche bread
 bread: sourdough, artisan bread, italian bread
 baguette: french bread
 long-sandwich-roll: hoagie, hoagie bun, sub roll, hoagie roll
 dinner-roll: roll, bun, hawaiian roll, slider bun, crescent roll, biscuit
 hamburger-bun: burger bun, sandwich, hamburger, cheeseburger, brioche bun
 pita-bread: pita
 panko-breadcrumbs: panko
 breadcrumbs: bread crumb, breadcrumb
 water-crackers: cracker, saltine, ritz, rice cake, club cracker, saltine cracker
 bear-shaped-potato-snacks: goldfish, cheez it, animal cracker, teddy graham, graham cracker
 pretzel: pretzel stick, pretzel twist
 tortilla-chips: chip, potato chip, dorito, corn chip, tostito
 sweet-popcorn: popcorn
 trail-mix: mountain trail mix, snack mix
 mixed-nuts: nut
 almonds: almond
 milk-snack-cakes: granola bar, protein bar, cereal bar, energy bar, breakfast bar, snack bar, protien bar, nutrition bar, fig bar, twinkie, snack cake
 star-sprinkles: candy, fruit snack, gummy, gummy bear, gum, fruit leather, fruit roll up, skittle
 rice-cakes: marshmallow, mini marshmallow
 dark-chocolate: chocolate, candy bar, chocolate bar, m and m, kit kat, snicker, reese
 lebkuchen: cookie, brownie, oreo, gingerbread
 muesli: cereal, cheerio, corn flake, chex, breakfast cereal, raisin bran
 panettone: cake, coffee cake, pound cake
 muffin: cupcake
 choux-pastry: donut, doughnut, cream puff
 frozen-pie-crust: pie, pie crust, apple pie
 focaccia: pizza, frozen pizza, pizza roll
 crepes: burrito, quesadilla, enchilada, breakfast burrito
 pancake-mix: pancake, bisquick, waffle mix
 waffles: eggo
 vanilla-ice-cream: ice cream, gelato, sorbet, popsicle, ice cream bar
 frozen-yogurt: froyo
 yogurt: vanilla yogurt, yoghurt, pudding, gogurt
 frozen-fries: fry, french fry, tater tot, waffle fry, hash brown, sweet potato fry
 frozen-vegetables: mixed vegetable, vegetable, stir fry vegetable, frozen dinner, frozen meal, veggy, veggie
 chicken-broth-soup: soup, chicken noodle soup, canned soup, stew, vegetable soup
 chicken-broth: chicken stock, broth, stock, bone broth
 beef-broth-bouillon-canned-soup: beef broth, beef stock, bouillon, bouillon cube
 tomato-sauce: tomato soup
 canned-diced-tomatoes: diced tomato, canned tomato, stewed tomato, tomato with green chili, rotel
 beans: bean, bean mix, chili bean
 canned-kidney-beans: kidney bean, dark red kidney bean
 mature-seed-pinto-bean: pinto bean
 borlotti-bean: refried bean, baked bean, chili
 white-beans: navy bean, great northern bean
 butter-bean: lima bean
 chickpeas: garbanzo, garbanzo bean, chickpea
 lentils: lentil
 chicken-breast: chicken
 chicken-tenders: chicken strip, chicken tender, chicken tenderloin
 chicken-wing: wing, buffalo wing
 rotisserie-chicken: shredded chicken, canned chicken, pulled chicken
 sandwich-meat: deli, deli turkey, turkey deli, deli meat, lunch meat, lunchmeat, turkey slice, smoked turkey, turkey lunch meat, oven roasted turkey, deli chicken
 ham-slices: ham, deli ham, honey ham, lunch ham
 plant-based-chicken-schnitzel: chicken nugget, nugget, chicken patty, breaded chicken, popcorn chicken
 ground-beef: hamburger meat, hamburger patty, beef patty, burger, burger patty, taco meat, meatball
 ground-turkey: turkey burger
 beef-strips: beef jerky, jerky, stir fry beef
 beef-stew-meat: stew meat, beef stew meat, stew beef
 beef-steak: steak, beef, ny strip, new york strip
 beef-roast: roast, pot roast
 beef-brisket: brisket
 pork-ribs: rib, baby back rib, spare rib
 pork-shoulder: pulled pork, pork butt, carnita, pork roast
 pork-chops: pork, pork chop
 sausage: breakfast sausage, sausage link, sausage patty
 bratwurst: brat
 hot-dog: hotdog, corn dog
 pepperoni: pepperoni slice
 canned-tuna-drained: tuna, canned tuna, tuna can, tuna packet, albacore tuna, chunk light tuna
 tuna: tuna steak, ahi tuna, ahi
 salmon: salmon fillet, atlantic salmon
 frozen-fish-fillets: fish, fish fillet, white fish
 shrimp: prawn
 crab: crab meat, crab leg, imitation crab
 anchovy-paste: anchovy
 olive-oil: evoo
 vegetable-oil: oil, canola oil, cooking oil
 black-olives: olive, black olive
 salt: kosher salt, sea salt, table salt, iodized salt, salt pepper
 sugar: white sugar, granulated sugar, cane sugar, sweetener, splenda
 powdered-sugar: confectioner sugar, icing sugar, frosting, icing
 flour: all purpose flour, bread flour
 red-pepper-flakes: crushed red pepper, chili flake, red pepper flake
 cayenne-pepper: cayenne
 chili-powder: chili seasoning, chili seasoning mix
 italian-seasoning: seasoning, spice, herb
 taco-seasoning: fajita seasoning, taco seasoning packet
 cinnamon: ground cinnamon
 whole-nutmeg: nutmeg
 whole-cloves: clove
 bay-leaf: bay leaf
 cilantro: coriander
 vanilla-extract: vanilla
 yeast: active dry yeast, instant yeast
 cocoa-powder: cocoa, hot chocolate, hot cocoa, unsweetened cocoa, hot chocolate mix
 chocolate-chips: chocolate chip, semisweet chocolate chip
 coffee-beans: coffee, coffee bean
 ground-coffee: k cup, kcup, coffee pod
 black-tea: tea, tea bag, iced tea, sweet tea
 green-tea: matcha tea
 cold-brew-coffee: soda, cola, coke, diet coke, pepsi, dr pepper, root beer, pop, iced coffee
 club-soda: sprite, seltzer, la croix, hard seltzer, white claw, soda water, 7up, energy drink
 ginger-beer: ginger ale
 lemon-juice: lemonade
 orange-juice: juice, oj, gatorade, sport drink, fruit punch, kool aid, capri sun, juice box
 apple-juice: apple cider, white grape juice
 pomegranate-juice: grape juice
 water: bottled water, water bottle
 sparkling-water: mineral water
 ice: ice cube, bag ice
 red-wine: wine, cabernet, merlot, pinot noir
 white-wine: chardonnay, pinot grigio, sauvignon blanc, prosecco, champagne
 whiskey: whisky, scotch
 vodka: tequila
 toilet-paper: bath tissue, tp
 paper-towels: napkin
 tissues: kleenex, facial tissue
 dish-soap: dawn
 dishwasher-tablets: dishwasher pod, dishwasher detergent, cascade
 laundry-detergent: laundry pod, tide pod, detergent, laundry soap
 hand-soap: soap
 all-purpose-cleaner: cleaner, multi surface cleaner, windex, cleaning spray, cleaning supply
 disinfecting-wipes: wipe, clorox wipe, lysol wipe
 oxygen-bleach: bleach
 trash-bags: garbage bag, trash bag, trash liner
 sandwich-bags: ziploc, ziploc bag, ziplock bag, sandwich bag, snack bag
 plastic-wrap: saran wrap, cling wrap
 aluminum-foil: foil, tin foil
 sponges: scrubber
 toothpaste: toothpaste
 toothbrushes: toothbrush
 dental-floss: floss
 body-lotion: lotion
 pain-reliever: medicine, ibuprofen, tylenol, advil, aspirin, pill, melatonin, cough drop, cold medicine, allergy medicine
 vitamin-c: vitamin, multivitamin, supplement, fish oil
 vanilla-protein-powder: protein powder, whey protein, protein
 baby-wipes: baby wipe
 diapers: pull up
 condensed-milk: baby formula, infant formula
 light-bulbs: bulb, lightbulb
 batteries: battery, aa battery, aaa battery
 dog-food: kibble
 dog-treats: dog treat, dog chew
 cat-litter: kitty litter
 bandages: band aid
 candles: candle, birthday candle
 parchment-paper: wax paper
 cooking-spray: pam, oil spray
 applesauce: apple sauce`;
const known=new Set(pictureNames);
for(const line of also.trim().split('\n')){
 const [picture,names]=line.trim().split(': ');
 if(known.has(picture))for(const name of names.split(', '))byName.set(wordsOf(name).join(' '),picture);
}
// A name that ends in one of these is that thing, whatever flavour comes first: "peanut butter cookies".
const kinds=new Set(['cookie','brownie','cereal','soup','stew','cracker','chip','bar','pizza','cake','cupcake','pie','donut','juice','soda','candy','kit','salad','sandwich','dressing','jam','jelly','tea','coffee','wipe','soap','cleaner','detergent',
 'bag','bun','roll','muffin','bagel','tortilla','wrap','ramen','burrito','gum','vitamin','sauce','cream','popsicle','yogurt','milk','oil','vinegar','bread','sausage','broth','stock','seasoning','nugget','fry','butter','snack','spray','lemonade','oatmeal','granola','flour','powder','treat','litter','food','burger']);
const kindPictures={bar:'milk-snack-cakes',kit:'spring-mix',bag:'trash-bags',sauce:'tomato-sauce',wipe:'disinfecting-wipes',vinegar:'white-vinegar',snack:'trail-mix',spray:'all-purpose-cleaner',powder:'flour',flour:'flour',food:null,treat:null,litter:'cat-litter'};
const aislePictures={'Produce':'spring-mix','Dairy & eggs':'milk','Meat & seafood':'beef-steak','Frozen':'frozen-vegetables'};

function longest(words,least,last=false){
 for(let size=words.length;size>=least;size--)for(let start=words.length-size;start>=(last?words.length-size:0);start--){
  const found=byName.get(words.slice(start,start+size).join(' '));
  if(found)return found;
 }
 return null;
}
const chosen=new Map();
export function pictureName(name,unit,aisle){
 const cached=String(name||'')+'|'+(aisle||'');
 if(!chosen.has(cached)){
  if(chosen.size>2000)chosen.clear();
  chosen.set(cached,choose(name,unit,aisle));
 }
 return chosen.get(cached);
}
function choose(name,unit,aisle){
 const all=wordsOf(name),words=trimmed(all),end=words.at(-1);
 // "Penne pasta" and "gouda cheese" are pictured by the first word when the pair has no picture.
 const plainKind=['pasta','noodle','cheese'].includes(end);
 return byName.get(all.join(' '))||byName.get(words.join(' '))||longest(words,2,true)
  ||(kinds.has(end)&&(kindPictures[end]||byName.get(end)))||(plainKind&&longest(words.slice(0,-1),1))||longest(all,2)||longest(words,1)
  ||aislePictures[aisle||aisleFor(name,unit)]||'storage-bins';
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
 return own?`<img class="item-picture photo" src="${esc(own)}" alt="">`:`<img class="item-picture" src="/images/items/${pictureName(item.name,item.unit,item.aisle)}.webp" alt="" loading="lazy" width="40" height="40">`;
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
