import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pictureName,isItemPhoto,itemPicture,photosByFood} from '../food-pictures.js';

test('Foods get the picture people expect, including names that contain another food',()=>{
 const expected={Milk:'milk','Large eggs':'egg',Eggplant:'eggplant','Peanut butter':'peanuts',Butter:'butter','Butter beans':'bean','Tomato sauce':'can','Diced tomatoes':'can',Tomatoes:'tomato',
  'Apple juice':'juice','Apple cider vinegar':'jar',Apples:'apple',Pineapple:'pineapple','Sweet potatoes':'sweet-potato','Russet potatoes':'potato','Potato chips':'fries','Black pepper':'salt','Red bell pepper':'bell-pepper',
  'Coconut milk':'coconut','Almond milk':'milk','Chocolate milk':'milk','Cream cheese':'cheese','Ice cream':'ice-cream','Chicken broth':'soup','Boneless chicken breast':'chicken','Ground beef':'steak','Hot dog buns':'hot-dog',
  'Hamburger buns':'hamburger','Corn tortillas':'flatbread',Cornstarch:'wheat','Olive oil':'olive','Vegetable oil':'oil','Rice noodles':'ramen','Brown rice':'rice','Green beans':'peas','Dish soap':'soap','Paper towels':'toilet-paper',
  'Dog food':'dog','Ginger ale':'soda',Grapefruit:'orange','Jalapeños':'hot-pepper','Garlic powder':'garlic','Greek yogurt':'bowl','Turkey bacon':'bacon','American slices':'cheese','Mountain trail mix':'nuts',Eggnog:'milk','Granola bars':'chocolate',Bowties:'pasta','Angel hair noodles':'pasta','Caesar salad kit':'salad'};
 for(const [name,picture] of Object.entries(expected))assert.equal(pictureName(name),picture,name);
});
test('Unknown items use their aisle, then a shopping bag, and every picture exists',()=>{
 assert.equal(pictureName('Rambutan','each','Produce'),'greens');
 assert.equal(pictureName('Gizmo'),'bag');assert.equal(pictureName(undefined),'bag');
 const source=readFileSync(new URL('../food-pictures.js',import.meta.url),'utf8');
 for(const [,name] of source.matchAll(/\['([a-z-]+)','/g))assert.ok(existsSync(new URL(`../images/food/${name}.webp`,import.meta.url)),name);
 for(const name of ['greens','milk','steak','ice','bag'])assert.ok(existsSync(new URL(`../images/food/${name}.webp`,import.meta.url)),name);
});
test('A photo covers the same food in both lists, and only small image data is accepted',()=>{
 const photo='data:image/jpeg;base64,AAAA',pantry={name:'Milk',unit:'gal',picture:photo},photos=photosByFood([pantry]);
 assert.match(itemPicture({name:'milk',unit:'each'},photos),/class="item-picture photo" src="data:image\/jpeg;base64,AAAA"/);
 assert.match(itemPicture({name:'Eggs'},photos),/\/images\/food\/egg\.webp/);
 for(const bad of ['https://example.com/a.jpg','data:image/svg+xml;base64,AAAA','data:image/jpeg;base64,"onerror=1','data:image/jpeg;base64,'+'A'.repeat(30000),7,null])assert.equal(isItemPhoto(bad),false);
});
