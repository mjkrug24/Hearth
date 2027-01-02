import {verifiedHearthUser} from './_lib/hosted-auth.js';
import security from './_lib/security.js';
import notify from './_lib/notify.js';
import seen from './_lib/seen.js';

const requestSite='https://request.krugcloud.com';
const plexWeb='https://app.plex.tv/desktop';
const limit=6;
const statusByRequest={1:'Pending',2:'Approved',3:'Declined',4:'Failed',5:'Completed'};
const statusByMedia={2:'Pending',3:'Processing',4:'Partially available',5:'Ready'};
const text=(value,length=160)=>typeof value==='string'?value.trim().slice(0,length):'';
const positiveId=value=>/^[1-9]\d*$/.test(String(value))&&Number.isSafeInteger(Number(value));
const rows=items=>({status:'ready',items});
const missing=()=>({status:'setup',items:[]});

function serviceRoot(value){
 const url=new URL(value);
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(url.protocol!=='https:'&&!(local&&url.protocol==='http:')||url.username||url.password||url.search||url.hash){
  throw Error('Invalid media service origin.');
 }
 return url.href.replace(/\/+$/,'');
}

async function readService(url,headers,signal){
 const response=await fetch(url,{headers:{Accept:'application/json',...headers},redirect:'error',signal});
 if(!response.ok)throw Error('Media service unavailable.');
 return response.json();
}

function requestStatus(request){
 if([3,4].includes(request.status))return statusByRequest[request.status];
 const mediaStatus=request.is4k?request.media.status4k:request.media.status;
 return statusByMedia[mediaStatus]||statusByRequest[request.status]||'Requested';
}

async function requests(env,signal){
 if(!env.MEDIA_REQUESTS_API_KEY)return missing();
 const root=serviceRoot(env.MEDIA_REQUESTS_URL||requestSite);
 const filterUser=env.MEDIA_REQUESTS_USER_ID?.trim();
 if(filterUser&&!positiveId(filterUser))throw Error('Invalid requests user.');
 const params=new URLSearchParams({take:String(limit),skip:'0',sort:'modified',filter:'all'});
 if(filterUser)params.set('requestedBy',filterUser);
 const headers={'X-Api-Key':env.MEDIA_REQUESTS_API_KEY};
 const data=await readService(root+'/api/v1/request?'+params,headers,signal);
 if(!Array.isArray(data?.results))throw Error('Invalid requests response.');
 const valid=data.results.filter(entry=>positiveId(entry?.id)&&positiveId(entry.media?.tmdbId)&&
  ['movie','tv'].includes(entry.type)&&(!filterUser||Number(entry.requestedBy?.id)===Number(filterUser))).slice(0,limit);
 const details=new Map();
 return rows(await Promise.all(valid.map(async request=>{
  const slug=request.type+'/'+Number(request.media.tmdbId);
  if(!details.has(slug))details.set(slug,readService(root+'/api/v1/'+slug,headers,signal).catch(()=>null));
  const media=await details.get(slug);
  return {
   title:text(media?.title||media?.name||request.media.title||request.media.name)||'Request #'+Number(request.id),
   detail:request.type==='movie'?'Movie':'TV show',
   status:requestStatus(request),
   href:root+'/'+slug
  };
 })));
}

async function watching(env,signal){
 if(!env.MEDIA_PLEX_URL||!env.MEDIA_PLEX_TOKEN)return missing();
 const root=serviceRoot(env.MEDIA_PLEX_URL);
 const headers={'X-Plex-Token':env.MEDIA_PLEX_TOKEN,'X-Plex-Client-Identifier':'hearth-media','X-Plex-Product':'Hearth'};
 const [feed,identity]=await Promise.all([
  readService(root+'/hubs/continueWatching?count='+limit,headers,signal),
  readService(root+'/identity',headers,signal).catch(()=>null)
 ]);
 const container=feed?.MediaContainer;
 if(!container||typeof container!=='object')throw Error('Invalid Plex response.');
 const hub=Array.isArray(container.Hub)?container.Hub.find(item=>item?.hubIdentifier==='home.continue')||container.Hub[0]:null;
 const items=container.Metadata||hub?.Metadata||[];
 if(!Array.isArray(items))throw Error('Invalid Plex items.');
 const machine=text(identity?.MediaContainer?.machineIdentifier||container.machineIdentifier);
 return rows(items.filter(item=>['episode','movie'].includes(item?.type)&&text(item.title)).slice(0,limit).map(item=>{
  const showTitle=item.type==='episode'?text(item.grandparentTitle):'';
  const id=String(item.ratingKey??'');
  const href=/^[A-Za-z0-9-]+$/.test(machine)&&/^\d+$/.test(id)?
   plexWeb+'/#!/server/'+machine+'/details?key='+encodeURIComponent('/library/metadata/'+id):plexWeb;
  const progress=Number(item.duration)>0&&Number(item.viewOffset)>0?
   Math.min(100,Math.round(100*Number(item.viewOffset)/Number(item.duration))):null;
  const detail=showTitle?text(item.title):item.type==='episode'?'Episode':'Movie';
  return {title:showTitle||text(item.title),detail,progress,href};
 }));
}

export default async function handler(req,res){
 // Security, notifications and recognized faces share this function: the hosting plan allows twelve.
 if(req.query?.hearthNotify==='1')return notify(req,res);
 if(req.query?.hearthSeen==='1')return seen(req,res);
 if(req.query?.hearthSecurity==='1')return security(req,res);
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Authorization');
 if(req.method!=='GET'){
  res.setHeader('Allow','GET');
  return res.status(405).json({error:'Method not allowed.'});
 }
 const owner=process.env.MEDIA_OWNER_EMAIL?.trim().toLowerCase();
 if(!owner)return res.status(200).json({requests:missing(),watching:missing()});
 let user;
 try{user=await verifiedHearthUser(req);}
 catch{return res.status(503).json({error:'Could not verify your Hearth account. Try refreshing.'});}
 if(!user)return res.status(401).json({error:'Sign in to view your media activity.'});
 if(!user.email_confirmed_at||text(user.email,254).toLowerCase()!==owner){
  return res.status(403).json({error:'Media activity is available to its configured Hearth account.'});
 }
 const signal=AbortSignal.timeout(8000);
 const unavailable=()=>({status:'unavailable',items:[]});
 const [requestActivity,watchActivity]=await Promise.all([
  requests(process.env,signal).catch(unavailable),
  watching(process.env,signal).catch(unavailable)
 ]);
 return res.status(200).json({requests:requestActivity,watching:watchActivity});
}
