import {escapeHTML as esc} from './calendar-model.js';
import {watchLive} from './live-video.js';

const every=5000,settling=2000,pictureEvery=10000,closeEvery=3000,liveAgain=60e3,restAfter=10*60e3;
// What the page says for each state. An alarm Hearth can't read is never described as off.
export function summary(alarms){
 const by=state=>alarms.find(alarm=>alarm.state===state);
 let alarm;
 if((alarm=by('triggered')))return {tone:'alert',title:'Alarm going off',detail:`${alarm.name} was triggered. Check the cameras.`,on:true};
 if((alarm=by('pending')))return {tone:'alert',title:'Disarm now',detail:`${alarm.name} is about to go off.`,on:true};
 if((alarm=by('arming')))return {tone:'on',title:'Arming…',detail:`${alarm.name} turns on when the exit time runs out.`,on:true};
 if((alarm=by('armed')))return {tone:'on',title:`${alarm.name} is armed`,detail:'The alarm is on.',on:true};
 if(!alarms.length||by('unknown'))return {tone:'unknown',title:'Can’t read the alarm',detail:'It may be on or off. Check the UniFi Protect app.',on:alarms.length>0};
 return {tone:'off',title:'Disarmed',detail:'The alarm is off.',on:false};
}

export function installSecurity({account,request,visible,toast,onAlarms}){
 const $=selector=>document.querySelector(selector),page=$('#securityWorkspace');
 page.innerHTML=`<div class="security-page"><div class="home-heading"><h1 id="securityTitle">Security</h1></div>
  <p id="securityMessage" class="security-message" role="status"></p>
  <section id="securityAlarm" class="card security-alarm hidden" aria-label="Alarm"><div class="security-state" role="status"><span class="security-shield" aria-hidden="true"></span><div><strong id="securityStateTitle"></strong><p id="securityStateDetail"></p></div></div><div class="security-actions" id="securityActions"></div></section>
  <section id="securityCameras" class="security-cameras" aria-label="Cameras"></section>
  <label class="security-voice" title="Says alarm warnings out loud on this device"><span>Spoken alerts</span><input type="checkbox" role="switch" id="alarmVoice"></label>
  <button type="button" class="button security-resume hidden" id="securityResume">Cameras paused. Tap to resume</button></div>`;
 document.body.insertAdjacentHTML('beforeend',`<dialog id="securityPin" aria-labelledby="securityPinTitle"><form><div class="dialog-heading"><h2 id="securityPinTitle">Enter PIN to disarm</h2><button type="button" class="icon" data-close aria-label="Close PIN">×</button></div><input id="securityPinInput" type="password" inputmode="none" autocomplete="off" maxlength="10" pattern="[0-9]{4,10}" required aria-label="PIN"><p id="securityPinError" class="error" role="alert"></p><div class="security-keys">${[1,2,3,4,5,6,7,8,9].map(n=>`<button type="button" class="button" data-key="${n}">${n}</button>`).join('')}<button type="button" class="button" data-key="back" aria-label="Delete last digit">⌫</button><button type="button" class="button" data-key="0">0</button><button class="primary">Disarm</button></div></form></dialog>
 <dialog id="securityCamera" aria-labelledby="securityCameraTitle"><div class="dialog-heading"><h2 id="securityCameraTitle"></h2><button type="button" class="icon" data-close aria-label="Close camera">×</button></div><div id="securityCameraView"><img id="securityCameraImage" alt=""><video id="securityCameraVideo" muted autoplay playsinline disablepictureinpicture hidden></video></div><p id="securityCameraNote" class="muted" role="status"></p></dialog>`);
 const pinDialog=$('#securityPin'),pinInput=$('#securityPinInput'),cameraDialog=$('#securityCamera');
 for(const dialog of [pinDialog,cameraDialog])dialog.querySelector('[data-close]').onclick=()=>dialog.close();

 let run=0,controller=null,timers=[],alarms=[],cameras=[],busy=false,change=0,next=0,touched=Date.now(),open=null;
 const pictures=new Map(),lives=new Map();let relays=null;
 const showing=id=>id===run&&visible()&&document.visibilityState==='visible';
 function later(work,wait){const id=run,timer=setTimeout(()=>{timers=timers.filter(other=>other!==timer);if(id===run)work();},wait);timers.push(timer);}

 // One check is ever waiting; asking for a sooner one replaces it.
 function checkIn(wait){clearTimeout(next);const id=run;next=setTimeout(()=>{if(id===run)check();},wait);}

 function draw(){
  const now=summary(alarms),box=$('#securityAlarm');
  box.classList.remove('hidden');box.dataset.tone=now.tone;
  // Unchanged text is left alone so a screen reader doesn't repeat it at every check.
  for(const [selector,text] of [['#securityStateTitle',now.title],['#securityStateDetail',now.detail]])if($(selector).textContent!==text)$(selector).textContent=text;
  const html=now.on?'<button type="button" class="primary" data-disarm>Disarm</button>':alarms.map(alarm=>`<button type="button" class="primary" data-arm="${alarm.id}">Arm ${esc(alarm.name)}</button>`).join('');
  if($('#securityActions').dataset.html!==html){$('#securityActions').innerHTML=html;$('#securityActions').dataset.html=html;}
  for(const button of $('#securityActions').children)button.disabled=busy;
 }
 function drawCameras(list){
  if(JSON.stringify(list)===JSON.stringify(cameras))return false;
  endLives();forget();cameras=list;
  $('#securityCameras').innerHTML=cameras.map(camera=>`<button type="button" class="card security-camera" data-camera="${camera.id}"><span class="security-frame"><img alt="" hidden><span class="security-wait">Loading…</span></span><span class="security-camera-name"><strong>${esc(camera.name)}</strong><small></small></span></button>`).join('');
  return true;
 }
 // Each tile takes its picture's own shape, so nothing is cropped and no bars show.
 function shape(tile,width,height){
  if(!width||!height)return;const ratio=(width/height).toFixed(4),list=$('#securityCameras');
  tile.style.setProperty('--ratio',ratio);list.style.setProperty('--ratio-'+[...list.children].indexOf(tile),ratio);
 }
 function forget(){for(const url of pictures.values())URL.revokeObjectURL(url);pictures.clear();}
 function say(text){if($('#securityMessage').textContent!==text)$('#securityMessage').textContent=text;}

 async function check(){
  const id=run,seen=change;
  if(!showing(id))return;
  rest();let soon=false;
  try{
   const result=await request('/api/security',{signal:controller.signal}).then(response=>response.json());
   if(id!==run)return;
   if(result.status==='setup'){say('Security isn’t connected yet. Add Home Assistant’s details in Hearth’s server settings.');return;}
   // An answer asked for before a button was pressed is already out of date.
   if(seen===change&&!busy){alarms=result.alarms;say('');draw();onAlarms?.(alarms);}
   if(drawCameras(result.cameras))for(const camera of cameras)start(camera);
   soon=alarms.some(alarm=>['arming','pending'].includes(alarm.state));
  }catch(error){
   if(id!==run)return;
   if([401,403].includes(error.status)){stop();say(error.message);return;}
   alarms=alarms.map(alarm=>({...alarm,state:'unknown'}));say(error.status?error.message:'Hearth can’t reach the server. Trying again…');
   if(alarms.length)draw();
  }
  checkIn(soon?settling:every);
 }
 async function fetchPicture(camera){
  const blob=await request('/api/security?camera='+camera.id,{signal:controller.signal}).then(response=>response.blob());
  return URL.createObjectURL(blob);
 }
 // Each camera asks for its next picture only after the last one arrives, so a slow camera never piles up requests.
 async function look(camera){
  const id=run;if(!showing(id)||resting()||lives.get(camera.id)?.stream)return;
  const tile=$(`[data-camera="${camera.id}"]`);
  try{
   const url=await fetchPicture(camera);if(id!==run||!tile?.isConnected||lives.get(camera.id)?.stream)return URL.revokeObjectURL(url);
   const image=tile.querySelector('img'),old=pictures.get(camera.id);
   image.onload=()=>{if(tile.isConnected&&!lives.get(camera.id)?.stream)shape(tile,image.naturalWidth,image.naturalHeight);};image.src=url;image.hidden=false;pictures.set(camera.id,url);tile.querySelector('.security-wait').hidden=true;tile.classList.remove('stale');
   tile.querySelector('small').textContent=clock();if(old)URL.revokeObjectURL(old);
  }catch{
   if(id!==run||!tile?.isConnected||lives.get(camera.id)?.stream)return;
   tile.classList.add('stale');const wait=tile.querySelector('.security-wait');
   if(pictures.has(camera.id))tile.querySelector('small').textContent='Not updating';else{wait.textContent='No picture';wait.hidden=false;}
  }
  later(()=>look(camera),pictureEvery);
 }
 // Live video where the camera has it. Pictures show until it starts, and again if it stops.
 async function live(camera){
  const id=run;if(!showing(id)||resting()||lives.has(camera.id)||!window.RTCPeerConnection)return;
  const entry={};lives.set(camera.id,entry);
  const ask=body=>request('/api/security',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'live',camera:camera.id,...body}),signal:controller.signal}).then(response=>response.json());
  const again=()=>{if(lives.get(camera.id)===entry)lives.delete(camera.id);if(id===run)later(()=>live(camera),liveAgain);};
  try{
   const {iceServers}=await(relays??=ask({}));if(id!==run||lives.get(camera.id)!==entry)return;
   entry.watch=watchLive({iceServers,ask,
    onLive(video,stream){
     const tile=$(`[data-camera="${camera.id}"]`);if(!tile)return;
     entry.stream=stream;video.setAttribute('aria-hidden','true');tile.querySelector('.security-frame').append(video);
     const fit=()=>{if(tile.isConnected)shape(tile,video.videoWidth,video.videoHeight);};video.addEventListener('loadedmetadata',fit);video.addEventListener('resize',fit);fit();
     tile.classList.remove('stale');tile.querySelector('.security-wait').hidden=true;tile.querySelector('small').textContent='Live';
     if(open?.camera.id===camera.id)enlarge(stream);
    },
    onEnd(){
     const was=entry.stream;again();if(id!==run)return;
     if(open?.camera.id===camera.id)enlarge(null);
     if(was){look(camera);if(open?.camera.id===camera.id)closer(open);}
    }});
  }catch{relays=null;again();}
 }
 function endLives(){for(const entry of lives.values())entry.watch?.close();lives.clear();relays=null;}
 function start(camera){look(camera);live(camera);}
 function enlarge(stream){
  const video=$('#securityCameraVideo');video.srcObject=stream;video.hidden=!stream;$('#securityCameraImage').hidden=!!stream;
  if(stream){video.play().catch(()=>{});$('#securityCameraNote').textContent='Live';}
 }
 const clock=()=>new Date().toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',second:'2-digit'});
 // Pictures and video stop after ten minutes without a touch. The alarm itself keeps updating.
 function resting(){const rest=Date.now()-touched>restAfter;$('#securityResume').classList.toggle('hidden',!rest);return rest;}
 function rest(){if(!resting()||!lives.size)return;if(open)enlarge(null);endLives();for(const small of page.querySelectorAll('.security-camera small'))small.textContent='Paused';for(const tile of page.querySelectorAll('.security-camera'))tile.querySelector('.security-wait').hidden=!tile.querySelector('img').hidden;}
 function touch(){const rested=!$('#securityResume').classList.contains('hidden');touched=Date.now();if(rested&&!resting()){for(const camera of cameras)start(camera);if(open)closer(open);}}
 for(const target of [page,cameraDialog,pinDialog])for(const type of ['pointerdown','keydown'])target.addEventListener(type,touch);

 async function send(body){
  busy=true;change++;draw();
  try{
   const result=await request('/api/security',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal}).then(response=>response.json());
   alarms=result.alarms;onAlarms?.(alarms);return true;
  }finally{busy=false;change++;if(account()&&visible()){draw();checkIn(1200);}}
 }
 $('#securityActions').onclick=async event=>{
  const arm=event.target.closest('[data-arm]');
  if(event.target.closest('[data-disarm]')){pinInput.value='';$('#securityPinError').textContent='';pinDialog.showModal();pinInput.focus();return;}
  if(!arm||busy)return;
  try{await send({action:'arm',alarm:Number(arm.dataset.arm)});}
  catch(error){if(error.name!=='AbortError')toast(error.status?error.message:'Hearth couldn’t confirm that. Check the alarm in the UniFi Protect app.');}
 };
 pinDialog.addEventListener('click',event=>{
  const key=event.target.closest('[data-key]')?.dataset.key;if(!key)return;
  $('#securityPinError').textContent='';pinInput.value=key==='back'?pinInput.value.slice(0,-1):(pinInput.value+key).slice(0,10);
 });
 pinDialog.addEventListener('close',()=>{pinInput.value='';});
 pinDialog.querySelector('form').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const pin=pinInput.value,submit=event.submitter||pinDialog.querySelector('.primary');submit.disabled=true;pinInput.value='';
  try{await send({action:'disarm',pin});pinDialog.close();}
  catch(error){if(error.name!=='AbortError'){$('#securityPinError').textContent=error.status?error.message:'Hearth couldn’t confirm that. Check the alarm in the UniFi Protect app.';pinInput.focus();}}
  finally{submit.disabled=false;}
 };

 $('#securityCameras').onclick=event=>{
  const tile=event.target.closest('[data-camera]'),camera=cameras.find(row=>row.id===Number(tile?.dataset.camera));if(!camera)return;
  const image=$('#securityCameraImage');$('#securityCameraTitle').textContent=camera.name;$('#securityCameraNote').textContent='';
  image.alt=camera.name;if(pictures.has(camera.id))image.src=tile.querySelector('img').src;else image.removeAttribute('src');
  open={camera,url:null};const stream=lives.get(camera.id)?.stream;enlarge(stream||null);cameraDialog.showModal();closer(open);
 };
 async function closer(view){
  if(open!==view||!showing(run)||resting()||lives.get(view.camera.id)?.stream)return;
  try{
   const url=await fetchPicture(view.camera);if(open!==view||lives.get(view.camera.id)?.stream)return URL.revokeObjectURL(url);
   $('#securityCameraImage').src=url;if(view.url)URL.revokeObjectURL(view.url);view.url=url;$('#securityCameraNote').textContent='Updated '+clock();
  }catch{if(open===view&&!lives.get(view.camera.id)?.stream)$('#securityCameraNote').textContent='Not updating. Trying again…';}
  later(()=>closer(view),closeEvery);
 }
 cameraDialog.addEventListener('close',()=>{if(open?.url)URL.revokeObjectURL(open.url);open=null;enlarge(null);$('#securityCameraImage').removeAttribute('src');});

 function stop(){
  run++;controller?.abort();clearTimeout(next);for(const timer of timers)clearTimeout(timer);timers=[];endLives();
  for(const dialog of [pinDialog,cameraDialog])if(dialog.open)dialog.close();
 }
 // Nothing from the house stays in the page after leaving it or signing out.
 function clear(){stop();forget();alarms=[];cameras=[];busy=false;$('#securityCameras').replaceChildren();$('#securityAlarm').classList.add('hidden');say('');}
 function load(){
  clear();if(!account()){say('Sign in to see Security.');return;}
  controller=new AbortController();touched=Date.now();resting();say('Connecting…');check();
 }
 document.addEventListener('visibilitychange',()=>{if(!visible())return;if(document.visibilityState==='visible')load();else clear();});
 return {load,clear};
}
