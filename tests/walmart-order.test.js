import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWalmartOrder,packageSize,pantryNameFor,matchName,probablyNotFood} from '../walmart-order.js';

// Copied from an order's page on walmart.com: each product is a block ending at Add to cart.
const orderPage=`Approved substitution

Barilla Classic Non-GMO, Kosher Certified Farfalle Pasta, 16 oz
Multipack Quantity: 1
Qty 1
$1.88

Add to cart
Review item
Approved substitution

Great Value Peanut, Almond & Dark Chocolate Protein Chewy Granola Bars, 7 oz, 5 Count
Qty 2
$5.88
$2.94 ea

Add to cart
Review item
58 shopped

Charmin Toilet Paper Ultra Strong, 12 Mega XL Rolls, 2-ply Bath Tissue
Number of Rolls: 12
Qty 1
$3.60 from savings
$17.96
Was $21.56
$21.56

Add to cart
Review item

Cholula Kosher Original Hot Sauce Bottle, 5.0 fl oz
Multipack Quantity: 1
79.4¢/fl oz
Qty 1
$3.97

Add to cart
Review item

Great Value Whole Vitamin D Milk, Gallon
2.3¢/fl oz
Qty 1
$0.48 from savings
$3.00
Was $3.48
$3.48

Add to cart
Review item

Maruchan Ramen Noodle Soup, Chicken Flavor Instant Noodles, 3 oz, pack of 12
Flavor: Chicken
Multipack Quantity: 12
9.9¢/oz
Qty 1
$3.58

Add to cart
Review item

Sara Lee 100% Whole Wheat Bread, 20 oz
17.9¢/oz
Qty 2
$7.14
$3.57 ea

Add to cart
Review item

Great Value Large White Eggs 36 Count
8.1¢/oz
Qty 2
$11.64
$5.82 ea

Add to cart
Review item

Great Value Chunk Light Tuna in Water, 5 oz, 4 Pack
Multipack Quantity: 1
19.2¢/oz
Qty 6
$23.04
$3.84 ea

Add to cart
Review item

Freshness Guaranteed Boneless, Skinless Chicken Breasts, 3.0 - 7.3 lb Tray
$2.23/lb
Qty 1
Ordered price $11.15
$1.70 from savings
$10.97
Was $12.67
$12.67

Add to cart
Review item

(3 pack) Mt. Olive Kosher Baby Dill Pickles, 24 fl oz Jar
Multipack Quantity: 3
12.4¢/fl oz
Qty 1
$8.94
Review item
5 weight adjusted

Fresh Honeycrisp Apple, Each
$1.98/lb
Qty 4
Final weight 2.1 lbs
$4.18

Add to cart
Review item`;

test('An order copied from its Walmart page lists each product with its amount',()=>{
 assert.deepEqual(parseWalmartOrder(orderPage).map(item=>[pantryNameFor(item.title),item.count,item.amount,item.unit]),[
  ['Farfalle pasta',1,16,'oz'],
  ['Granola bars',2,10,'each'],
  ['Toilet paper',1,1,'each'],
  ['Hot sauce',1,10,'tbsp'],
  ['Milk',1,16,'cup'],
  ['Ramen noodle soup',1,12,'each'],
  ['Whole wheat bread',2,2,'loaf'],
  ['Eggs',2,72,'each'],
  ['Tuna',6,24,'each'],
  // Price paid over the price per pound, for a tray sold by weight range.
  ['Chicken breasts',1,4.9,'lb'],
  ['Baby dill pickles',1,3,'each'],
  ['Honeycrisp apple',4,4,'each'],
 ]);
});

// Copied from the order's invoice: one line per product, after the order and buyer details.
const invoice=`Invoice
Dec 07, 2026 order
Order# 1000000-00000000
Buyer
Pat Example
1 Main St, Anytown, IA 50000
Barilla Classic Non-GMO, Kosher Certified Farfalle Pasta, 16 oz 4 substituted Qty 1 $1.88
Kraft Singles American Slices, 24 Count Pack 4 substituted Qty 1 $4.68
Maruchan Ramen Noodle Soup, Chicken FlavorInstant Noodles, 3 oz, pack of12 58 shopped Qty 1 $3.98
Great Value Penne Pasta,16 oz 58 shopped Qty 1 $1.36
Marketside Caesar Salad Kit, 14.55 oz Bag (Fresh) 58 shopped Qty 3 $10.74
73% Lean / 27% Fat Ground Beef,1 lb Roll, Fresh, All Natural* 58 shopped Qty 4 $25.76
Freshness Guaranteed Boneless, Skinless Chicken Breasts, 3.0 - 7.3 lb Tray 58 shopped Qty 1 $12.67
Fresh Whole Yellow Onion, Each 5 weight adjusted Qty 1 $0.77
Subtotal $234.17
Savings -$12.63
$221.54
Free delivery from store $9.95 $0
Taxes $1.65
Driver tip
(charged separately after delivery)
$2.00
Total $225.19`;

test('An invoice lists the same products and leaves out the order and buyer details',()=>{
 const items=parseWalmartOrder(invoice);
 assert.deepEqual(items.map(item=>[item.title,item.count,item.amount,item.unit]),[
  ['Barilla Classic Non-GMO, Kosher Certified Farfalle Pasta, 16 oz',1,16,'oz'],
  ['Kraft Singles American Slices, 24 Count Pack',1,24,'each'],
  ['Maruchan Ramen Noodle Soup, Chicken FlavorInstant Noodles, 3 oz, pack of12',1,12,'each'],
  ['Great Value Penne Pasta,16 oz',1,16,'oz'],
  ['Marketside Caesar Salad Kit, 14.55 oz Bag (Fresh)',3,3,'each'],
  ['73% Lean / 27% Fat Ground Beef,1 lb Roll, Fresh, All Natural*',4,4,'lb'],
  // No price per pound on the invoice, so the middle of the range.
  ['Freshness Guaranteed Boneless, Skinless Chicken Breasts, 3.0 - 7.3 lb Tray',1,5.2,'lb'],
  ['Fresh Whole Yellow Onion, Each',1,1,'each'],
 ]);
 assert.equal(JSON.stringify(items).includes('Pat Example'),false);
});

test('Columns copied as separate lines or tabs read the same as one line',()=>{
 const expected=[['Great Value Penne Pasta, 16 oz',1,16,'oz'],['Fresh Green Bell Pepper, Each',2,2,'each']];
 const read=text=>parseWalmartOrder(text).map(item=>[item.title,item.count,item.amount,item.unit]);
 assert.deepEqual(read('Great Value Penne Pasta, 16 oz\t58 shopped\tQty 1\t$1.36\nFresh Green Bell Pepper, Each\t58 shopped\tQty 2\t$1.72'),expected);
 assert.deepEqual(read('Great Value Penne Pasta, 16 oz\n58 shopped\nQty 1\n$1.36\nFresh Green Bell Pepper, Each\n58 shopped\nQty 2\n$1.72'),expected);
});

test('Text without products gives an empty list',()=>{
 assert.deepEqual(parseWalmartOrder('Thanks for your order!\nDelivered Dec 10\nSubtotal\n$12.00'),[]);
 assert.deepEqual(parseWalmartOrder(''),[]);
});

test('Package sizes convert to units recipes use',()=>{
 assert.deepEqual(packageSize('Orange Juice, 52 fl oz'),{amount:6.5,unit:'cup'});
 assert.deepEqual(packageSize('Hot Sauce, 5.0 fl oz'),{amount:10,unit:'tbsp'});
 assert.deepEqual(packageSize('Classic Eggnog, 1 Quart'),{amount:4,unit:'cup'});
 assert.deepEqual(packageSize('Whole Milk, Half Gallon'),{amount:8,unit:'cup'});
 assert.deepEqual(packageSize('Jasmine Rice, 5 lb Bag'),{amount:5,unit:'lb'});
 assert.deepEqual(packageSize('Chicken Breasts, 3.0 - 7.3 lb Tray'),{amount:3,unit:'lb',high:7.3});
 assert.equal(packageSize('Fresh Banana, Each'),null);
});

test('Pantry names name the food, or a food name already in use when it is the same food',()=>{
 const name=title=>pantryNameFor(title);
 assert.equal(name('Great Value Greek Plain Nonfat Yogurt, 32 oz Tub'),'Greek yogurt');
 assert.equal(name('Great Value Colby & Monterey Jack Block Cheese, 8 oz Chunk'),'Monterey jack cheese');
 assert.equal(name('Great Value 4% Milkfat Minimum Small Curd Cottage Cheese, 24 oz'),'Cottage cheese');
 assert.equal(name('Great Value Thick and Chunky Salsa Mild, 16 oz'),'Salsa');
 assert.equal(name('Great Value Fruit Cocktail in Juice, 15 oz'),'Fruit cocktail');
 assert.equal(name("Welch's Fruit Snacks, Mixed Fruit, Soft Kids Snacks, 0.8 oz, 10 Count"),'Fruit snacks');
 assert.equal(name('Mission Super Soft Flour Tortillas, Soft Taco Size, 10 Count'),'Flour tortillas');
 assert.equal(name('Anderson Erickson Whole Chocolate Milk, Gallon'),'Chocolate milk');
 const known=['eggs','milk','onion','bell pepper','chicken breast'];
 assert.equal(pantryNameFor('Great Value Large White Eggs 36 Count',known),'Eggs');
 assert.equal(pantryNameFor('Fresh Whole Yellow Onion, Each',known),'Onion');
 assert.equal(pantryNameFor('Fresh Green Bell Pepper, Each',known),'Bell pepper');
 assert.equal(pantryNameFor('Freshness Guaranteed Boneless, Skinless Chicken Breasts, 3.0 - 7.3 lb Tray',known),'Chicken breast');
 // A different food that ends with a known name keeps its own name.
 assert.equal(pantryNameFor('Anderson Erickson Whole Chocolate Milk, Gallon',known),'Chocolate milk');
 assert.equal(pantryNameFor('Swanson Chicken Broth, 32 oz',['chicken']),'Chicken broth');
});

test('Groceries match strictly the same food, or leniently a food they name',()=>{
 assert.equal(matchName('Eggs',['eggs','egg noodles']),'eggs');
 assert.equal(matchName('Whole wheat bread',['bread']),null);
 assert.equal(matchName('Whole wheat bread',['bread'],true),'bread');
 assert.equal(matchName('Chocolate milk',['milk']),null);
 assert.equal(matchName('Egg noodles',['eggs'],true),null);
});

test('Household goods are recognized as not food',()=>{
 assert.equal(probablyNotFood('Charmin Toilet Paper Ultra Strong, 12 Mega XL Rolls, 2-ply Bath Tissue'),true);
 assert.equal(probablyNotFood('Tide Liquid Laundry Detergent, 92 fl oz'),true);
 assert.equal(probablyNotFood('Great Value Whole Vitamin D Milk, Gallon'),false);
 assert.equal(probablyNotFood('Great Value Large White Eggs 36 Count'),false);
});

// Titles from a real order, with the names a person would write.
test('Product titles become short everyday names',()=>{
 for(const [title,name] of [
  ['Great Value Frozen Cooked Medium Peeled & Deveined Tail-on Shrimp, 12 oz Bag (41-60 Count per lb)','Frozen shrimp'],
  ['Great Value No Sugar Added Canned Sliced Pears, 14.5 oz','Pears'],
  ['Great Value Chewy Protein Bar, Peanut Butter & Dark Chocolate, 7 oz, 5 Count','Protein bars'],
  ['Great Value Deli Style Sliced Swiss Cheese 8oz 12 Slices Plastic Packaging','Swiss cheese'],
  ['Kraft Singles Cheese Slices, for Sandwiches, Burgers and Easy Meal Prep, American, Made with Real Dairy, 16 Slices','American cheese'],
  ['Great Value Sharp Cheddar Finely Shredded Cheese, 16 oz Bag','Shredded sharp cheddar cheese'],
  ['Great Value Thai Hom Mali Jasmine Rice, 5 lb','Jasmine rice'],
  ['Great Value Extra Virgin Olive Oil, 17 fl oz','Olive oil'],
  ['La Costeña Chipotle Peppers in Adobo Sauce, 7 oz','Chipotle peppers'],
  ['Great Value Cooked Medium Shrimp Cocktail Ring with Sauce, 10 oz Tray, Frozen','Shrimp cocktail'],
  ['Marketside Organic Grass-Fed Ground Beef, 85% Lean/15% Fat, 1 lb','Ground beef'],
  ['Fresh USDA Organic Strawberries, 1 lb Container','Strawberries'],
  ['Welch’s Gluten Free Fruit Snacks, Mixed Fruit, 0.8 oz Pouches, 10 Count','Fruit snacks'],
  ['Ocean Spray® ZERO Sugar Cranberry Juice Drink, 64 fl oz Bottle','Cranberry juice'],
  ['Sprite Zero Sugar Lemon-Lime Caffeine Free Soda Pop Fridge Pack Cans, 12 fl oz, 12 Pack','Sprite Zero'],
  ['Great Value Sweet Cream Unsalted Butter, 16 oz, 4 Sticks','Butter'],
  ['Great Value Thin Cut French Fried Potatoes, 26 oz Bag (Frozen)','French fries'],
  ['Kit Kat® Miniatures Milk Chocolate Wafer, Christmas Candy Plastic Cane, 1.8 Oz','Kit Kat miniatures'],
  ['Tide Free & Gentle Laundry Detergent Liquid for Sensitive Skin, Hypoallergenic, Unscented, 132 fl oz, 100 Loads','Laundry detergent'],
  ['Medi Grade Reusable Cooling Gel Eye Mask for Puffy Eyes and Dark Circles','Eye mask'],
  ['Ball Park Hot Dog Buns, 8 Count','Hot dog buns'],['Great Value Creamy Peanut Butter, 40 oz Jar','Peanut butter'],['Great Value Vanilla Ice Cream, 48 fl oz','Vanilla ice cream'],
 ])assert.equal(pantryNameFor(title),name,title);
 // Something with no food word keeps the start of its title.
 assert.equal(pantryNameFor('Zxqv Crunchy Munch Party Size Variety'),'Zxqv crunchy munch party');
});
