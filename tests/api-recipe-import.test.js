import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import handler from '../api/recipe-import.js';
import {extractRecipe} from '../api/_lib/recipe-import.js';
import {fetchPublicRecipePage} from '../api/_lib/public-recipe-page.js';

const script=data=>'<script type="application/ld+json">'+JSON.stringify(data)+'</script>';
const sample={
 '@type':['Thing','https://schema.org/Recipe'],
 name:'Bean &amp; vegetable soup',
 recipeYield:['4 servings','1 pot'],
 prepTime:'PT15M',cookTime:'PT1H5M',
 recipeIngredient:['1½ cups cooked beans','2 cloves garlic','350g of tomatoes','1 1/2 tbsp olive oil','Salt, to taste'],
 recipeInstructions:[{'@type':'HowToSection',itemListElement:[
  {'@type':'HowToStep',text:'Stir the <em>beans</em> into the pot.'},
  {'@type':'HowToStep',text:'Simmer for 20 minutes. <br>Season &amp; serve.'}
 ]}]
};

test('Read a recipe graph, convert measures, and flatten structured instructions',()=>{
 const html='<!--'+script({...sample,name:'Hidden draft'})+'--><script type="application/ld+json">{bad}</script>'+
  script({'@graph':[{'@type':'WebPage'},sample]});
 const {recipe,warnings}=extractRecipe(html);
 assert.equal(recipe.name,'Bean & vegetable soup');
 assert.equal(recipe.minutes,80);
 assert.equal(recipe.servings,4);
 assert.deepEqual(recipe.portions,[
  {name:'cooked beans',amount:1.5,unit:'cup'},{name:'garlic',amount:2,unit:'clove'},
  {name:'tomatoes',amount:350,unit:'g'},{name:'olive oil',amount:1.5,unit:'tbsp'},
  {name:'Salt, to taste',amount:'',unit:'each'}
 ]);
 assert.deepEqual(recipe.steps,['Stir the beans into the pot.','Simmer for 20 minutes.','Season & serve.']);
 assert.match(warnings.join(' '),/blank quantities/);
});

test('Recipe import leaves ambiguous amounts and serving ranges for review',()=>{
 const {recipe,warnings}=extractRecipe(script({...sample,recipeYield:'Serves 4–6',totalTime:undefined,prepTime:undefined,
  cookTime:undefined,recipeIngredient:['1–2 carrots','1/0 tsp salt','2 apples'],recipeInstructions:'Chop.\nCook.'}));
 assert.equal(recipe.minutes,'');
 assert.equal(recipe.servings,'');
 assert.deepEqual(recipe.portions.map(item=>item.amount),['','',2]);
 assert.equal(warnings.length,3);
 assert.throws(()=>extractRecipe(script({'@type':'NewsArticle'})),/No complete recipe/);
});

function page(status,headers,body=[]){
 return Object.assign(Readable.from(body.map(chunk=>Buffer.from(chunk))),{statusCode:status,headers});
}

test('Recipe pages use pinned addresses and revalidate every public redirect',async()=>{
 const seen=[];
 const lookup=async host=>[{address:host==='food.example.org'?'93.184.216.34':'93.184.216.35',family:4}];
 const result=await fetchPublicRecipePage('https://food.example.org/page#recipe',{lookup,request:async (url,address)=>{
  seen.push([url.href,address.address]);
  return seen.length===1?page(302,{location:'https://recipes.example.org/soup'}):page(200,{'content-type':'text/html'},['<html>Recipe</html>']);
 }});
 assert.deepEqual(seen,[['https://food.example.org/page','93.184.216.34'],['https://recipes.example.org/soup','93.184.216.35']]);
 assert.deepEqual(result,{html:'<html>Recipe</html>',sourceUrl:'https://recipes.example.org/soup'});
});

test('Recipe page retrieval rejects nonpublic addresses and destinations',async()=>{
 const blocked=async()=>{assert.fail('A blocked host must not be contacted');};
 for(const url of ['http://localhost/recipe','http://127.0.0.1/recipe','http://10.1.2.3/recipe',
  'https://[::1]/recipe','https://[fc00::1]/recipe','http://169.254.1.10/recipe','ftp://example.org/cake']){
  await assert.rejects(()=>fetchPublicRecipePage(url,{request:blocked}),/public/i);
 }
 const lookup=async()=>[{address:'93.184.216.34',family:4},{address:'192.168.1.10',family:4}];
 await assert.rejects(()=>fetchPublicRecipePage('https://example.org/',{lookup,request:blocked}),/public/i);
 let requests=0;
 await assert.rejects(()=>fetchPublicRecipePage('https://93.184.216.34/',{request:async ()=>{
  requests++;
  return page(302,{location:'https://192.168.1.10/'});
 }}),/public/i);
 assert.equal(requests,1);
});

test('Recipe fetch bounds the streamed HTML and times out stalled DNS',async()=>{
 await assert.rejects(()=>fetchPublicRecipePage('https://93.184.216.34/',{
  request:async()=>page(200,{'content-type':'text/html'},[' '.repeat(2_000_000),' '.repeat(510_000)])
 }),/too large/);
 const abort=new AbortController();
 const waiting=fetchPublicRecipePage('https://example.org/',{lookup:()=>new Promise(()=>{}),signal:abort.signal});
 abort.abort();
 await assert.rejects(waiting,error=>error.status===504);
});

test('Recipe import route rejects cross-site requests and unsupported methods',async()=>{
 const response=()=>({
  headers:{},setHeader(key,value){this.headers[key]=value;},
  status(code){this.code=code;return this;},json(body){this.body=body;return this;}
 });
 const crossSite=await handler({method:'POST',headers:{'sec-fetch-site':'cross-site'},body:{}},response());
 assert.equal(crossSite.code,403);
 assert.equal(crossSite.headers['Cache-Control'],'private, no-store');
 const read=await handler({method:'GET',headers:{}},response());
 assert.equal(read.code,405);
 assert.equal(read.headers.Allow,'POST');
 const sameOrigin=await handler({method:'POST',headers:{'sec-fetch-site':'same-origin','content-type':'application/json'},body:{url:'http://localhost/'}},response());
 assert.equal(sameOrigin.code,400);
 assert.match(sameOrigin.body.error,/public/i);
});

test('Hosted recipe import requires a verified Hearth account before fetching a page',async t=>{
 const project='https://hearth.example.test';
 for(const [name,value] of Object.entries({HEARTH_BACKEND:'supabase',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'})){
  const previous=process.env[name];
  process.env[name]=value;
  t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});
 }
 let session='signed-out';
 const calls=t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(url,project+'/auth/v1/user');
  if(session==='unavailable')return new Response('',{status:500});
  return session==='signed-in'?Response.json({id:'user-1'}):new Response('',{status:401});
 });
 const response=()=>({
  headers:{},setHeader(key,value){this.headers[key]=value;},
  status(code){this.code=code;return this;},json(body){this.body=body;return this;}
 });
 const request=(authorization)=>({method:'POST',headers:{'sec-fetch-site':'same-origin','content-type':'application/json',...authorization?{authorization}:{}},body:{url:'http://localhost/'}});

 const guest=await handler(request(),response());
 assert.equal(guest.code,401);
 assert.match(guest.body.error,/Sign in/);
 assert.equal(calls.mock.callCount(),0);

 const expired=await handler(request('Bearer expired'),response());
 assert.equal(expired.code,401);

 session='unavailable';
 assert.equal((await handler(request('Bearer valid'),response())).code,503);

 // A verified account reaches the page checks, which reject this private address.
 session='signed-in';
 const signedIn=await handler(request('Bearer valid'),response());
 assert.equal(signedIn.code,400);
 assert.match(signedIn.body.error,/public/i);
});
