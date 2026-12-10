import {isPublicSupabaseKey} from '../supabase-client.js';

export function googleConfigured(env){
 return Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.TOKEN_ENCRYPTION_KEY&&env.APP_BASE_URL);
}

export function backendConfig(env){
 const provider=env.HEARTH_BACKEND||'pocketbase';
 if(provider==='pocketbase')return {provider};
 if(provider!=='supabase')throw Error('Hearth backend has an invalid provider.');
 const publicKey=(env.SUPABASE_PUBLISHABLE_KEY||env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY||'').trim();
 const url=new URL(env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL||'');
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(!(url.protocol==='https:'||local&&url.protocol==='http:')||url.pathname!=='/'||url.username||url.password||url.search||url.hash||!isPublicSupabaseKey(publicKey)){
  throw Error('Hearth hosted sync needs a Supabase project URL and a publishable key.');
 }
 return {provider,url:url.origin,publicKey,emailAuth:env.HEARTH_EMAIL_AUTH==='true',
  ...(googleConfigured(env)?{googleCalendar:true}:{})};
}

export default function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){
  res.setHeader('Allow','GET');
  return res.status(405).json({error:'Method not allowed'});
 }
 try{return res.status(200).json(backendConfig(process.env));}
 catch{return res.status(503).json({provider:'unavailable',error:'Hearth hosted sync is being configured.'});}
}
