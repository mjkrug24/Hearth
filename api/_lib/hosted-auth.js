import {backendConfig} from '../backend-config.js';

export async function verifiedHearthUser(req){
 const authorization=req.headers.authorization;
 if(typeof authorization!=='string'||!/^Bearer [A-Za-z0-9._-]+$/i.test(authorization))return null;
 const config=backendConfig(process.env);
 if(config.provider!=='supabase')return null;
 const response=await fetch(config.url+'/auth/v1/user',{
  headers:{apikey:config.publicKey,Authorization:authorization},redirect:'error',signal:AbortSignal.timeout(8000)
 });
 if([401,403].includes(response.status))return null;
 if(!response.ok)throw Error('Could not verify the Hearth session.');
 return response.json();
}
