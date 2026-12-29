import {normalizeMacros,normalizeIngredientNutrition,nutritionProvenance,recipeIngredientNutrition} from './nutrition.js';

export const recipes = [
 {id:'builtin-chicken-and-broccoli-rice-bowls',name:'Chicken & broccoli rice bowls',image:'/images/recipes/chicken-and-broccoli-rice-bowls.jpg',minutes:30,servings:2,ingredients:['chicken','broccoli','brown rice','olive oil'],portions:[{name:'chicken',amount:300,unit:'g'},{name:'broccoli',amount:2,unit:'cup'},{name:'brown rice',amount:1,unit:'cup'},{name:'olive oil',amount:1,unit:'tbsp'}],steps:['Cook 1 cup brown rice according to the package.','Cut 300 g chicken into bite-size pieces. Sauté in 1 tablespoon olive oil until cooked through (165°F / 74°C).','Steam 2 cups broccoli until tender. Divide everything between two bowls. Season to taste.']},
 {id:'builtin-tomato-and-spinach-pasta',name:'Tomato & spinach pasta',image:'/images/recipes/tomato-and-spinach-pasta.jpg',minutes:25,servings:2,ingredients:['pasta','tomato','spinach','garlic','olive oil'],portions:[{name:'pasta',amount:180,unit:'g'},{name:'tomato',amount:3,unit:'each'},{name:'spinach',amount:2,unit:'cup'},{name:'garlic',amount:2,unit:'clove'},{name:'olive oil',amount:1,unit:'tbsp'}],steps:['Cook 180 g pasta, reserving a little cooking water.','Soften 2 chopped garlic cloves in 1 tablespoon oil. Add 3 chopped tomatoes and simmer for 10 minutes.','Fold in 2 handfuls spinach, then pasta. Loosen with cooking water. Serves two.']},
 {id:'builtin-vegetable-omelet',name:'Vegetable omelet',image:'/images/recipes/vegetable-omelet.jpg',minutes:15,servings:2,ingredients:['eggs','spinach','bell pepper','cheese'],portions:[{name:'eggs',amount:4,unit:'each'},{name:'spinach',amount:1,unit:'cup'},{name:'bell pepper',amount:0.5,unit:'each'},{name:'cheese',amount:2,unit:'tbsp'}],steps:['Soften half a diced pepper in a lightly oiled pan. Add a handful of spinach.','Whisk 4 eggs, pour into the pan, and cook gently until set.','Add 2 tablespoons grated cheese, fold, and divide into two servings.']},
 {id:'builtin-bean-and-rice-bowls',name:'Bean & rice bowls',image:'/images/recipes/bean-and-rice-bowls.jpg',minutes:25,servings:2,ingredients:['black beans','rice','tomato','avocado'],portions:[{name:'black beans',amount:1,unit:'can'},{name:'rice',amount:1,unit:'cup'},{name:'tomato',amount:1,unit:'each'},{name:'avocado',amount:1,unit:'each'}],steps:['Cook 1 cup rice following package directions.','Warm one drained can black beans with a splash of water.','Divide rice and beans between two bowls. Top with 1 diced tomato and 1 sliced avocado.']},
 {id:'builtin-lentil-vegetable-soup',name:'Lentil vegetable soup',image:'/images/recipes/lentil-vegetable-soup.jpg',minutes:40,servings:4,ingredients:['lentils','carrot','onion','tomato'],portions:[{name:'lentils',amount:1,unit:'cup'},{name:'carrot',amount:2,unit:'each'},{name:'onion',amount:1,unit:'each'},{name:'tomato',amount:1,unit:'can'}],steps:['Soften 1 chopped onion and 2 carrots in a little oil.','Add 1 cup rinsed lentils, 1 can tomatoes, and 4 cups water or stock.','Simmer 25–30 minutes until lentils are tender, adding water as needed. Makes about four servings.']},
 {id:'builtin-chickpea-cucumber-salad',name:'Chickpea cucumber salad',image:'/images/recipes/chickpea-cucumber-salad.jpg',minutes:10,servings:2,ingredients:['chickpeas','cucumber','tomato','lemon','olive oil'],portions:[{name:'chickpeas',amount:1,unit:'can'},{name:'cucumber',amount:0.5,unit:'each'},{name:'tomato',amount:2,unit:'each'},{name:'lemon',amount:0.5,unit:'each'},{name:'olive oil',amount:1,unit:'tbsp'}],steps:['Drain one can chickpeas. Dice half a cucumber and 2 tomatoes.','Toss with 1 tablespoon olive oil and juice of half a lemon.','Season to taste. Serves two; refrigerate leftovers.']},
 {id:'builtin-peanut-oat-breakfast',name:'Peanut oat breakfast',image:'/images/recipes/peanut-oat-breakfast.jpg',minutes:10,servings:2,ingredients:['oats','milk','banana','peanut butter'],portions:[{name:'oats',amount:1,unit:'cup'},{name:'milk',amount:2,unit:'cup'},{name:'banana',amount:1,unit:'each'},{name:'peanut butter',amount:2,unit:'tbsp'}],steps:['Simmer 1 cup oats in 2 cups milk or a suitable alternative until soft.','Stir in 2 tablespoons peanut butter.','Divide into two bowls and top with sliced banana. Contains peanuts; substitute as needed.']},
 {id:'builtin-baked-salmon-and-potatoes',name:'Baked salmon & potatoes',image:'/images/recipes/baked-salmon-and-potatoes.jpg',minutes:35,servings:2,ingredients:['salmon','potato','broccoli','olive oil'],portions:[{name:'salmon',amount:2,unit:'fillet'},{name:'potato',amount:2,unit:'each'},{name:'broccoli',amount:2,unit:'cup'},{name:'olive oil',amount:1,unit:'tbsp'}],steps:['Heat oven to 400°F / 200°C. Dice 2 potatoes, toss with oil, and roast 15 minutes.','Add 2 salmon fillets and broccoli florets to the tray. Roast until salmon reaches 145°F / 63°C and vegetables are tender.','Divide into two servings.']}
];
// Approximate grams per serving for the example recipes. Brands, ingredient sizes,
// and preparation change the actual totals; people can enter exact values for their own recipes.
const exampleMacros={
 'builtin-chicken-and-broccoli-rice-bowls':{protein:43,carbs:77,fat:13},
 'builtin-tomato-and-spinach-pasta':{protein:15,carbs:77,fat:9},
 'builtin-vegetable-omelet':{protein:15,carbs:3,fat:12},
 'builtin-bean-and-rice-bowls':{protein:17,carbs:108,fat:14},
 'builtin-lentil-vegetable-soup':{protein:13,carbs:41,fat:1},
 'builtin-chickpea-cucumber-salad':{protein:11,carbs:34,fat:11},
 'builtin-peanut-oat-breakfast':{protein:20,carbs:55,fat:16},
 'builtin-baked-salmon-and-potatoes':{protein:36,carbs:32,fat:27}
};
for(const recipe of recipes){recipe.macros=exampleMacros[recipe.id];recipe.macroSource='estimate';}
const aliases={eggs:['egg','eggs'],tomato:['tomato','tomatoes'],potato:['potato','potatoes'],chickpeas:['chickpea','chickpeas','garbanzo'], 'black beans':['black bean','black beans','beans'], 'bell pepper':['bell pepper','bell peppers','pepper'], oats:['oat','oats','oatmeal']};
export function hasIngredient(items,ingredient){
 const names=Object.hasOwn(aliases,ingredient)?aliases[ingredient]:[ingredient];
 const patterns=names.map(name=>new RegExp('(^|\\W)'+String(name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(s)?($|\\W)','i'));
 return items.some(item=>patterns.some(pattern=>pattern.test(item.name)));
}
export function matches(items, list = recipes){return list.map((r,id)=>({...r,id:r.id??id,missing:r.ingredients.filter(i=>!hasIngredient(items,i))})).sort((a,b)=>(a.missing.length/a.ingredients.length)-(b.missing.length/b.ingredients.length));}
export function recipeSourceUrl(value){
 if(typeof value!=='string'||value.length>2048)return '';
 try{
  const url=new URL(value);
  return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';
 }catch{return '';}
}
// A recipe picture is a web address or an uploaded photo stored as a base64 JPEG, PNG or WebP.
export function recipeImage(value){
 const image=String(value||'');
 if(image.startsWith('data:'))return image.length<=200000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(image)?image:'';
 return image.slice(0,2000);
}
// Recipes saved before basic foods had built-in values get their totals when they are read.
export function withNutrition(recipe){
 if(!recipe||recipe.macros||!Array.isArray(recipe.portions))return recipe;
 try{
  const {macros,calorieSource,estimate}=recipeIngredientNutrition(recipe.portions,recipe.servings);
  if(macros)return {...recipe,macros,macroSource:'ingredients',...(calorieSource?{calorieSource}:{})};
  return estimate?{...recipe,macros:estimate.macros,macroSource:'estimate',macroMissing:estimate.missing}:recipe;
 }catch{return recipe;}
}
export function normalizeCustomRecipe(recipe){
 if(!recipe||typeof recipe!=='object')throw new Error('Invalid recipe data.');
 const name=String(recipe.name||'').trim();
 if(!name||name.length>100)throw new Error('Recipe name must be between 1 and 100 characters.');
 const minutes=Math.max(1,Math.min(720,Math.round(Number(recipe.minutes)||30)));
 const servings=Math.max(1,Math.min(20,Math.round(Number(recipe.servings)||2)));
 const portions=[];
 for(const p of recipe.portions||[]){
  const pName=String(p.name||'').trim().toLowerCase();
  const amount=Math.round(Number(p.amount)*100)/100;
  const unit=String(p.unit||'each').trim().toLowerCase();
  if(pName&&Number.isFinite(amount)&&amount>0&&unit){
   const nutrition=normalizeIngredientNutrition(p.nutrition);
   portions.push({name:pName,amount,unit,...(nutrition?{nutrition}:{})});
  }
 }
 if(!portions.length)throw new Error('Recipe must have at least one ingredient with a valid amount.');
 const ingredients=portions.map(p=>p.name);
 const rawSteps=Array.isArray(recipe.steps)?recipe.steps:String(recipe.steps||'').split('\n');
 const steps=rawSteps.map(s=>String(s).trim()).filter(Boolean);
 if(!steps.length)throw new Error('Recipe must have at least one instruction step.');
 const sourceUrl=recipeSourceUrl(recipe.sourceUrl);
 const entered=recipe.macroSource==='ingredients'?null:normalizeMacros(recipe.macros,{optional:true});
 let macros=entered,macroSource=null,calorieSource;
 if(entered){
  macroSource=nutritionProvenance(recipe).macroSource||'entered';
 }else{
  const calculated=recipeIngredientNutrition(portions,servings);
  macros=calculated.macros;
  macroSource=macros?'ingredients':portions.some(portion=>portion.nutrition)?'review':null;
  calorieSource=calculated.calorieSource;
 }
 return {
  id:recipe.id||('recipe-'+Date.now()+'-'+Math.random().toString(36).slice(2,8)),
  name,
  image:recipeImage(recipe.image),imageCredit:String(recipe.imageCredit||'').slice(0,300),imagePage:String(recipe.imagePage||'').startsWith('https://commons.wikimedia.org/wiki/')?recipe.imagePage:'',
  minutes,
  servings,
  ...(sourceUrl?{sourceUrl}:{}),
  ingredients,
  portions,
  steps,
  macros,
  macroSource,
  ...(calorieSource?{calorieSource}:{}),
  custom:true
 };
}
