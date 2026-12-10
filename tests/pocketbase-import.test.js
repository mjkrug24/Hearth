import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exportHousehold, importHousehold, validateExport} from '../scripts/migrate-pocketbase.mjs';

const exportOptions={url:'https://pocketbase.example.test',token:'fixture-admin-token',householdId:'home'};
const household={id:'home',name:'Family',owner:'first',members:['first','second']};
const owner={id:'first',email:'Owner@example.test',passwordHash:'must-not-copy',tokenKey:'must-not-copy'};
const partner={id:'second',email:'partner@example.test'};
const meal={id:'record-id',client_id:'meal-id',household:'home',data:{id:'stale-id',kind:'meals',name:'Bowl',done:true,
 recipeSnapshot:{name:'Bowl',ingredients:[{name:'Rice',amount:1,unit:'cup'}]},updated_at:'old',pending:true}};
const stock={id:'legacy-stock-id',household:'home',kind:'pantry',name:'Rice',details:'{"amount":4,"unit":"cup"}'};
const event={id:'event-id',user:'second',title:'Private Walk',date:'2026-12-03',endDate:'2026-12-03',time:'10:00',end:'10:30'};
const settings={id:'preferences',user:'first',settings:{macroLogs:[{id:'breakfast'}],workouts:{sessions:[{id:'workout'}]},
 __hearthSettingsVersion:'old-version',destination:'meals'}};
const json=(data,status=200)=>Response.json(data,{status});

function source(fetcher){
 return async(url,options)=>{
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,exportOptions.token);
  const request=new URL(url);
  assert.equal(request.origin,exportOptions.url);
  const [, , , collection, , id]=request.pathname.split('/');
  const filter=request.searchParams.get('filter');
  const page=Number(request.searchParams.get('page'));
  const fields=request.searchParams.get('fields');
  const override=fetcher?.({collection,id,filter,page,fields});
  if(override)return override;
  if(collection==='hearth_households'){assert.equal(id,'home');return json(household);}
  if(collection==='users'){
   assert.equal(fields,'id,email');
   return json(id==='first'?owner:partner);
  }
  if(collection==='hearth_items'){
   assert.equal(filter,'household = "home"');
   return json({items:[page===1?meal:stock],totalPages:2});
  }
  assert.ok(['user = "first"','user = "second"'].includes(filter));
  if(collection==='hearth_events')return json({items:filter.includes('second')?[event]:[],totalPages:1});
  if(collection==='hearth_settings')return json({items:filter.includes('first')?[settings]:[],totalPages:1});
  throw new Error('Unexpected request');
 };
}

test('export follows pagination and preserves household, legacy food, and private data',async()=>{
 const data=await exportHousehold({...exportOptions,fetcher:source()});
 assert.deepEqual(data.household,{id:'home',name:'Family',owner:'first'});
 assert.deepEqual(data.members,[{id:'first',email:'owner@example.test'},partner]);
 assert.deepEqual(data.items,[{id:'meal-id',kind:'meals',name:'Bowl',done:true,recipeSnapshot:meal.data.recipeSnapshot},
  {id:'legacy-stock-id',kind:'pantry',name:'Rice',amount:4,unit:'cup'}]);
 assert.deepEqual(data.events,[{user:'second',data:{id:'event-id',title:'Private Walk',date:'2026-12-03',endDate:'2026-12-03',time:'10:00',end:'10:30'}}]);
 assert.deepEqual(data.settings,[{user:'first',data:{macroLogs:[{id:'breakfast'}],workouts:{sessions:[{id:'workout'}]}}}]);
 assert.doesNotMatch(JSON.stringify(data),/must-not-copy|fixture-admin-token|old-version/);
});

test('export rejects leaked rows and malformed account mapping',async()=>{
 await assert.rejects(exportHousehold({...exportOptions,fetcher:source(({collection})=>{
  if(collection==='hearth_events')return json({items:[event],totalPages:1});
 })}),/outside the selected user/);
 await assert.rejects(exportHousehold({...exportOptions,fetcher:source(({collection,page})=>{
  if(collection==='hearth_items'&&page===2)return json({items:[{...stock,household:'unrelated'}],totalPages:2});
 })}),/outside the selected household/);
 const data=await exportHousehold({...exportOptions,fetcher:source()});
 assert.throws(()=>validateExport({...data,members:[data.members[0],{...partner,email:data.members[0].email}]}),/Duplicate member email/);
 assert.throws(()=>validateExport({...data,settings:[...data.settings,...data.settings]}),/Duplicate personal settings row/);
 assert.throws(()=>validateExport({...data,events:[{...data.events[0],user:'stranger'}]}),/Invalid export events/);
});

test('apply requires a confirmation bound to the checked file, destination, and account mapping',async()=>{
 const fileContent=JSON.stringify(await exportHousehold({...exportOptions,fetcher:source()}));
 const accounting={first:'c516594f-b104-42b7-a427-93a0f4071902',second:'9dfa3cc7-b120-42f8-9f61-e91560fcbbf9'};
 let accounts=accounting;
 const requests=[];
 const fetcher=async(url,{headers,body})=>{
  assert.equal(new URL(url).pathname,'/rest/v1/rpc/hearth_import_pocketbase');
  assert.equal(headers.apikey,'sb_secret_fixture');
  assert.equal(headers.Authorization,undefined);
  const payload=JSON.parse(body);requests.push(payload);
  if(payload.p_commit)assert.deepEqual(payload.p_expected_users,accounting);
  return json({accounts,replayed:false,imported:!!payload.p_commit});
 };
 const config={url:'https://example.supabase.co',key:'sb_secret_fixture',fetcher,fileContent};
 const plan=await importHousehold(config);
 assert.deepEqual(plan.counts,{members:2,items:2,events:1,settings:1});
 assert.match(plan.digest,/^[a-f\d]{64}$/);
 assert.ok(requests.every(request=>!request.p_commit));
 await assert.rejects(importHousehold({...config,confirmation:plan.digest,url:'https://different.supabase.co'}),/Confirmation does not match/);
 await assert.rejects(importHousehold({...config,confirmation:plan.digest,fileContent:fileContent+'\n'}),/Confirmation does not match/);
 accounts={...accounts,first:'77ba7654-9e62-4567-a93c-65797e0d2fd4'};
 await assert.rejects(importHousehold({...config,confirmation:plan.digest}),/Confirmation does not match/);
 assert.ok(requests.every(request=>!request.p_commit));
 accounts=accounting;
 assert.equal((await importHousehold({...config,confirmation:plan.digest})).imported,true);
 assert.equal(requests.filter(request=>request.p_commit).length,1);
});
