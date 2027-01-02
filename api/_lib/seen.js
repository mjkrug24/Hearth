import {backendConfig} from '../backend-config.js';

// UniFi Protect calls this when a camera recognizes someone. The address it was given names the household; the names go
// straight on to that household's open displays and are not kept or logged.
export function namesIn(body){
 const triggers=body?.alarm?.triggers;
 const names=(Array.isArray(triggers)?triggers:[]).filter(trigger=>trigger?.key==='face_known'&&typeof trigger.value==='string')
  .map(trigger=>trigger.value.trim().slice(0,80)).filter(Boolean);
 return [...new Set(names)].slice(0,6);
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed.'});}
 const link=req.query?.to;
 if(typeof link!=='string'||!/^[a-f0-9]{32}$/.test(link))return res.status(404).json({error:'Not found.'});
 const names=namesIn(req.body);
 // Protect's own test names nobody.
 if(!names.length)return res.status(200).json({ok:true,names:0});
 let backend;
 try{backend=backendConfig(process.env);}catch{backend=null;}
 if(backend?.provider!=='supabase')return res.status(503).json({error:'This needs hosted sync.'});
 try{
  const response=await fetch(backend.url+'/rest/v1/rpc/hearth_face_seen',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
   headers:{'Content-Type':'application/json',apikey:backend.publicKey},body:JSON.stringify({p_link:link,p_names:names})});
  if(!response.ok)throw Error('refused');
  return await response.json()===true?res.status(200).json({ok:true,names:names.length}):res.status(404).json({error:'Not found.'});
 }catch{return res.status(502).json({error:'Hearth couldn’t pass that on.'});}
}
