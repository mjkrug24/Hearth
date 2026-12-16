import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWalmartOrder,packageSize,pantryNameFor,bestNameMatch,probablyNotFood} from '../walmart-order.js';

const orderPage=`Delivered Dec 10
Order# 2000123-45678901
Great Value Large White Eggs, 12 Count
Qty 1
$3.42
Marketside Fresh Spinach, 10 oz
Qty 2
$5.94
Fresh Banana, Each
Qty 6
$1.62
Tyson Boneless Skinless Chicken Breasts, 2.5 lb Tray
Qty 1
$11.47
Great Value 2% Reduced Fat Milk, Gallon, 128 fl oz
Qty 1
$3.48
Fresh Roma Tomatoes, Each
1.32 lb
$1.25
Bounty Select-A-Size Paper Towels, 6 Double Rolls
Qty 1
$12.97
Subtotal
$40.15
Tax
$1.02
Driver tip
$5.00
Total
$46.17`;

test('An order copied from the Walmart order page lists each product, quantity and size',()=>{
 assert.deepEqual(parseWalmartOrder(orderPage).map(item=>[item.title,item.count,item.amount,item.unit]),[
  ['Great Value Large White Eggs, 12 Count',1,12,'each'],
  ['Marketside Fresh Spinach, 10 oz',2,20,'oz'],
  ['Fresh Banana, Each',6,6,'each'],
  ['Tyson Boneless Skinless Chicken Breasts, 2.5 lb Tray',1,2.5,'lb'],
  ['Great Value 2% Reduced Fat Milk, Gallon, 128 fl oz',1,1,'gallon'],
  ['Fresh Roma Tomatoes, Each',1,1.32,'lb'],
  ['Bounty Select-A-Size Paper Towels, 6 Double Rolls',1,1,'each'],
 ]);
});

test('Order emails with quantity and price on the product line are read too',()=>{
 const email='Great Value Large White Eggs, 12 Count\tQty: 2\t$6.84\nGreat Value Whole Milk, Half Gallon   Quantity: 1   $2.12\n2 x Fresh Hass Avocados, Each $2.00\nSubtotal $10.96\nSavings -$1.00';
 assert.deepEqual(parseWalmartOrder(email).map(item=>[item.title,item.amount,item.unit]),[
  ['Great Value Large White Eggs, 12 Count',24,'each'],
  ['Great Value Whole Milk, Half Gallon',0.5,'gallon'],
  ['Fresh Hass Avocados, Each',2,'each'],
 ]);
});

test('Size details under a product and weighed produce are used',()=>{
 const text='Marketside Baby Carrots\nSize: 16 oz\nQty 2\n$2.96\nFresh Gala Apples\nQty 1.7 lb\n$2.53';
 assert.deepEqual(parseWalmartOrder(text).map(item=>[item.title,item.amount,item.unit]),[['Marketside Baby Carrots',32,'oz'],['Fresh Gala Apples',1.7,'lb']]);
});

test('Text without products gives an empty list',()=>{
 assert.deepEqual(parseWalmartOrder('Thanks for your order!\nDelivered Dec 10\nSubtotal\n$12.00'),[]);
 assert.deepEqual(parseWalmartOrder(''),[]);
});

test('Package sizes convert to units Hearth uses',()=>{
 assert.deepEqual(packageSize('Orange Juice, 52 fl oz'),{amount:6.5,unit:'cup'});
 assert.deepEqual(packageSize('Heavy Cream, 1 Quart'),{amount:4,unit:'cup'});
 assert.deepEqual(packageSize('Large Eggs, 1 Dozen'),{amount:12,unit:'each'});
 assert.deepEqual(packageSize('Jasmine Rice, 5 lb Bag'),{amount:5,unit:'lb'});
 assert.equal(packageSize('Fresh Banana, Each'),null);
});

test('Pantry names prefer food names already in use, then drop brand and size',()=>{
 const known=['chicken breast','chicken','olive oil','oil','eggs'];
 assert.equal(pantryNameFor('Tyson Boneless Skinless Chicken Breasts, 2.5 lb Tray',known),'Chicken breast');
 assert.equal(pantryNameFor('Great Value Extra Virgin Olive Oil, 17 fl oz',known),'Olive oil');
 assert.equal(pantryNameFor('Great Value Large White Eggs, 12 Count',known),'Eggs');
 assert.equal(pantryNameFor('Marketside Fresh Spinach, 10 oz',[]),'Spinach');
 assert.equal(pantryNameFor('Great Value Shredded Mozzarella Cheese, 16 oz',[]),'Shredded mozzarella cheese');
 assert.equal(pantryNameFor('Tyson Boneless Skinless Chicken Breasts, 2.5 lb Tray',['chicken thigh']),'Boneless skinless chicken breasts');
 assert.equal(pantryNameFor('Philadelphia Original Cream Cheese, 8 oz Brick',[]),'Original cream cheese');
 assert.equal(bestNameMatch('Silk Almond Milk',['milk','almond milk']),'almond milk');
 assert.equal(bestNameMatch('Fresh Banana, Each',['onion']),null);
 assert.equal(bestNameMatch('Great Value Shredded Mozzarella Cheese, 16 oz',['shredded cheese','cheese']),'shredded cheese');
 // A food name only fits when it names the product itself, not an ingredient of it.
 assert.equal(pantryNameFor('Swanson Chicken Broth, 32 oz',['chicken']),'Chicken broth');
 assert.equal(bestNameMatch('Great Value Egg Noodles, 12 oz Bag',['eggs']),null);
 assert.equal(bestNameMatch('Marketside Baby Carrots, 16 oz Bag',['carrots']),'carrots');
});

test('Household goods are recognized as not food',()=>{
 assert.equal(probablyNotFood('Bounty Select-A-Size Paper Towels, 6 Double Rolls'),true);
 assert.equal(probablyNotFood('Tide Liquid Laundry Detergent, 92 fl oz'),true);
 assert.equal(probablyNotFood('Great Value Large White Eggs, 12 Count'),false);
});
