import {createHash,timingSafeEqual} from 'node:crypto';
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

// Wrong PINs are counted per account. Each running copy of the server keeps its own count, so this slows guessing
// down rather than stopping it: a signed-in Hearth account is the first lock, and the PIN is the second.
const misses=new Map();
export function checkPin(account,given,pin,now=Date.now()){
 const seen=misses.get(account),recent=seen&&now-seen.since<lockFor?seen:{count:0,since:now};
 if(recent.count>=tries)throw failure('Too many wrong PINs. Wait five minutes, or use the UniFi Protect app.',429);
 const hash=value=>createHash('sha256').update(String(value)).digest();
 if(timingSafeEqual(hash(given??''),hash(pin))){misses.delete(account);return;}
 misses.set(account,{count:recent.count+1,since:recent.since});
 throw failure('That PIN isn’t right.',403);
}

const ask=(config,path,options={})=>fetch(config.root+'/api/'+path,{
 method:options.body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(options.wait||6000),
 headers:{Authorization:'Bearer '+config.token,...options.body?{'Content-Type':'application/json'}:{}},
 body:options.body?JSON.stringify(options.body):undefined
});
async function readState(config,entity){
 try{const response=await ask(config,'states/'+entity);return response.ok?String((await response.json())?.state??''):'';}
 catch{return '';}
}
const readAlarms=config=>Promise.all(config.alarms.map(async({name,entity},id)=>({id,name,state:alarmState(await readState(config,entity))})));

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

async function change(config,user,body){
 const {action,alarm:id,pin}=body&&typeof body==='object'?body:{};
 const before=await readAlarms(config);
 if(action==='arm'){
  const chosen=Number.isInteger(id)?config.alarms[id]:null;
  if(!chosen)throw failure('Choose which alarm to arm.',400);
  if(before.some(alarm=>active(alarm.state)))throw failure('The alarm is already on. Disarm it first.',409);
  if(before[id].state!=='disarmed')throw failure('Hearth can’t reach that alarm. Use the UniFi Protect app.',502);
  if(!(await ask(config,'services/alarm_control_panel/alarm_arm_away',{body:{entity_id:chosen.entity}})).ok)throw failure('The alarm didn’t arm. Use the UniFi Protect app.',502);
 }else if(action==='disarm'){
  checkPin(user.id,pin,config.pin);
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
  const alarms=req.method==='POST'?await change(config,user,req.body):await readAlarms(config);
  return res.status(200).json({status:'ready',alarms,cameras:config.cameras.map(({name},id)=>({id,name}))});
 }catch(error){
  return res.status(error.status||502).json({error:error.status?error.message:'Hearth can’t reach Home Assistant. Use the UniFi Protect app.'});
 }
}
