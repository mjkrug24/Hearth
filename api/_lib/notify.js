import webpush from 'web-push';
import {backendConfig} from '../backend-config.js';
import {readAlarms,securityConfig} from './security.js';

// Sends notifications to the phones that asked for them. The database's schedule calls this with a key only the
// database has; the key is passed back with each question, so nothing here can be read or sent without it.
const allowed=/^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const and=(names,most=4)=>{
 const shown=names.slice(0,most),more=names.length-shown.length;
 return shown.join(', ')+(more?` and ${more} more`:'');
};
const count=(n,word)=>`${n} ${word}${n===1?'':'s'}`;

// The morning summary, or null when there is nothing to say.
export function morning({today,tasks=[],food=[]}){
 const lines=[],late=tasks.filter(task=>task.due<today).length,named=task=>task.name+(task.person?` (${task.person})`:'');
 if(tasks.length)lines.push(`${count(tasks.length,'task')} due${late?`, ${late} overdue`:''}: ${and(tasks.map(named))}`);
 const now=food.filter(item=>item.expires<=today),next=food.filter(item=>item.expires>today);
 if(now.length)lines.push(`Use today: ${and(now.map(item=>item.name))}`);
 if(next.length)lines.push(`Use by tomorrow: ${and(next.map(item=>item.name))}`);
 return lines.length?{title:'Today at home',body:lines.join('\n'),tag:'morning',url:tasks.length?'/#tasks':'/#shopping'}:null;
}
export const alarmMessage=names=>({title:`${and(names)} alarm is going off`,body:'Tap to see the cameras.',tag:'alarm',url:'/#security',urgent:true});
const greeting={title:'Notifications are on',body:'Hearth will let you know here.',tag:'hello',url:'/'};

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed.'});}
 const secret=req.headers['x-hearth-notify'];
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))return res.status(403).json({error:'Not allowed.'});
 let backend;
 try{backend=backendConfig(process.env);}catch{backend=null;}
 if(backend?.provider!=='supabase')return res.status(503).json({error:'Notifications need hosted sync.'});
 const ask=async request=>{
  const response=await fetch(backend.url+'/rest/v1/rpc/hearth_notify',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
   headers:{'Content-Type':'application/json',apikey:backend.publicKey},body:JSON.stringify({p_secret:secret,p_request:request})});
  if(!response.ok)throw Object.assign(Error('Notification store refused.'),{status:response.status});
  return response.json();
 };
 try{
  const config=securityConfig(process.env),alarmReady=config.root&&config.token&&config.owner&&config.alarms.length>0;
  const work=await ask({action:'work',owner:config.owner});
  let keys=work.keys;
  if(!keys.publicKey)keys=(await ask({action:'keys',...webpush.generateVAPIDKeys()})).keys;
  const gone=[];let sent=0,failed=0;
  const send=async(device,message)=>{
   if(!allowed.test(device.endpoint)){gone.push(device.endpoint);return;}
   const {urgent,...content}=message;
   for(let attempt=0;;attempt++)try{
    await webpush.sendNotification({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth}},JSON.stringify({...content,urgent:!!urgent}),{
     TTL:urgent?900:6*3600,urgency:urgent?'high':'normal',timeout:5000,
     vapidDetails:{subject:new URL(process.env.APP_BASE_URL||'https://hearth.krugcloud.com').origin.replace(/^http:/,'https:'),...keys}});
    sent++;return;
   }catch(error){
    if([404,410].includes(error.statusCode)){gone.push(device.endpoint);return;}
    if(attempt>=1){failed++;console.error('Notification not delivered',error.statusCode||error.code||'');return;}
   }
  };
  const alarms=async()=>{
   if(!work.watchAlarm||!alarmReady)return;
   const {started,devices}=await ask({action:'alarms',owner:config.owner,alarms:(await readAlarms(config)).map(({name,state})=>({name,state}))});
   if(started.length)await Promise.all(devices.map(device=>send(device,alarmMessage(started))));
  };
  // One part failing never holds back the others.
  const parts=await Promise.allSettled([alarms(),
   ...work.greetings.map(device=>send(device,greeting)),
   ...work.mornings.map(device=>{const message=morning(device);return message?send(device,message):null;})]);
  if(gone.length)await ask({action:'gone',endpoints:gone}).catch(()=>{});
  const broken=parts.some(part=>part.status==='rejected');
  return res.status(broken?502:200).json({sent,failed,removed:gone.length});
 }catch(error){
  return res.status(error.status===403?403:502).json({error:error.status===403?'Not allowed.':'Hearth couldn’t send notifications.'});
 }
}
