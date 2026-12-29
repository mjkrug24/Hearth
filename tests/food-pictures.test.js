import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {pictureName,isItemPhoto,itemPicture,photosByFood} from '../food-pictures.js';
import {pictureNames} from '../food-picture-names.js';

test('Foods get the picture people expect, including names that contain another food',()=>{
 const expected={'Cream cheese':'cream-cheese','block feta cheese':'feta','Shredded cheddar cheese':'cheddar-cheese','American slices':'american-cheese','slices provolone cheese':'provolone-cheese','Cottage Cheese':'cottage-cheese',
  Milk:'milk','Chocolate milk':'chocolate-milk','Almond milk':'almond-milk',Eggnog:'eggnog','Large eggs':'egg',Eggplant:'eggplant','all-natural peanut butter (smooth or chunky, your choice)':'peanut-butter','Peanut butter cookies':'lebkuchen',Butter:'butter','Butter beans':'butter-bean',
  'Tomato sauce':'tomato-sauce','Diced tomatoes':'canned-diced-tomatoes',Tomatoes:'tomato','pints cherry tomatoes':'cherry-tomato','Apple juice':'apple-juice','Apple cider vinegar':'apple-cider-vinegar',Apples:'apple',Pineapple:'pineapple','Honeycrisp apple':'honeycrisp-apple',
  'Sweet potatoes':'sweet-potato','Russet potatoes':'potato','Red bell pepper':'red-bell-pepper','Black pepper':'black-pepper','salt and pepper (to taste)':'salt','garlic cloves (minced)':'garlic','Garlic powder':'garlic-powder','Jalape\u00f1os':'jalapeno',
  'Boneless chicken breast':'chicken-breast','Chicken Wings':'chicken-wing','Chicken broth':'chicken-broth','Chicken noodle soup':'chicken-broth-soup','Ground beef':'ground-beef','sliced deli turkey':'sandwich-meat','Turkey bacon':'turkey-bacon',Tuna:'canned-tuna-drained',
  'Hot dog buns':'hot-dog-bun','Hamburger buns':'hamburger-bun','Flour tortillas':'tortilla','slices whole wheat bread':'whole-wheat-bread',Bowties:'farfalle','Penne pasta':'penne','Angel hair noodles':'vermicelli-noodles','Ramen noodle soup':'ramen-noodles','Brown rice':'brown-long-grain-rice',
  'green leaf lettuce leaves':'green-leaf-lettuce','Romaine lettuce hearts':'romaine-lettuce','Caesar salad kit':'spring-mix','Broccoli florets':'broccoli','Brown mushrooms':'brown-mushrooms','Sweet peas':'frozen-peas','Baby dill pickles':'dill-pickles',
  'Mountain trail mix':'trail-mix','Granola bars':'milk-snack-cakes','Protien Bars':'milk-snack-cakes','Ice cream':'vanilla-ice-cream',Cornstarch:'cornstarch','Olive oil':'olive-oil','Dish soap':'dish-soap','Paper towels':'paper-towels','Dog food':'dog-food',Grapes:'grapes'};
 for(const [name,picture] of Object.entries(expected))assert.equal(pictureName(name),picture,name);
});
test('Unknown items use their aisle, then plain containers, and every picture exists',()=>{
 assert.equal(pictureName('Zorblax','each','Produce'),'spring-mix');
 assert.equal(pictureName('Gizmo'),'storage-bins');assert.equal(pictureName(undefined),'storage-bins');
 const files=readdirSync(new URL('../images/items/',import.meta.url)).filter(file=>file.endsWith('.webp')).map(file=>file.slice(0,-5)).sort();
 assert.deepEqual([...pictureNames].sort(),files);
 const source=readFileSync(new URL('../food-pictures.js',import.meta.url),'utf8');
 const named=source.split('const also=`')[1].split('`')[0].trim().split('\n').map(line=>line.trim().split(': ')[0]);
 for(const name of [...named,...[...source.match(/const kindPictures=.*\nconst aislePictures=.*/)[0].matchAll(/:'([a-z\d-]+)'/g)].map(match=>match[1])])assert.ok(files.includes(name),name);
});
test('A photo covers the same food in both lists, and only small image data is accepted',()=>{
 const photo='data:image/jpeg;base64,AAAA',pantry={name:'Milk',unit:'gal',picture:photo},photos=photosByFood([pantry]);
 assert.match(itemPicture({name:'milk',unit:'each'},photos),/class="item-picture photo" src="data:image\/jpeg;base64,AAAA"/);
 assert.match(itemPicture({name:'Eggs'},photos),/\/images\/items\/egg\.webp/);
 for(const bad of ['https://example.com/a.jpg','data:image/svg+xml;base64,AAAA','data:image/jpeg;base64,"onerror=1','data:image/jpeg;base64,'+'A'.repeat(30000),7,null])assert.equal(isItemPhoto(bad),false);
});
