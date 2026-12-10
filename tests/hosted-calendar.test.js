import test from 'node:test';
import assert from 'node:assert/strict';
import hostedOAuth from '../api/oauth/hosted.js';
import calendarStatus from '../api/google/status.js';
import calendarEvents from '../api/google/events/index.js';
import {storeTokens,tokens} from '../api/_lib/google.js';
import {backendConfig} from '../api/backend-config.js';

const origin='https://hearth.example.test';
const database='https://hearth.supabase.example.test';
const scope='https://www.googleapis.com/auth/calendar';
const environment={
 HEARTH_BACKEND:'supabase',APP_BASE_URL:origin,TOKEN_ENCRYPTION_KEY:'test-encryption-only',
 GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',SUPABASE_URL:database,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'
};
Object.assign(process.env,environment);

const exchangeBody={auth_code:'auth-code',code_verifier:'A'.repeat(43)};
const session={access_token:'hearth-token',refresh_token:'hearth-refresh',expires_in:3600,expires_at:1760000000,
 provider_token:'google-provider-token',provider_refresh_token:'google-provider-refresh',
 user:{id:'hearth-user',email:'person@example.test',identities:[{provider:'google',identity_data:{sub:'google-subject'}}]}};
const grant={access_token:'refreshed-google-token',expires_in:3600,scope:'email '+scope};
const callback=(headers={origin},body=exchangeBody)=>({method:'POST',headers,body});
function response(){
 const headers={};
 return {headers,statusCode:200,setHeader(name,value){headers[name]=value;},getHeader(name){return headers[name];},
  status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;},end(){return this;}};
}
const cookieFrom=res=>res.headers['Set-Cookie'][0].split(';')[0];
const statusRequest=(cookie,authorization)=>({method:'GET',headers:{cookie,authorization}});

test('Hosted config reports Calendar availability while keeping Google credentials server-side',()=>{
 assert.deepEqual(backendConfig(environment),{provider:'supabase',url:database,publicKey:'sb_publishable_test',emailAuth:false,googleCalendar:true});
 assert.equal(backendConfig({...environment,GOOGLE_CLIENT_SECRET:''}).googleCalendar,undefined);
});

test('The Google PKCE callback signs into Hearth and sets an account-bound Calendar grant',async t=>{
 const fetchMock=t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url===database+'/auth/v1/token?grant_type=pkce'){
   assert.equal(options.headers.apikey,'sb_publishable_test');
   assert.deepEqual(JSON.parse(options.body),exchangeBody);
   return Response.json(session);
  }
  if(url==='https://oauth2.googleapis.com/token'){
   assert.equal(options.body.get('refresh_token'),session.provider_refresh_token);
   assert.equal(options.body.get('client_id'),'test-client');
   assert.equal(options.body.get('client_secret'),'test-secret');
   return Response.json(grant);
  }
  if(url==='https://www.googleapis.com/userinfo/v2/me'){
   assert.equal(options.headers.Authorization,'Bearer '+grant.access_token);
   return Response.json({id:'google-subject'});
  }
  throw Error('Unexpected request');
 });
 const result=response();
 await hostedOAuth(callback(),result);
 assert.equal(result.statusCode,200);
 assert.equal(fetchMock.mock.callCount(),3);
 assert.deepEqual(result.data,{access_token:session.access_token,refresh_token:session.refresh_token,
  expires_at:session.expires_at,expires_in:session.expires_in,user:{id:session.user.id,email:session.user.email},calendarConnected:true});
 assert.match(result.headers['Set-Cookie'][0],/HttpOnly; Secure; SameSite=Lax/);
 assert.match(cookieFrom(result),/^hearth_hosted_calendar=/);
 assert.doesNotMatch(result.headers['Set-Cookie'][0],/google-provider-refresh|refreshed-google-token/);
 assert.equal(tokens({headers:{cookie:cookieFrom(result)}}).hearthAccountId,session.user.id);
});

test('Calendar denial, account mismatch and unavailable Google services preserve Hearth login',async t=>{
 for(const outcome of ['missing-scope','wrong-subject','unavailable']){
  const fetchMock=t.mock.method(globalThis,'fetch',async url=>{
   if(url===database+'/auth/v1/token?grant_type=pkce')return Response.json(session);
   if(url==='https://oauth2.googleapis.com/token'){
    if(outcome==='unavailable')throw Error('Network unavailable');
    return Response.json(outcome==='missing-scope'?{...grant,scope:'email profile'}:grant);
   }
   if(url==='https://www.googleapis.com/userinfo/v2/me')return Response.json({id:'another-google-subject'});
   throw Error('Unexpected request');
  });
  const result=response();
  await hostedOAuth(callback(),result);
  assert.equal(result.statusCode,200);
  assert.equal(result.data.access_token,session.access_token);
  assert.equal(result.data.calendarConnected,false);
  assert.match(result.headers['Set-Cookie'][0],/Max-Age=0/);
  fetchMock.mock.restore();
 }
});

test('Invalid and cross-site PKCE exchanges are rejected before contacting Supabase',async t=>{
 const fetchMock=t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected request');});
 const invalid=response();
 await hostedOAuth(callback({origin},{...exchangeBody,code_verifier:'short'}),invalid);
 assert.equal(invalid.statusCode,400);
 const crossSite=response();
 await hostedOAuth(callback({origin:'https://other.example.test','sec-fetch-site':'cross-site'}),crossSite);
 assert.equal(crossSite.statusCode,403);
 assert.equal(fetchMock.mock.callCount(),0);
});

test('Hosted Calendar ignores unbound grants and verifies the current Supabase account before calling Google',async t=>{
 const saved=response(),legacy=response();
 const credentials={access_token:'google-access',refresh_token:'google-refresh',expiry:Date.now()+120000};
 storeTokens(saved,{...credentials,hearthAccountId:'hearth-user'});
 storeTokens(legacy,credentials);
 const fetchMock=t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url===database+'/auth/v1/user'){
   if(options.headers.Authorization==='Bearer hearth-token')return Response.json({id:'hearth-user'});
   if(options.headers.Authorization==='Bearer other-token')return Response.json({id:'other-user'});
   if(options.headers.Authorization==='Bearer revoked-token')return Response.json({}, {status:401});
   if(options.headers.Authorization==='Bearer temporary-failure')return Response.json({}, {status:503});
  }
  if(url==='https://www.googleapis.com/calendar/v3/calendars/primary'){
   assert.equal(options.headers.Authorization,'Bearer google-access');
   return Response.json({id:'person@example.test'});
  }
  throw Error('Unexpected request');
 });
 const legacyName=cookieFrom(saved).replace('hearth_hosted_calendar=','hearth_google_token=');
 for(const [cookie,bearer] of [[cookieFrom(saved),undefined],[cookieFrom(legacy),'Bearer hearth-token'],[legacyName,'Bearer hearth-token'],
  [cookieFrom(saved),'Bearer other-token'],[cookieFrom(saved),'Bearer revoked-token']]){
  const result=response();
  await calendarStatus(statusRequest(cookie,bearer),result);
  assert.equal(result.statusCode,200);
  assert.equal(result.data.connected,false);
  assert.equal(result.data.account,null);
  assert.equal(result.headers['Set-Cookie'],undefined);
 }
 const denied=response();
 await calendarEvents({...statusRequest(cookieFrom(saved),'Bearer other-token'),query:{}},denied);
 assert.equal(denied.statusCode,401);
 const unavailable=response();
 await calendarStatus(statusRequest(cookieFrom(saved),'Bearer temporary-failure'),unavailable);
 assert.equal(unavailable.statusCode,503);
 assert.equal(unavailable.headers['Set-Cookie'],undefined);
 assert.ok(fetchMock.mock.calls.every(({arguments:[url]})=>url===database+'/auth/v1/user'));
 const connected=response();
 await calendarStatus(statusRequest(cookieFrom(saved),'Bearer hearth-token'),connected);
 assert.equal(connected.data.account,'person@example.test');
 assert.equal(connected.data.connected,true);
});

test('A Google refresh preserves the Calendar binding and requires fresh Hearth authentication',async t=>{
 const saved=response();
 storeTokens(saved,{access_token:'expired-google-access',refresh_token:'google-refresh',expiry:0,hearthAccountId:'hearth-user'});
 const fetchMock=t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url===database+'/auth/v1/user')return Response.json({id:'hearth-user'});
  if(url==='https://oauth2.googleapis.com/token')return Response.json(grant);
  if(url==='https://www.googleapis.com/calendar/v3/calendars/primary'){
   assert.equal(options.headers.Authorization,'Bearer '+grant.access_token);
   return Response.json({id:'person@example.test'});
  }
  throw Error('Unexpected request');
 });
 const result=response();
 await calendarStatus(statusRequest(cookieFrom(saved),'Bearer hearth-token'),result);
 assert.equal(result.data.connected,true);
 assert.equal(fetchMock.mock.callCount(),3);
 const renewed=tokens({headers:{cookie:cookieFrom(result)}});
 assert.equal(renewed.hearthAccountId,'hearth-user');
 assert.equal(renewed.refresh_token,'google-refresh');
});
