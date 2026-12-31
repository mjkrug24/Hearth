import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import webpush from 'web-push';
import media from '../api/media.js';
import {morning} from '../api/_lib/notify.js';

const project='https://hearth.example.test',house='https://house.example.test',secret='ab'.repeat(32);
const keys=webpush.generateVAPIDKeys(),ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();
const device=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+n,p256dh:ecdh.getPublicKey('base64url'),auth:crypto.randomBytes(16).toString('base64url')});

function setup(t,{work={},state='disarmed',fail={}}={}){
 const values={HEARTH_BACKEND:'supabase',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',HOME_ASSISTANT_URL:house,HOME_ASSISTANT_TOKEN:'t',SECURITY_OWNER_EMAIL:'Owner@example.test',SECURITY_ALARMS:'Away=alarm_control_panel.away',APP_BASE_URL:'https://hearth.example.test'};
 for(const [name,value] of Object.entries(values)){const previous=process.env[name];process.env[name]=value;t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});}
 const asked=[],sent=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(String(url).startsWith(house))return state?Response.json({state}):Promise.reject(Error('offline'));
  assert.equal(String(url),project+'/rest/v1/rpc/hearth_notify');
  const {p_secret,p_request:request}=JSON.parse(options.body);asked.push(request);
  if(p_secret!==secret)return Response.json({},{status:403});
  if(request.action==='alarms')return Response.json(request.alarms[0].state==='triggered'?{started:['Away'],devices:[device('a')]}:{started:[],devices:[]});
  return Response.json({keys:request.action==='keys'?{publicKey:request.publicKey,privateKey:request.privateKey}:keys,greetings:[],mornings:[],watchAlarm:false,...request.action==='work'?work:{}});
 });
 t.mock.method(webpush,'sendNotification',async(subscription,payload,options)=>{
  sent.push({to:subscription.endpoint.split('/').pop(),options,...JSON.parse(payload)});webpush.generateRequestDetails(subscription,payload,options);
  const code=fail[subscription.endpoint.split('/').pop()];if(code)throw Object.assign(Error('refused'),{statusCode:code});
 });
 t.mock.method(console,'error',()=>{});
 return {asked,sent};
}
async function call(key=secret,method='POST'){
 const res={setHeader(){},status(code){this.code=code;return this;},json(data){this.body=data;}};
 await media({method,headers:{'x-hearth-notify':key},query:{hearthNotify:'1'},body:{}},res);return res;
}

test('Without the schedule’s key nothing is asked or sent',async t=>{
 const {asked}=setup(t);
 for(const key of [null,'','short','ZZ'.repeat(32)])assert.equal((await call(key)).code,403);
 assert.equal(asked.length,0);assert.equal((await call('cd'.repeat(32))).code,403);assert.equal((await call(secret,'GET')).code,405);
});
test('An alarm going off is sent at once, and marked urgent',async t=>{
 const {asked,sent}=setup(t,{state:'triggered',work:{watchAlarm:true}});
 assert.deepEqual((await call()).body,{sent:1,failed:0,removed:0});
 assert.equal(asked[0].owner,'owner@example.test');assert.deepEqual(asked[1].alarms,[{name:'Away',state:'triggered'}]);
 assert.equal(sent[0].title,'Away alarm is going off');assert.equal(sent[0].url,'/#security');assert.equal(sent[0].urgent,true);assert.equal(sent[0].options.urgency,'high');
});
test('An alarm that can’t be read is reported as unknown, never as going off',async t=>{
 const {asked,sent}=setup(t,{state:'',work:{watchAlarm:true}});await call();
 assert.equal(asked[1].alarms[0].state,'unknown');assert.equal(sent.length,0);
});
test('Nobody wanting alarm notices means Home Assistant is left alone',async t=>{const {asked}=setup(t);await call();assert.deepEqual(asked.map(a=>a.action),['work']);});
test('A phone that is gone is forgotten, one that fails is tried twice, and neither stops the rest',async t=>{
 const {asked,sent}=setup(t,{work:{greetings:[device('gone'),device('down'),device('fine')]},fail:{gone:410,down:500}});
 assert.deepEqual((await call()).body,{sent:1,failed:1,removed:1});
 assert.deepEqual(sent.map(s=>s.to).sort(),['down','down','fine','gone']);assert.match(asked.at(-1).endpoints[0],/gone$/);
});
test('Signing keys are made once, on first use',async t=>{const {asked}=setup(t,{work:{keys:{publicKey:null,privateKey:null}}});await call();assert.equal(asked[1].action,'keys');assert.ok(asked[1].publicKey&&asked[1].privateKey);});
test('The morning summary says what is due and what to use, or nothing at all',()=>{
 const today='2026-12-31';
 assert.equal(morning({today}),null);
 assert.deepEqual(morning({today,tasks:[{name:'Filter',due:'2026-12-29'},{name:'Trash',due:today,person:'Mike'}],food:[{name:'Milk',expires:today},{name:'Salmon',expires:'2027-01-01'}]}),
  {title:'Today at home',body:'2 tasks due, 1 overdue: Filter, Trash (Mike)\nUse today: Milk\nUse by tomorrow: Salmon',tag:'morning',url:'/#tasks'});
 assert.equal(morning({today,food:['a','b','c','d','e','f'].map(name=>({name,expires:today}))}).body,'Use today: a, b, c, d and 2 more');
});
