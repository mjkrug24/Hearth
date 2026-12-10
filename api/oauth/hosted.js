import {backendConfig} from '../backend-config.js';
import {clearTokens,failure,guard,hostedMode,refreshGoogleToken,storeTokens} from '../_lib/google.js';

const calendarScope='https://www.googleapis.com/auth/calendar';

async function connectCalendar(session,res){
 const refreshToken=session.provider_refresh_token;
 if(typeof refreshToken!=='string'||!refreshToken)return false;
 const identities=Array.isArray(session.user.identities)?session.user.identities:[];
 const googleIds=identities.filter(identity=>identity?.provider==='google').map(identity=>identity.identity_data?.sub||identity.id);
 if(!googleIds.length)return false;

 // These tokens come directly from Supabase's code exchange. Confirm the
 // refresh grant works with Hearth's Google client and identifies the same user.
 const signal=AbortSignal.timeout(5000);
 const fresh=await refreshGoogleToken(refreshToken,signal);
 if(typeof fresh.scope!=='string'||!fresh.scope.split(/\s+/).includes(calendarScope))return false;
 const response=await fetch('https://www.googleapis.com/userinfo/v2/me',{
  headers:{Authorization:'Bearer '+fresh.access_token},redirect:'error',signal
 });
 if(!response.ok)return false;
 const profile=await response.json();
 if(typeof profile?.id!=='string'||!googleIds.includes(profile.id))return false;
 storeTokens(res,{
  access_token:fresh.access_token,refresh_token:fresh.refresh_token||refreshToken,expiry:fresh.expiry,
  hearthAccountId:session.user.id
 });
 return true;
}

export default async function handler(req,res){
 try{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST'){
   res.setHeader('Allow','POST');
   throw failure('Method not allowed.',405);
  }
  guard(req,res);
  if(!hostedMode())throw failure('Hosted sign-in is unavailable.',404);
  const {auth_code,code_verifier}=req.body||{};
  if(typeof auth_code!=='string'||!/^[A-Za-z0-9._~-]{1,512}$/.test(auth_code)||
   typeof code_verifier!=='string'||!/^[A-Za-z0-9._~-]{43,128}$/.test(code_verifier)){
   throw failure('Invalid Hearth sign-in callback. Start sign-in again.');
  }
  const config=backendConfig(process.env);
  const result=await fetch(config.url+'/auth/v1/token?grant_type=pkce',{
   method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey},redirect:'error',
   signal:AbortSignal.timeout(9000),body:JSON.stringify({auth_code,code_verifier})
  });
  if(!result.ok){
   if(result.status===429)throw failure('Too many sign-in attempts. Wait a moment and try again.',429);
   if(result.status<500)throw failure('Hearth could not complete this sign-in. Start sign-in again.',400);
   throw failure('Hosted sign-in is temporarily unavailable.',502);
  }
  const session=await result.json();
  if(typeof session?.access_token!=='string'||!session.access_token||
   typeof session.refresh_token!=='string'||!session.refresh_token||typeof session.user?.id!=='string'||!session.user.id){
   throw failure('Hearth did not receive a complete sign-in session.',502);
  }
  const calendarConnected=config.googleCalendar&&await connectCalendar(session,res).catch(()=>false);
  if(!calendarConnected)clearTokens(res);
  return res.status(200).json({
   access_token:session.access_token,refresh_token:session.refresh_token,expires_at:session.expires_at,expires_in:session.expires_in,
   user:{id:session.user.id,email:session.user.email},calendarConnected:!!calendarConnected
  });
 }catch(e){return res.status(e.status||502).json({error:e.status?e.message:'Hosted sign-in is temporarily unavailable.'});}
}
