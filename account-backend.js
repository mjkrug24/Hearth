import {SupabaseClient} from './supabase-client.js';

const cacheKey='hearth-backend-config-v1';
const supported=value=>value?.provider==='pocketbase'||value?.provider==='supabase'&&typeof value.url==='string'&&typeof value.publicKey==='string';

function unavailable(){
 const error='Hosted sign-in is unavailable. You can keep using Hearth on this device.';
 const fail=async()=>{throw Error(error);};
 return {provider:'unavailable',client:{isAuthenticated:()=>false,user:()=>null,getUrl:()=>'',login:fail,register:fail,resetPassword:fail}};
}

export async function loadAccountBackend(pocketbase,{request=fetch,storage=globalThis.localStorage}={}){
 let cached=null;
 try{cached=JSON.parse(storage?.getItem(cacheKey));}catch{}
 let config=supported(cached)?cached:{provider:'pocketbase'};
 try{
  const response=await request('/api/backend-config',{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(response.ok){
   const supplied=await response.json();
   if(supported(supplied)){
    config=supplied;
    try{storage?.setItem(cacheKey,JSON.stringify(config));}catch{}
   }
  }else if(response.status===503){
   const body=await response.json().catch(()=>null);
   if(body?.provider==='unavailable')return unavailable();
  }
 }catch{}
 if(config.provider==='supabase'){
  try{return {provider:'supabase',client:new SupabaseClient(config),emailAuth:config.emailAuth===true};}
  catch{return unavailable();}
 }
 return {provider:'pocketbase',client:pocketbase};
}
