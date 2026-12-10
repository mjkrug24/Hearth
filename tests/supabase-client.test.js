import test from 'node:test';
import assert from 'node:assert/strict';
import {SupabaseClient,isPublicSupabaseKey} from '../supabase-client.js';

const project='https://hearth-example.supabase.co';
const publishable='sb_publishable_example';
const account={id:'account-one',email:'owner@example.com'};
const session=(token,refresh='refresh-one',user=account)=>({access_token:token,refresh_token:refresh,expires_in:3600,user});
const config=(url=project)=>({url,publicKey:publishable});
const json=(body,status=200)=>Response.json(body,{status});

function browser(t){
 const originalLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
 const originalHistory=Object.getOwnPropertyDescriptor(globalThis,'history');
 const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const memory=new Map();
 const storage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key),get length(){return memory.size;},key:index=>[...memory.keys()][index]};
 const location={href:'https://hearth.example.test/?view=meals',origin:'https://hearth.example.test',assign:url=>{location.next=url;}};
 Object.defineProperty(globalThis,'location',{configurable:true,value:location});
 Object.defineProperty(globalThis,'history',{configurable:true,value:{state:{},replaceState:(_state,_unused,url)=>{location.href=url.href;}}});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
 t.after(()=>{
  for(const [name,descriptor] of [['location',originalLocation],['history',originalHistory],['localStorage',originalStorage]]){
   if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
  }
 });
 return {memory,location};
}

test('Hearth cloud configuration accepts a public key and binds its requests to a single project',()=>{
 const client=new SupabaseClient(config());
 client.setUrl('https://unrelated.test');
 assert.equal(client.getUrl(),project);
 assert.throws(()=>new SupabaseClient(config('http://hearth-example.supabase.co')),/project URL/);
 assert.throws(()=>new SupabaseClient(config('https://hearth-example.supabase.co/rest/v1')),/project URL/);
 assert.equal(isPublicSupabaseKey('sb_secret_example'),false);
 const fakeJwt=role=>'x.'+btoa(JSON.stringify({role}))+'.x';
 assert.equal(isPublicSupabaseKey(fakeJwt('service_role')),false);
 assert.equal(isPublicSupabaseKey(fakeJwt('anon')),true);
});

test('email login and Hearth RPC calls send the correct Supabase headers and bodies',async t=>{
 browser(t);
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls.push({url,options});
  return url.includes('/token?')?json(session('access-one')):json({ok:true});
 });
 const client=new SupabaseClient(config());
 await client.login(' owner@example.com ','secret');
 assert.equal(client.user().id,account.id);
 assert.equal(new SupabaseClient(config()).user().id,account.id);
 assert.equal(new SupabaseClient(config('https://another-project.supabase.co')).isAuthenticated(),false);
 const op={operationId:'some-id',changes:[]},settings={protocol:1,operationId:'settings-id',expectedVersion:null,settings:{}};
 await client.snapshot();await client.apply(op);await client.saveSettings(settings);await client.invite();await client.join('my-code');
 assert.deepEqual(calls.map(({url,options})=>[new URL(url).pathname,new URL(url).search,JSON.parse(options.body)]),[
  ['/auth/v1/token','?grant_type=password',{email:'owner@example.com',password:'secret'}],
  ['/rest/v1/rpc/hearth_snapshot','',{}],['/rest/v1/rpc/hearth_apply','',{p_operation:op}],
  ['/rest/v1/rpc/hearth_save_settings','',{p_request:settings}],['/rest/v1/rpc/hearth_invite','',{}],
  ['/rest/v1/rpc/hearth_join','',{p_code:'my-code'}],
 ]);
 assert.equal(calls[0].options.headers.Authorization,undefined);
 for(const {options} of calls.slice(1)){
  assert.equal(options.headers.Authorization,'Bearer access-one');
  assert.equal(options.headers.apikey,publishable);
  assert.equal(options.redirect,'error');
 }
});

test('Google sign-in binds its callback to a PKCE verifier without leaving the code in the URL',async t=>{
 const {location,memory}=browser(t);
 const client=new SupabaseClient(config());
 await client.startGoogle();
 const authorize=new URL(location.next);
 assert.equal(authorize.origin,project);
 assert.equal(authorize.pathname,'/auth/v1/authorize');
 assert.equal(authorize.searchParams.get('provider'),'google');
 assert.equal(authorize.searchParams.get('code_challenge_method'),'s256');
 const callback=new URL(authorize.searchParams.get('redirect_to'));
 const id=callback.searchParams.get('hearth_auth');
 callback.searchParams.set('code','short-lived-code');
 location.href=callback.href;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,project+'/auth/v1/token?grant_type=pkce');
  assert.equal(new URL(location.href).searchParams.has('code'),false);
  const body=JSON.parse(options.body);
  assert.equal(body.auth_code,'short-lived-code');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier));
  assert.equal(Buffer.from(digest).toString('base64url'),authorize.searchParams.get('code_challenge'));
  return json(session('google-token'));
 });
 assert.deepEqual(await new SupabaseClient(config()).completeAuthCallback(),{recovery:false});
 assert.equal([...memory.keys()].some(key=>key.endsWith(id)),false);
 location.href=callback.href;
 await assert.rejects(new SupabaseClient(config()).completeAuthCallback(),/no longer valid/);
});

test('Calendar-enabled Google sign-in exchanges the code on Hearth and sends the active session to Calendar',async t=>{
 const {location,memory}=browser(t);
 const options={...config(),googleCalendar:true};
 await new SupabaseClient(options).startGoogle();
 const authorize=new URL(location.next);
 assert.equal(authorize.searchParams.get('scopes'),'https://www.googleapis.com/auth/calendar');
 assert.equal(authorize.searchParams.get('access_type'),'offline');
 assert.equal(authorize.searchParams.get('prompt'),'consent');
 const callback=new URL(authorize.searchParams.get('redirect_to'));
 callback.searchParams.set('code','calendar-code');
 location.href=callback.href;
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls.push(url);
  if(url==='/api/oauth/hosted'){
   assert.equal(options.credentials,'same-origin');
   assert.equal(options.redirect,'error');
   const body=JSON.parse(options.body);
   assert.equal(body.auth_code,'calendar-code');
   assert.match(body.code_verifier,/^[A-Za-z0-9_-]{43}$/);
   return json({...session('supabase-token'),calendarConnected:false,provider_token:'discard-google-token'});
  }
  assert.equal(url,'/api/google/status');
  assert.equal(options.headers.Authorization,'Bearer supabase-token');
  return json({connected:false});
 });
 const client=new SupabaseClient(options);
 await client.completeAuthCallback();
 assert.equal(client.user().id,account.id);
 assert.doesNotMatch([...memory.values()].join(' '),/discard-google-token/);
 await client.calendarRequest('/api/google/status',{headers:{}});
 assert.deepEqual(calls,['/api/oauth/hosted','/api/google/status']);
});

test('email confirmation waits for a callback and password recovery changes only the active account',async t=>{
 const {location}=browser(t);
 let link;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const request=new URL(url),body=JSON.parse(options.body);
  if(request.pathname.endsWith('/signup')||request.pathname.endsWith('/recover')){
   assert.equal(body.code_challenge_method,'s256');
   link=new URL(request.searchParams.get('redirect_to'));
   assert.equal(link.origin,location.origin);
   return json(account);
  }
  if(request.pathname.endsWith('/token'))return json(session('recovery-token'));
  assert.equal(request.pathname,'/auth/v1/user');
  assert.equal(options.method,'PUT');
  assert.equal(options.headers.Authorization,'Bearer recovery-token');
  assert.deepEqual(body,{password:'a new password'});
  return json(account);
 });
 const client=new SupabaseClient(config());
 assert.deepEqual(await client.register(account.email,'my password'),{confirmationRequired:true});
 assert.equal(client.isAuthenticated(),false);
 await client.resetPassword(account.email);
 link.searchParams.set('code','recovery-code');location.href=link.href;
 assert.deepEqual(await client.completeAuthCallback(),{recovery:true});
 const reopened=new SupabaseClient(config());
 assert.deepEqual(await reopened.completeAuthCallback(),{recovery:true});
 await reopened.updatePassword('a new password');
 assert.equal(await reopened.completeAuthCallback(),null);
});

test('multiple expired requests share a refresh, and changing accounts stops old requests',async t=>{
 browser(t);
 let release,requested;
 const held=new Promise(resolve=>{release=resolve;});
 const entered=new Promise(resolve=>{requested=resolve;});
 let refreshes=0,rpcs=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url.includes('grant_type=password')){
   const {email}=JSON.parse(options.body);
   return email===account.email?json({...session('expired-token'),expires_at:1}):json(session('other-token','refresh-other',{id:'account-two',email}));
  }
  if(url.includes('grant_type=refresh_token')){
   refreshes++;requested();await held;
   return json(session('refreshed-token','refresh-two'));
  }
  rpcs++;return json({ok:true});
 });
 const client=new SupabaseClient(config());
 await client.login(account.email,'password');
 const pending=Promise.allSettled([client.snapshot(),client.invite()]);
 await entered;
 await client.login('other@example.com','password');
 release();
 for(const result of await pending)assert.match(result.reason.message,/sign-in changed/);
 assert.equal(refreshes,1);
 assert.equal(rpcs,0);
 assert.equal(client.user().id,'account-two');
 await client.snapshot();
 assert.equal(rpcs,1);
});

test('a PocketBase-style conflict status remains available to the sync queue',async t=>{
 browser(t);
 t.mock.method(globalThis,'fetch',async url=>url.includes('/token?')?json(session('access')):json({code:'PT409',message:'Review this edit'},409));
 const client=new SupabaseClient(config());
 await client.login(account.email,'password');
 await assert.rejects(client.apply({}),error=>error.status===409&&error.message==='Review this edit');
});

test('an HTTP 401 refreshes the active session and retries the same durable operation',async t=>{
 browser(t);
 const attempts=[];
 let refreshes=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url.includes('grant_type=password'))return json(session('invalid-token'));
  if(url.includes('grant_type=refresh_token')){refreshes++;return json(session('renewed-token','renewed-refresh'));}
  const token=options.headers.Authorization;
  attempts.push([token,JSON.parse(options.body)]);
  return token==='Bearer invalid-token'?json({message:'JWT has expired'},401):json({items:[],removed:[]});
 });
 const client=new SupabaseClient(config());
 await client.login(account.email,'password');
 const operation={operationId:'durable-operation',changes:[]};
 await client.apply(operation);
 assert.equal(refreshes,1);
 assert.deepEqual(attempts,[['Bearer invalid-token',{p_operation:operation}],['Bearer renewed-token',{p_operation:operation}]]);
 assert.equal(new SupabaseClient(config()).getAuth().refreshToken,'renewed-refresh');
});
