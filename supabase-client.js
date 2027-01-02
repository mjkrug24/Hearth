const flowParameter='hearth_auth';
const oneDay=24*60*60*1000;
const calendarScope='https://www.googleapis.com/auth/calendar';
const expirationCodes=new Set(['refresh_token_not_found','refresh_token_already_used','session_not_found','user_not_found','invalid_grant']);

function projectUrl(value){
 const url=new URL(value);
 const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if((url.protocol!=='https:'&&!(loopback&&url.protocol==='http:'))||
    url.username||url.password||url.pathname!=='/'||url.search||url.hash){
  throw Error('Invalid Hearth cloud project URL.');
 }
 return url.origin;
}

function storage(){
 try{return globalThis.localStorage||null;}catch{return null;}
}

function readStored(store,key){
 try{return JSON.parse(store?.getItem(key)||'null');}catch{return null;}
}

function base64Url(bytes){
 return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

function expiredError(){
 const error=Error('Your Hearth sign-in expired. Sign out and sign in again to sync your saved changes.');
 error.status=401;
 return error;
}

function validSession(value){
 return typeof value?.token==='string'&&!!value.token&&typeof value.refreshToken==='string'&&!!value.refreshToken&&
   Number.isFinite(value.expiresAt)&&typeof value.record?.id==='string'&&!!value.record.id;
}

function authResponse(result,recovery=false){
 if(typeof result?.access_token!=='string'||typeof result.refresh_token!=='string'||typeof result.user?.id!=='string'){
  throw Error('Hearth cloud did not return a complete sign-in session.');
 }
 const expiresAt=Number(result.expires_at)||Math.floor(Date.now()/1000)+(Number(result.expires_in)||3600);
 return {token:result.access_token,refreshToken:result.refresh_token,expiresAt,record:result.user,recovery};
}

export class SupabaseClient{
 constructor({url,publicKey,googleCalendar=false}){
  this.provider='supabase';
  this.url=projectUrl(url);
  this.publicKey=typeof publicKey==='string'?publicKey.trim():null;
  if(!isPublicSupabaseKey(this.publicKey))throw Error('Hearth cloud requires a publishable API key.');
  this.googleCalendar=googleCalendar===true;
  this.storage=storage();
  this.storageKey='hearth-supabase-auth:'+this.url;
  const cached=readStored(this.storage,this.storageKey);
  this.auth=validSession(cached)?cached:null;
  this.persisted=!!this.auth;
  this.generation=0;
  this.refreshTask=null;
  this.failedRefreshToken=null;
 }

 getUrl(){return this.url;}
 setUrl(){return this.url;}
 getAuth(){return this.auth;}
 isAuthenticated(){return !!this.auth;}
 user(){return this.auth?.record||null;}

 saveAuth(auth){
  this.auth=auth;
  this.failedRefreshToken=null;
  this.persisted=false;
  try{
   this.storage?.setItem(this.storageKey,JSON.stringify(auth));
   this.persisted=!!this.storage;
  }catch{/* The session can still be used while this tab stays open. */}
  return auth;
 }

 async request(path,{method='POST',body,token,signal}={}){
  const headers={'Content-Type':'application/json',apikey:this.publicKey};
  if(token)headers.Authorization='Bearer '+token;
  const timeout=AbortSignal.timeout(15000);
  const response=await fetch(this.url+path,{
   method,headers,signal:signal?AbortSignal.any([signal,timeout]):timeout,
   redirect:'error',body:body===undefined?undefined:JSON.stringify(body)
  });
  const data=response.status===204?null:await response.json().catch(()=>null);
  if(!response.ok){
   const error=Error(data?.message||data?.msg||data?.error_description||data?.error||`Hearth cloud request failed (${response.status}).`);
   error.status=response.status;
   error.code=data?.code||data?.error_code||data?.error;
   throw error;
  }
  return data;
 }

 async login(email,password){
  const generation=++this.generation;
  const result=await this.request('/auth/v1/token?grant_type=password',{body:{email:email.trim(),password}});
  if(generation!==this.generation)throw Error('Your Hearth sign-in changed. Please try again.');
  return this.saveAuth(authResponse(result));
 }

 async register(email,password){
  const generation=++this.generation;
  const flow=await this.createFlow('signup');
  try{
   const result=await this.request('/auth/v1/signup?'+new URLSearchParams({redirect_to:flow.redirectTo}),{
    body:{email:email.trim(),password,code_challenge:flow.challenge,code_challenge_method:'s256'}
   });
   if(generation!==this.generation)throw Error('Your Hearth sign-in changed. Please try again.');
   if(!result?.access_token)return {confirmationRequired:true};
   this.storage.removeItem(flow.key);
   return this.saveAuth(authResponse(result));
  }catch(error){this.storage.removeItem(flow.key);throw error;}
 }

 logout(){
  const previous=this.auth;
  ++this.generation;
  this.auth=null;
  this.refreshTask=null;
  if(this.persisted){
   const cached=readStored(this.storage,this.storageKey);
   try{if(cached?.record?.id===previous?.record?.id)this.storage.removeItem(this.storageKey);}catch{/* Storage may have been disabled. */}
  }
  this.persisted=false;
  if(previous?.token)this.request('/auth/v1/logout?scope=local',{token:previous.token}).catch(()=>{});
 }

 async createFlow(kind){
  if(!this.storage||!globalThis.crypto?.subtle)throw Error('Open Hearth in a secure browser window with storage enabled to sign in.');
  const verifier=base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const id=crypto.randomUUID();
  const prefix=this.storageKey+':flow:';
  for(let index=this.storage.length-1;index>=0;index--){
   const key=this.storage.key(index);
   if(key?.startsWith(prefix)&&readStored(this.storage,key)?.expiresAt<Date.now())this.storage.removeItem(key);
  }
  const key=prefix+id;
  this.storage.setItem(key,JSON.stringify({verifier,kind,expiresAt:Date.now()+(kind==='google'?20*60*1000:oneDay)}));
  const redirect=new URL('/',location.origin);
  redirect.searchParams.set(flowParameter,id);
  return {challenge,redirectTo:redirect.href,key};
 }

 async startGoogle(){
  const flow=await this.createFlow('google');
  const params=new URLSearchParams({provider:'google',redirect_to:flow.redirectTo,code_challenge:flow.challenge,code_challenge_method:'s256'});
  if(this.googleCalendar){
   params.set('scopes',calendarScope);
   params.set('access_type','offline');
   params.set('prompt','consent');
  }
  location.assign(this.url+'/auth/v1/authorize?'+params);
 }

 async exchangeGoogleCode(body){
  const response=await fetch('/api/oauth/hosted',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
   cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000)
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw Error(result?.error||'Google sign-in could not be completed. Please try again.');
  return result;
 }

 async completeAuthCallback(){
  const callback=new URL(location.href);
  const id=callback.searchParams.get(flowParameter);
  if(!id)return this.auth?.recovery?{recovery:true}:null;
  const code=callback.searchParams.get('code');
  const error=callback.searchParams.get('error')||new URLSearchParams(callback.hash.slice(1)).get('error');
  const key=this.storageKey+':flow:'+id;
  const flow=readStored(this.storage,key);
  for(const name of [flowParameter,'code','state','error','error_code','error_description'])callback.searchParams.delete(name);
  callback.hash='';
  history.replaceState(history.state,'',callback);
  if(error){
   this.storage?.removeItem(key);
   throw Error('Hearth sign-in was not completed. Start the sign-in or password reset again.');
  }
  if(!code||!flow||flow.expiresAt<Date.now()){
   this.storage?.removeItem(key);
   throw Error('This sign-in link is no longer valid here. Start again in this browser.');
  }
  const generation=++this.generation;
  try{
   const body={auth_code:code,code_verifier:flow.verifier};
   const result=flow.kind==='google'&&this.googleCalendar?await this.exchangeGoogleCode(body):
    await this.request('/auth/v1/token?grant_type=pkce',{body});
   if(generation!==this.generation)throw Error('Your Hearth sign-in changed. Please try again.');
   const recovery=flow.kind==='recovery';
   this.saveAuth(authResponse(result,recovery));
   return {recovery};
  }finally{this.storage?.removeItem(key);}
 }

 async resetPassword(email){
  const flow=await this.createFlow('recovery');
  try{
   await this.request('/auth/v1/recover?'+new URLSearchParams({redirect_to:flow.redirectTo}),{
    body:{email:email.trim(),code_challenge:flow.challenge,code_challenge_method:'s256'}
   });
  }catch(error){this.storage.removeItem(flow.key);throw error;}
 }

 async updatePassword(password){
  const generation=this.generation,auth=await this.session(null,generation);
  const record=await this.request('/auth/v1/user',{method:'PUT',body:{password},token:auth.token});
  this.assertAccount(generation,auth.record.id);
  if(record?.id!==auth.record.id)throw Error('Hearth cloud did not confirm the password change.');
  this.saveAuth({...this.auth,record,recovery:false});
 }

 assertAccount(generation,id){
  if(this.generation!==generation||this.auth?.record.id!==id)throw Error('Your Hearth sign-in changed. Reopen this form.');
  if(this.persisted){
   const stored=readStored(this.storage,this.storageKey);
   if(!validSession(stored)||stored.record.id!==id)throw expiredError();
   if(stored.token!==this.auth.token)this.auth=stored;
  }
 }

 async session(previousToken,generation){
  if(!this.auth)throw expiredError();
  const {id}=this.auth.record;
  this.assertAccount(generation,id);
  const refreshNeeded=()=>this.auth.expiresAt<=Date.now()/1000+30||previousToken===this.auth.token;
  if(!refreshNeeded())return this.auth;
  if(!this.refreshTask||this.refreshTask.generation!==generation){
   const refresh=async()=>{
    this.assertAccount(generation,id);
    if(!refreshNeeded())return this.auth;
    const token=this.auth.refreshToken;
    if(this.failedRefreshToken===token)throw expiredError();
    try{
     const result=await this.request('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:token}});
     this.assertAccount(generation,id);
     const next=authResponse(result,this.auth.recovery);
     if(next.record.id!==id)throw Error('Hearth cloud returned a different account. Sign in again.');
     return this.saveAuth(next);
    }catch(error){
     if(error.status===401||expirationCodes.has(error.code)){
      this.failedRefreshToken=token;
      throw expiredError();
     }
     throw error;
    }
   };
   const locks=globalThis.navigator?.locks;
   const promise=locks?locks.request(this.storageKey,{signal:AbortSignal.timeout(16000)},refresh):refresh();
   const task={generation,promise};
   this.refreshTask=task;
   const clear=()=>{if(this.refreshTask===task)this.refreshTask=null;};
   promise.then(clear,clear);
  }
  return this.refreshTask.promise;
 }

 async rpc(name,body={},signal){
  const generation=this.generation;
  let auth=await this.session(null,generation);
  const send=()=>{
   this.assertAccount(generation,auth.record.id);
   auth=this.auth;
   return this.request('/rest/v1/rpc/'+name,{body,signal,token:auth.token});
  };
  let result;
  try{result=await send();}catch(error){
   if(error.status!==401)throw error;
   auth=await this.session(auth.token,generation);
   result=await send();
  }
  this.assertAccount(generation,auth.record.id);
  return result;
 }

 async hearthRequest(path,options){
  const generation=this.generation,auth=await this.session(null,generation);
  const response=await fetch(path,{...options,redirect:'error',headers:{...options.headers,Authorization:'Bearer '+auth.token}});
  this.assertAccount(generation,auth.record.id);
  return response;
 }

 snapshot({signal}={}){return this.rpc('hearth_snapshot',{},signal);}
 apply(operation,{signal}={}){return this.rpc('hearth_apply',{p_operation:operation},signal);}
 saveSettings(request,{signal}={}){return this.rpc('hearth_save_settings',{p_request:request},signal);}
 pushDevice(request){return this.rpc('hearth_push_device',{p_request:request});}
 faceLink(){return this.rpc('hearth_face_link');}
 invite(){return this.rpc('hearth_invite');}
 join(code){return this.rpc('hearth_join',{p_code:code});}

 // Calls back with the names whenever the kitchen camera recognizes someone, until the returned function is called.
 // This is the one thing that can't wait for polling. It speaks just enough of Supabase Realtime for one channel.
 listenForFaces(onNames){
  const id=this.auth?.record.id,topic='realtime:hearth-seen:'+id,generation=this.generation;
  let socket=null,beat=0,retry=0,waits=0,stopped=!id,ref=0,answered=true,sentToken='';
  const send=(event,payload,to=topic)=>{if(socket?.readyState===1)socket.send(JSON.stringify({topic:to,event,payload,ref:String(++ref),...to===topic?{join_ref:'1'}:{}}));};
  const again=()=>{
   clearInterval(beat);const old=socket;socket=null;if(old){old.onclose=old.onmessage=old.onerror=null;old.close();}
   if(!stopped){clearTimeout(retry);retry=setTimeout(open,Math.min(60e3,3000*2**waits++)*(.8+Math.random()*.4));}
  };
  const open=async()=>{
   if(stopped)return;
   if(generation!==this.generation){stopped=true;return;}
   let token;try{token=(await this.session(null,generation)).token;}catch(error){if(error.status===401){stopped=true;return;}return again();}
   if(stopped)return;
   try{socket=new WebSocket(this.url.replace(/^http/,'ws')+'/realtime/v1/websocket?vsn=1.0.0&apikey='+encodeURIComponent(this.publicKey));}catch{return again();}
   answered=true;ref=0;sentToken=token;
   socket.onopen=()=>{
    send('phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:true},access_token:token});
    beat=setInterval(async()=>{
     // No answer to the last beat means the line is dead, even if nobody said so.
     if(!answered)return again();
     answered=false;send('heartbeat',{},'phoenix');
     try{const fresh=(await this.session(null,generation)).token;if(fresh!==sentToken){sentToken=fresh;send('access_token',{access_token:fresh});}}catch{/* The next beat tries again. */}
    },25e3);
   };
   socket.onclose=socket.onerror=again;
   socket.onmessage=({data})=>{
    let message;try{message=JSON.parse(data);}catch{return;}
    if(message.topic==='phoenix'){answered=true;return;}
    if(message.topic!==topic)return;
    if(message.event==='phx_reply'&&message.payload?.status==='ok'){waits=0;return;}
    if(['phx_close','phx_error'].includes(message.event)||message.event==='phx_reply'&&message.payload?.status==='error')return again();
    if(message.event==='broadcast'&&message.payload?.event==='seen'){const names=message.payload.payload?.names;if(Array.isArray(names))onNames(names.filter(name=>typeof name==='string'));}
   };
  };
  open();
  return ()=>{stopped=true;clearTimeout(retry);again();};
 }

 // The app's foreground polling handles Supabase sync.
 connectRealtime(){}
 disconnectRealtime(){}
 subscribe(){return ()=>{};}
}

export function isPublicSupabaseKey(key){
 if(typeof key!=='string')return false;
 if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return true;
 const segments=key.split('.');
 if(segments.length!==3)return false;
 try{return JSON.parse(atob(segments[1].replaceAll('-','+').replaceAll('_','/'))).role==='anon';}
 catch{return false;}
}
