import {guard,configured,calendarTokens,clearTokens,google,hostedMode} from '../_lib/google.js';

export default async function handler(req,res){
 try{
  guard(req,res);
  if(req.method==='DELETE'){
   clearTokens(res);
   return res.status(204).end();
  }
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  const credentials=await calendarTokens(req);
  let account=null;
  if(credentials){
   try{account=(await google(req,res,'/calendars/primary')).id;}
   catch(e){
    if(!hostedMode()||![401,403].includes(e.status))throw e;
    clearTokens(res);
   }
  }
  const members=(process.env.HOUSEHOLD_MEMBERS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  const email=account?.toLowerCase();
  const member=members.includes(email);
  return res.status(200).json({
   connected:!!account,configured:configured(),account,members:member?members:[],
   partner:member?members.find(x=>x!==email)||null:null,
   householdConfigured:!!(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY&&members.length)
  });
 }catch(e){return res.status(e.status||500).json({error:e.message});}
}
