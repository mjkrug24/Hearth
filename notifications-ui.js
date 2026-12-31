// Notifications on this device: asking the browser, telling Hearth's database where to send them, and the settings.
const key='hearth-notify',hours=[5,6,7,8,9,10,11,12,16,17,18,19,20];
const label=hour=>`${hour%12||12} ${hour<12?'AM':'PM'}`;
const bytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0));
const sameKey=(buffer,value)=>{const a=new Uint8Array(buffer||[]),b=bytes(value);return a.length===b.length&&a.every((byte,i)=>byte===b[i]);};

export function installNotifications({account,rpc,read,write,toast}){
 const $=selector=>document.querySelector(selector),section=$('#notifySettings');
 section.innerHTML=`<h3>Notifications</h3>
  <label class="switch-row"><span>Notifications on this device</span><input type="checkbox" role="switch" id="notifyOn"></label>
  <div id="notifyChoices" class="hidden"><label class="switch-row"><span>When the alarm goes off</span><input type="checkbox" role="switch" id="notifyAlarm"></label>
  <label class="switch-row"><span>Morning summary: tasks due and food to use</span><input type="checkbox" role="switch" id="notifyDaily"></label>
  <label id="notifyHourRow" class="switch-row"><span>Send it at</span><select id="notifyHour">${hours.map(hour=>`<option value="${hour}">${label(hour)}</option>`).join('')}</select></label></div>
  <p class="muted" id="notifyNote" role="status"></p>`;
 const box=$('#notifyOn'),alarm=$('#notifyAlarm'),daily=$('#notifyDaily'),hour=$('#notifyHour');
 const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const saved=()=>read(key,null),usual='Alarm notices can arrive up to a minute late. Keep UniFi Protect’s own alerts on too.';
 let busy=false;
 const note=text=>{$('#notifyNote').textContent=text;};
 const zone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;

 function draw(){
  const now=saved(),on=!!now&&!!account()&&supported&&Notification.permission==='granted';
  section.classList.toggle('hidden',!rpc);
  box.checked=on;alarm.checked=now?.alarm??true;daily.checked=now?.daily??true;hour.value=String(now?.hour??8);
  $('#notifyChoices').classList.toggle('hidden',!on);$('#notifyHourRow').classList.toggle('hidden',!daily.checked);
  for(const field of [box,alarm,daily,hour])field.disabled=busy;
  if(!supported||!account()||Notification.permission==='denied')box.disabled=true;
  note(!account()?'Sign in to get notifications.':!supported?'This browser can’t show notifications. On an iPhone, add Hearth to your Home Screen and open it from there.':
   Notification.permission==='denied'?'Notifications are blocked for Hearth. Allow them in this device’s settings, then come back.':on?usual:'');
 }
 async function subscription(publicKey){
  const registration=await navigator.serviceWorker.ready;let found=await registration.pushManager.getSubscription();
  // A subscription made with an older key can't be used any more.
  if(found&&!sameKey(found.options.applicationServerKey,publicKey)){await found.unsubscribe();found=null;}
  return found||registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(publicKey)});
 }
 async function save(choices){
  const {key:publicKey}=await rpc({action:'status'});
  if(!publicKey)throw Error('Notifications aren’t ready yet. Try again in a minute.');
  const {endpoint,keys}=(await subscription(publicKey)).toJSON();
  await rpc({action:'save',endpoint,p256dh:keys.p256dh,auth:keys.auth,...choices,zone:zone()});
  write(key,{...choices,account:account()});
 }
 async function off(){
  const found=await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if(found){await rpc({action:'remove',endpoint:found.endpoint});await found.unsubscribe();}
  write(key,null);
 }
 async function work(task,failed){
  if(busy)return;busy=true;
  for(const field of [box,alarm,daily,hour])field.disabled=true;
  try{await task();}catch(error){toast(error.status===undefined&&error.name!=='Error'?failed:error.message||failed);}
  finally{busy=false;draw();}
 }
 const choices=()=>({alarm:alarm.checked,daily:daily.checked,hour:Number(hour.value)});
 box.onchange=()=>{
  const wanted=box.checked;
  work(async()=>{
   if(!wanted)return off();
   // The browser only shows its question straight after a press, so this comes first.
   if(await Notification.requestPermission()!=='granted')throw Error('Notifications weren’t allowed.');
   await save(choices());toast('Notifications are on. A first one should arrive within a minute.');
  },'Couldn’t change notifications. Check your connection and try again.');
 };
 for(const field of [alarm,daily,hour])field.onchange=()=>work(()=>save(choices()),'Couldn’t save that. Check your connection and try again.');

 // Browsers replace a subscription now and then, so the current one is saved again each time Hearth opens.
 let renewed=null;
 function sync(){
  draw();const now=saved();
  if(!rpc||!account()||!now||!supported||Notification.permission!=='granted'||renewed===account())return;
  renewed=account();
  if(now.account!==account()){write(key,null);draw();return;}
  save({alarm:now.alarm,daily:now.daily,hour:now.hour}).catch(()=>{renewed=null;});
 }
 // Signing out stops them here even if Hearth can't be reached: the push service then reports the address as gone.
 async function signOut(){
  if(!saved())return;write(key,null);renewed=null;draw();
  try{await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe();}catch{/* Already gone. */}
 }
 draw();
 return {sync,signOut,draw};
}
