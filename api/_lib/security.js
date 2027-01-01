import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {backendConfig} from '../backend-config.js';
import {verifiedHearthUser} from './hosted-auth.js';

// The Security page talks to Home Assistant from here, so its address and key never reach a browser. Only the
// alarms and cameras listed in the settings can be used, by position: a browser never sees or sends an entity name.
const maxImage=4_000_000,tries=5,lockFor=5*60e3;
const active=state=>state!=='disarmed'&&state!=='unknown';
const failure=(message,status)=>Object.assign(Error(message),{status});

// "Away=alarm_control_panel.nvr_away, Night=alarm_control_panel.nvr_night"
export function namedEntities(value,domain){
 return String(value||'').split(',').flatMap(part=>{
  const at=part.lastIndexOf('='),name=part.slice(0,at).trim().slice(0,40),entity=part.slice(at+1).trim();
  return at>0&&name&&new RegExp(`^${domain}\\.[a-z0-9_]+$`).test(entity)?[{name,entity}]:[];
 }).slice(0,12);
}
export function securityConfig(env){
 let root='';
 try{
  const url=new URL(env.HOME_ASSISTANT_URL),local=['localhost','127.0.0.1'].includes(url.hostname);
  if((url.protocol==='https:'||local&&url.protocol==='http:')&&!url.username&&!url.password)root=url.origin;
 }catch{/* Not set up. */}
 const pin=String(env.SECURITY_PIN||'').trim();
 return {root,token:String(env.HOME_ASSISTANT_TOKEN||'').trim(),pin:/^\d{4,10}$/.test(pin)?pin:'',
  owner:String(env.SECURITY_OWNER_EMAIL||env.MEDIA_OWNER_EMAIL||'').trim().toLowerCase(),
  alarms:namedEntities(env.SECURITY_ALARMS,'alarm_control_panel'),cameras:namedEntities(env.SECURITY_CAMERAS,'camera')};
}
// Anything Home Assistant isn't sure about is unknown. It is never shown as disarmed.
export function alarmState(value){
 if(value==='disarmed'||value==='arming'||value==='pending'||value==='triggered')return value;
 return /^armed(_[a-z_]+)?$/.test(value||'')?'armed':'unknown';
}

// Wrong PINs are counted per account, here and in the database (countPin). This copy's own count is the fallback.
const misses=new Map();
export function checkPin(account,given,pin,now=Date.now()){
 const seen=misses.get(account),recent=seen&&now-seen.since<lockFor?seen:{count:0,since:now};
 if(recent.count>=tries)throw failure('Too many wrong PINs. Wait five minutes, or use the UniFi Protect app.',429);
 const hash=value=>createHash('sha256').update(String(value)).digest();
 if(timingSafeEqual(hash(given??''),hash(pin))){misses.delete(account);return;}
 misses.set(account,{count:recent.count+1,since:recent.since});
 throw failure('That PIN isn’t right.',403);
}

// The count every copy of the server shares. An attempt is written down before the PIN is looked at, under the hash of a
// random ticket, and only the ticket takes it back after the right PIN: someone signed in who calls the database directly
// can add attempts but never erase them. If the database can't be reached the alarm can still be turned off.
async function countPin(authorization){
 const backend=backendConfig(process.env),ticket=randomBytes(32).toString('hex');
 const call=async request=>{
  const response=await fetch(backend.url+'/rest/v1/rpc/hearth_pin_attempt',{method:'POST',redirect:'error',signal:AbortSignal.timeout(3000),
   headers:{'Content-Type':'application/json',apikey:backend.publicKey,Authorization:authorization},body:JSON.stringify(request)});
  if(!response.ok)throw Error('The PIN count refused.');
  return response.json();
 };
 let allowed=true;
 try{allowed=await call({p_ticket_hash:createHash('sha256').update(ticket).digest('hex')});}
 catch(error){console.error('PIN count unavailable',error.name);return async()=>{};}
 if(allowed!==true)throw failure('Too many wrong PINs. Wait five minutes, or use the UniFi Protect app.',429);
 return ()=>call({p_ticket:ticket}).catch(()=>{});
}

const ask=(config,path,options={})=>fetch(config.root+'/api/'+path,{
 method:options.body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(options.wait||6000),
 headers:{Authorization:'Bearer '+config.token,...options.body?{'Content-Type':'application/json'}:{}},
 body:options.body?JSON.stringify(options.body):undefined
});
async function readState(config,entity){
 try{const response=await ask(config,'states/'+entity);const body=response.ok?await response.json():null,since=Date.parse(body?.last_changed);
  return {state:String(body?.state??''),age:Number.isFinite(since)?Math.max(0,Math.round((Date.now()-since)/1000)):null};}
 catch{return {state:'',age:null};}
}
export const readAlarms=config=>Promise.all(config.alarms.map(async({name,entity},id)=>{
 const {state:value,age}=await readState(config,entity),state=alarmState(value);
 // How long a countdown has been running, in seconds, so Hearth can say how much of it is left.
 return {id,name,state,...['arming','pending'].includes(state)&&age!=null?{age}:{}};
}));

async function picture(config,id,res){
 const camera=/^\d{1,2}$/.test(id)?config.cameras[Number(id)]:null;
 if(!camera)throw failure('No such camera.',404);
 const response=await ask(config,`camera_proxy/${camera.entity}?width=1280&height=720`,{wait:9000}).catch(()=>null);
 const type=response?.headers.get('content-type')?.split(';')[0].trim();
 if(!response?.ok||!['image/jpeg','image/png','image/webp'].includes(type))throw failure('No picture from this camera.',502);
 const image=Buffer.from(await response.arrayBuffer());
 if(!image.length||image.length>maxImage)throw failure('No picture from this camera.',502);
 res.setHeader('Content-Type',type);res.statusCode=200;return res.end(image);
}

// Live video goes straight from the house to the page. Home Assistant only introduces the two, over a socket this
// opens with the key and closes once the introductions are made; the video carries on without it.
const waitFor=8000,quietFor=500,maxOffer=60_000;
function askSocket(config,command,onEvent){
 return new Promise((resolve,reject)=>{
  const socket=new WebSocket(config.root.replace(/^http/,'ws')+'/api/websocket');let quiet=null;
  const finish=(error,value)=>{clearTimeout(limit);clearTimeout(quiet);try{socket.close();}catch{/* Already closed. */}if(error)reject(error);else resolve(value);};
  const limit=setTimeout(()=>finish(Error('timeout')),waitFor);
  socket.onerror=()=>finish(Error('socket'));socket.onclose=()=>finish(Error('closed'));
  socket.onmessage=({data})=>{
   let message;try{message=JSON.parse(data);}catch{return finish(Error('unreadable'));}
   if(message.type==='auth_required')return socket.send(JSON.stringify({type:'auth',access_token:config.token}));
   if(message.type==='auth_ok')return socket.send(JSON.stringify({id:1,...command}));
   if(message.type==='auth_invalid'||message.type==='result'&&!message.success)return finish(Error('refused'));
   if(message.type==='result'&&!onEvent)return finish(null,message.result);
   if(message.type!=='event'||!onEvent)return;
   try{const done=onEvent(message.event);if(done){clearTimeout(quiet);quiet=setTimeout(()=>finish(null,done),quietFor);}}
   catch(error){finish(error);}
  };
 });
}
async function live(config,{camera:id,offer}){
 const camera=Number.isInteger(id)?config.cameras[id]:null;
 if(!camera)throw failure('No such camera.',404);
 try{
  if(offer===undefined){
   const answer=await askSocket(config,{type:'camera/webrtc/get_client_config',entity_id:camera.entity});
   return {iceServers:answer?.configuration?.iceServers||[]};
  }
  if(typeof offer!=='string'||!offer.startsWith('v=0')||offer.length>maxOffer)throw failure('Unknown request.',400);
  const reply={answer:'',candidates:[]};
  // Ways to connect follow the answer one by one; half a second of silence means that was all of them.
  return await askSocket(config,{type:'camera/webrtc/offer',entity_id:camera.entity,offer},event=>{
   if(event.type==='error')throw Error('refused');
   if(event.type==='answer')reply.answer=event.answer;
   if(event.type==='candidate')reply.candidates.push(event.candidate);
   return reply.answer?reply:null;
  });
 }catch(error){throw error.status?error:failure('No live video from this camera.',502);}
}

async function change(config,user,body,authorization){
 const {action,alarm:id,pin}=body&&typeof body==='object'?body:{};
 const before=await readAlarms(config);
 if(action==='arm'){
  const chosen=Number.isInteger(id)?config.alarms[id]:null;
  if(!chosen)throw failure('Choose which alarm to arm.',400);
  if(before.some(alarm=>active(alarm.state)))throw failure('The alarm is already on. Disarm it first.',409);
  if(before[id].state!=='disarmed')throw failure('Hearth can’t reach that alarm. Use the UniFi Protect app.',502);
  if(!(await ask(config,'services/alarm_control_panel/alarm_arm_away',{body:{entity_id:chosen.entity}})).ok)throw failure('The alarm didn’t arm. Use the UniFi Protect app.',502);
 }else if(action==='disarm'){
  const right=await countPin(authorization);
  checkPin(user.id,pin,config.pin);await right();
  // One press turns everything off, including an alarm whose state can't be read.
  const off=config.alarms.filter((_,index)=>before[index].state!=='disarmed').map(alarm=>alarm.entity);
  if(off.length&&!(await ask(config,'services/alarm_control_panel/alarm_disarm',{body:{entity_id:off}})).ok)throw failure('The alarm didn’t disarm. Use the UniFi Protect app.',502);
 }else throw failure('Unknown request.',400);
 return readAlarms(config);
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization');
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'});}
 const config=securityConfig(process.env);
 let user;
 try{user=await verifiedHearthUser(req);}
 catch{return res.status(503).json({error:'Could not verify your Hearth account. Try again.'});}
 if(!user)return res.status(401).json({error:'Sign in to see Security.'});
 if(!config.root||!config.token||!config.pin||!config.owner||!config.alarms.length)return res.status(200).json({status:'setup'});
 if(!user.email_confirmed_at||String(user.email||'').toLowerCase()!==config.owner)return res.status(403).json({error:'Security is only available to the household’s main account.'});
 try{
  if(req.method==='GET'&&req.query?.camera!=null)return await picture(config,String(req.query.camera),res);
  if(req.method==='POST'&&req.body?.action==='live')return res.status(200).json(await live(config,req.body));
  const alarms=req.method==='POST'?await change(config,user,req.body,req.headers.authorization):await readAlarms(config);
  return res.status(200).json({status:'ready',alarms,cameras:config.cameras.map(({name},id)=>({id,name}))});
 }catch(error){
  return res.status(error.status||502).json({error:error.status?error.message:'Hearth can’t reach Home Assistant. Use the UniFi Protect app.'});
 }
}
