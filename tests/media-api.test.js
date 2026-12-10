import {test} from 'node:test';
import assert from 'node:assert/strict';
import media from '../api/media.js';

const project='https://hearth.example.test';
const requests='https://requests.example.test';
const plex='https://plex.example.test';
const owner='owner@example.test';

function setup(t,extras={}){
 const values={HEARTH_BACKEND:'supabase',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
  MEDIA_OWNER_EMAIL:owner,MEDIA_REQUESTS_URL:requests,MEDIA_REQUESTS_API_KEY:'request-key',
  MEDIA_REQUESTS_USER_ID:'7',MEDIA_PLEX_URL:plex,MEDIA_PLEX_TOKEN:'plex-token',...extras};
 for(const [name,value] of Object.entries(values)){
  const previous=process.env[name];
  process.env[name]=value;
  t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});
 }
}

async function get({authorization='Bearer valid-session',method='GET'}={}){
 const headers={};
 const res={setHeader:(name,value)=>{headers[name]=value;},status(code){this.code=code;return this;},json(data){this.body=data;}};
 await media({method,headers:{authorization}},res);
 return {code:res.code,body:res.body,headers};
}

test('private media panels verify Hearth identity, filter requests and link to the exact Plex item',async t=>{
 setup(t);
 const calls=t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.redirect,'error');
  const target=new URL(url);
  if(target.origin===project){
   assert.equal(options.headers.Authorization,'Bearer valid-session');
   return Response.json({id:'owner',email:owner.toUpperCase(),email_confirmed_at:'2025-01-01'});
  }
  assert.equal(options.headers.Authorization,undefined);
  if(target.origin===requests){
   assert.equal(options.headers['X-Api-Key'],'request-key');
   if(target.pathname==='/api/v1/request'){
    assert.equal(target.searchParams.get('requestedBy'),'7');
    return Response.json({results:[
     {id:82,type:'movie',status:5,media:{status:5,tmdbId:101},requestedBy:{id:7}},
     {id:83,type:'tv',status:2,is4k:true,media:{status:5,status4k:3,tmdbId:102},requestedBy:{id:7}},
     {id:84,type:'movie',status:1,media:{status:2,tmdbId:99},requestedBy:{id:8}}
    ]});
   }
   if(target.pathname==='/api/v1/movie/101')return Response.json({title:'Movie title'});
   if(target.pathname==='/api/v1/tv/102')return Response.json({name:'TV title'});
  }
  if(target.origin===plex){
   assert.equal(options.headers['X-Plex-Token'],'plex-token');
   assert.equal(options.headers['X-Plex-Client-Identifier'],'hearth-media');
   assert.equal(target.searchParams.has('X-Plex-Token'),false);
   if(target.pathname==='/identity')return Response.json({MediaContainer:{machineIdentifier:'media123'}});
   if(target.pathname==='/hubs/continueWatching'){
    return Response.json({MediaContainer:{Hub:[{hubIdentifier:'home.continue',Metadata:[
     {type:'episode',ratingKey:'88',title:'Episode two',grandparentTitle:'A show',viewOffset:1200,duration:3600}
    ]}]}});
   }
  }
  throw Error('Unexpected request');
 });
 const result=await get();
 assert.equal(result.code,200);
 assert.equal(result.headers['Cache-Control'],'private, no-store');
 assert.equal(result.headers.Vary,'Authorization');
 assert.deepEqual(result.body,{
  requests:{status:'ready',items:[
   {title:'Movie title',detail:'Movie',status:'Ready',href:requests+'/movie/101'},
   {title:'TV title',detail:'TV show',status:'Processing',href:requests+'/tv/102'}
  ]},
  watching:{status:'ready',items:[
   {title:'A show',detail:'Episode two',progress:33,href:'https://app.plex.tv/desktop/#!/server/media123/details?key=%2Flibrary%2Fmetadata%2F88'}
  ]}
 });
 assert.equal(calls.mock.callCount(),6);
 assert.doesNotMatch(JSON.stringify(result),/valid-session|request-key|plex-token/);
});

test('guest, wrong account and unconfirmed email cannot fetch private feeds',async t=>{
 setup(t);
 let user={email:'other@example.test',email_confirmed_at:'2025-01-01'};
 const calls=t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(url,project+'/auth/v1/user');
  return Response.json(user);
 });
 assert.equal((await get({authorization:''})).code,401);
 assert.equal((await get()).code,403);
 user={email:owner};
 assert.equal((await get()).code,403);
 assert.equal((await get({method:'POST'})).code,405);
 assert.equal(calls.mock.callCount(),2);
});

test('Plex failure leaves request results available and an unconfigured feed reports setup',async t=>{
 setup(t,{MEDIA_REQUESTS_API_KEY:''});
 t.mock.method(globalThis,'fetch',async url=>{
  if(url===project+'/auth/v1/user')return Response.json({email:owner,email_confirmed_at:'2025-01-01'});
  assert.equal(new URL(url).origin,plex);
  return Response.json({message:'Unavailable'},{status:503});
 });
 const result=await get();
 assert.deepEqual(result.body,{requests:{status:'setup',items:[]},watching:{status:'unavailable',items:[]}});
});
