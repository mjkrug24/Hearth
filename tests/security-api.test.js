import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import media from '../api/media.js';
import {alarmState,checkPin,namedEntities,securityConfig} from '../api/_lib/security.js';

const project='https://hearth.example.test',house='https://house.example.test',owner='owner@example.test';
const away='alarm_control_panel.nvr_away',night='alarm_control_panel.nvr_night';
let person=0;
function setup(t,{states={[away]:'disarmed',[night]:'disarmed'},email=owner,confirmed='2025-01-01',env={},broken=false,changed,pins=()=>Response.json(true)}={}){
 const values={HEARTH_BACKEND:'supabase',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',HOME_ASSISTANT_URL:house+'/',HOME_ASSISTANT_TOKEN:'house-token',
  SECURITY_PIN:'4826',SECURITY_OWNER_EMAIL:owner,SECURITY_ALARMS:`Away=${away}, Night=${night}`,SECURITY_CAMERAS:'Front Doorbell=camera.front_door',...env};
 for(const [name,value] of Object.entries(values)){const previous=process.env[name];process.env[name]=value;t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});}
 const calls=[],id='person-'+(++person);
 t.mock.method(globalThis,'fetch',async(url,options={})=>{
  const target=new URL(url);assert.equal(options.redirect,'error');
  if(target.pathname==='/rest/v1/rpc/hearth_pin_attempt'){assert.equal(options.headers.Authorization,'Bearer valid-session');return pins(JSON.parse(options.body));}
  if(target.origin===project)return options.headers.Authorization==='Bearer valid-session'?Response.json({id,email,email_confirmed_at:confirmed}):new Response('',{status:401});
  assert.equal(target.origin,house);assert.equal(options.headers.Authorization,'Bearer house-token');
  if(broken)throw Error('offline');
  if(target.pathname.startsWith('/api/states/'))return Response.json({state:states[target.pathname.slice(12)],attributes:{secret:'x'},last_changed:changed});
  if(target.pathname==='/api/camera_proxy/camera.front_door')return new Response('jpeg',{headers:{'Content-Type':'image/jpeg'}});
  const body=JSON.parse(options.body);calls.push([target.pathname.split('/').pop(),body.entity_id]);
  for(const entity of [body.entity_id].flat())states[entity]=target.pathname.endsWith('alarm_disarm')?'disarmed':'arming';
  return Response.json([]);
 });
 return calls;
}
async function send(body,{query={},authorization='Bearer valid-session'}={}){
 const headers={},res={setHeader:(name,value)=>{headers[name]=value;},status(code){this.code=code;return this;},json(data){this.body=data;},end(data){this.sent=data;}};
 await media({method:body?'POST':'GET',headers:{authorization},query:{hearthSecurity:'1',...query},body},res);
 return {code:res.code??res.statusCode,body:res.body,sent:res.sent,headers};
}

test('The page gets names and states, never entity names or the key',async t=>{
 setup(t);const {code,body,headers}=await send();
 assert.equal(code,200);assert.deepEqual(body,{status:'ready',alarms:[{id:0,name:'Away',state:'disarmed'},{id:1,name:'Night',state:'disarmed'}],cameras:[{id:0,name:'Front Doorbell'}]});
 assert.doesNotMatch(JSON.stringify(body),/house|alarm_control|camera\./);assert.equal(headers['Cache-Control'],'private, no-store');
});
test('Arming needs no PIN; disarming needs the right one',async t=>{
 const calls=setup(t);
 assert.equal((await send({action:'arm',alarm:0})).body.alarms[0].state,'arming');
 const again=await send({action:'arm',alarm:1});assert.equal(again.code,409);
 for(const pin of [undefined,'','0000','48260',4827]){const refused=await send({action:'disarm',pin});assert.equal(refused.code,403);}
 assert.deepEqual(calls,[['alarm_arm_away',away]]);
});
test('The right PIN turns off whatever is on',async t=>{
 const calls=setup(t,{states:{[away]:'triggered',[night]:'disarmed'}});
 const {code,body}=await send({action:'disarm',pin:'4826'});
 assert.equal(code,200);assert.deepEqual(calls,[['alarm_disarm',[away]]]);assert.equal(body.alarms[0].state,'disarmed');
});
test('Five wrong PINs lock disarming for five minutes, even with the right one',()=>{
 for(let n=0;n<5;n++)assert.throws(()=>checkPin('a','1111','4826',1000),{status:403});
 assert.throws(()=>checkPin('a','4826','4826',2000),{status:429});
 checkPin('b','4826','4826',2000);checkPin('a','4826','4826',1000+5*60e3);
});
test('Only the household account gets in, and only listed alarms and cameras can be used',async t=>{
 const calls=setup(t);
 assert.equal((await send(null,{authorization:''})).code,401);
 for(const alarm of [2,-1,'0',away,null])assert.equal((await send({action:'arm',alarm})).code,400);
 assert.equal((await send({action:'unlock',alarm:0})).code,400);assert.deepEqual(calls,[]);
 for(const camera of ['1','camera.front_door','../states'])assert.equal((await send(null,{query:{camera}})).code,404);
 const shot=await send(null,{query:{camera:'0'}});assert.equal(shot.code,200);assert.equal(String(shot.sent),'jpeg');assert.equal(shot.headers['Content-Type'],'image/jpeg');
});
test('Another account, or an unconfirmed address, is refused',async t=>{
 setup(t,{email:'other@example.test'});assert.equal((await send()).code,403);
 setup(t,{confirmed:null});assert.equal((await send({action:'arm',alarm:0})).code,403);
});
test('Anything unreadable is unknown, never disarmed, and can still be disarmed',async t=>{
 assert.deepEqual(['disarmed','armed_away','armed_night','arming','pending','triggered','unavailable','unknown','disarming','',undefined].map(alarmState),['disarmed','armed','armed','arming','pending','triggered','unknown','unknown','unknown','unknown','unknown']);
 const calls=setup(t,{states:{[away]:'unavailable',[night]:'disarmed'}});
 assert.equal((await send()).body.alarms[0].state,'unknown');assert.equal((await send({action:'arm',alarm:0})).code,502);
 await send({action:'disarm',pin:'4826'});assert.deepEqual(calls,[['alarm_disarm',[away]]]);
});
test('Home Assistant being away is reported as unknown',async t=>{
 setup(t,{broken:true});assert.deepEqual((await send()).body.alarms.map(alarm=>alarm.state),['unknown','unknown']);
 assert.equal((await send({action:'disarm',pin:'4826'})).code,502);assert.equal((await send(null,{query:{camera:'0'}})).code,502);
});
test('Missing or unsafe settings leave the page unconnected',async t=>{
 for(const env of [{SECURITY_PIN:''},{SECURITY_PIN:'12'},{HOME_ASSISTANT_URL:'http://192.168.86.34:8123'},{HOME_ASSISTANT_TOKEN:''},{SECURITY_ALARMS:'Away=light.kitchen'}]){setup(t,{env});assert.deepEqual((await send()).body,{status:'setup'});}
 assert.deepEqual(namedEntities('A=camera.a, bad, =camera.b, C=camera.c/../x','camera'),[{name:'A',entity:'camera.a'}]);
 assert.equal(securityConfig({HOME_ASSISTANT_URL:'https://u:p@house.example.test'}).root,'');
});

// Home Assistant's socket: asks for the key, then answers one command with the given messages.
function socket(t,replies,{accept=true}={}){
 const seen=[];
 const real=globalThis.WebSocket;t.after(()=>{globalThis.WebSocket=real;});
 globalThis.WebSocket=class{
  constructor(url){seen.push(url);this.say({type:'auth_required'});}
  say(message){setImmediate(()=>this.onmessage({data:JSON.stringify(message)}));}
  close(){seen.push('closed');}
  send(text){const message=JSON.parse(text);seen.push(message);if(message.type==='auth')this.say({type:accept?'auth_ok':'auth_invalid'});else for(const reply of replies)this.say(reply);}
 };
 return seen;
}
test('Live video: the page gets the introduction and nothing about the house',async t=>{
 setup(t);let seen=socket(t,[{id:1,type:'result',success:true,result:{configuration:{iceServers:[{urls:'stun:relay.example.test'}]}}}]);
 assert.deepEqual((await send({action:'live',camera:0})).body,{iceServers:[{urls:'stun:relay.example.test'}]});assert.equal(seen[0],'wss://house.example.test/api/websocket');
 assert.deepEqual(seen[1],{type:'auth',access_token:'house-token'});
 seen=socket(t,[{id:1,type:'result',success:true,result:null},{id:1,type:'event',event:{type:'session',session_id:'s'}},{id:1,type:'event',event:{type:'answer',answer:'v=0 answer'}},{id:1,type:'event',event:{type:'candidate',candidate:{candidate:'c1',sdpMLineIndex:0}}}]);
 const {code,body}=await send({action:'live',camera:0,offer:'v=0 offer'});
 assert.equal(code,200);assert.deepEqual(body,{answer:'v=0 answer',candidates:[{candidate:'c1',sdpMLineIndex:0}]});
 assert.deepEqual(seen[2],{id:1,type:'camera/webrtc/offer',entity_id:'camera.front_door',offer:'v=0 offer'});assert.equal(seen.at(-1),'closed');
});
test('Live video is refused for other cameras, bad requests and other people, and says so when there is none',async t=>{
 setup(t);const seen=socket(t,[{id:1,type:'result',success:true},{id:1,type:'event',event:{type:'error',code:'x',message:'secret'}}]);
 for(const camera of [1,-1,'0','camera.front_door',undefined])assert.equal((await send({action:'live',camera})).code,404);
 for(const offer of ['',7,'hello','v=0'+'x'.repeat(60001)])assert.equal((await send({action:'live',camera:0,offer})).code,400);
 assert.equal((await send({action:'live',camera:0},{authorization:''})).code,401);assert.deepEqual(seen,[]);
 const none=await send({action:'live',camera:0,offer:'v=0 offer'});assert.equal(none.code,502);assert.deepEqual(none.body,{error:'No live video from this camera.'});
 socket(t,[],{accept:false});assert.equal((await send({action:'live',camera:0})).code,502);
});
test('A countdown comes with how long it has been running',async t=>{
 setup(t,{states:{[away]:'pending',[night]:'disarmed'},changed:new Date(Date.now()-7000).toISOString()});
 const [first,second]=(await send()).body.alarms;
 assert.equal(first.state,'pending');assert(first.age>=7&&first.age<=8);assert.equal('age' in second,false);
});
test('Every server shares one count of PIN attempts, and the right PIN takes its own back',async t=>{
 const asked=[];const calls=setup(t,{states:{[away]:'armed_away',[night]:'disarmed'},pins:request=>{asked.push(request);return Response.json(true);}});
 assert.equal((await send({action:'disarm',pin:'1111'})).code,403);assert.deepEqual(asked.map(Object.keys),[['p_ticket_hash']]);
 assert.equal((await send({action:'disarm',pin:'4826'})).code,200);assert.deepEqual(asked.map(Object.keys),[['p_ticket_hash'],['p_ticket_hash'],['p_ticket']]);
 assert.equal(createHash('sha256').update(asked[2].p_ticket).digest('hex'),asked[1].p_ticket_hash);assert.equal(calls.length,1);
});
test('A full count refuses even the right PIN',async t=>{
 const calls=setup(t,{states:{[away]:'armed_away',[night]:'disarmed'},pins:()=>Response.json(false)});
 assert.equal((await send({action:'disarm',pin:'4826'})).code,429);assert.deepEqual(calls,[]);
});
test('The alarm can still be turned off when the count can’t be reached, and wrong PINs are still limited',async t=>{
 t.mock.method(console,'error',()=>{});
 setup(t,{states:{[away]:'armed_away',[night]:'disarmed'},pins:()=>new Response('',{status:500})});
 assert.equal((await send({action:'disarm',pin:'4826'})).body.alarms[0].state,'disarmed');
 for(let n=0;n<5;n++)assert.equal((await send({action:'disarm',pin:'1111'})).code,403);
 assert.equal((await send({action:'disarm',pin:'4826'})).code,429);
});
