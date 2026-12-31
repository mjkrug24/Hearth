// Says what the alarm is doing, out loud, on devices where that is turned on: the wall display rather than every phone.
// It listens on every page while Hearth is on screen, not only on Security.
import {prepareTimerAlert,timerAlert} from './timer-alert.js';

// The exit and entrance delays set in UniFi Protect, in seconds. Home Assistant doesn't pass them on.
export const delays={arming:60,pending:30};
const urgent={arming:0,pending:1,triggered:2};
const pace={off:30e3,on:4000,counting:2000},repeatEvery=15e3,repeats=20,finalWarning=10;

// Seconds left, rounded down to fives so it never promises more time than there is.
export function secondsLeft(alarm){
 const left=delays[alarm.state]-(Number(alarm.age)||0);
 return left>=5?Math.floor(left/5)*5:0;
}
// What to say when an alarm moves from one state to another; '' says nothing. A state that can't be read is passed over
// by the caller, so losing the connection and getting it back isn't announced as a change.
export function announcement(before,alarm){
 if(alarm.state===before)return '';
 const left=secondsLeft(alarm);
 if(alarm.state==='triggered')return `Warning. The ${alarm.name} alarm has been triggered.`;
 if(alarm.state==='pending')return left?`Warning. You have ${left} seconds to disarm the alarm.`:'Warning. Disarm the alarm now.';
 if(alarm.state==='arming')return left?`${alarm.name} alarm is turning on. You have ${left} seconds to leave.`:`${alarm.name} alarm is turning on.`;
 // Opening Hearth while nothing is happening isn't news.
 if(before===undefined)return '';
 if(alarm.state==='armed')return `${alarm.name} alarm is now on.`;
 return alarm.state==='disarmed'?`${alarm.name} alarm is off.`:'';
}

export function installAlarmVoice({account,request,read,write,toast,onUrgent}){
 const key='hearth-alarm-voice',synth=window.speechSynthesis,box=document.querySelector('#alarmVoice'),wake=document.querySelector('#alarmVoiceWake');
 let last=new Map(),next=0,heard=0,wait=pace.off,controller=null,warning=0,repeat=0,refused=false,who=null;
 const on=()=>read(key,false)===true,active=()=>on()&&!!account()&&document.visibilityState==='visible';
 // Browsers keep a page silent until it has been touched, including after it reloads itself.
 const silent=()=>refused||navigator.userActivation?.hasBeenActive===false;
 const showWake=()=>wake.classList.toggle('hidden',!(on()&&account()&&silent()));

 function say(text){
  timerAlert();if(!synth)return;
  try{
   synth.cancel();const speech=new SpeechSynthesisUtterance(text);speech.lang='en-US';speech.rate=.95;speech.volume=1;
   speech.onerror=event=>{if(event.error==='not-allowed'){refused=true;showWake();}};
   speech.onstart=()=>{refused=false;showWake();};
   synth.speak(speech);
  }catch{/* The chime still plays. */}
 }
 function quiet(){clearTimeout(warning);clearInterval(repeat);warning=repeat=0;}
 // Every reading comes through here, whether this asked for it or the Security page did.
 function hear(alarms){
  heard=Date.now();if(!active())return;
  const known=alarms.filter(alarm=>alarm.state!=='unknown'),changed=known.filter(alarm=>alarm.state!==last.get(alarm.id));
  const news=changed.map(alarm=>({alarm,text:announcement(last.get(alarm.id),alarm)})).filter(item=>item.text).sort((a,b)=>(urgent[b.alarm.state]??-1)-(urgent[a.alarm.state]??-1))[0];
  if(known.some(alarm=>['pending','triggered'].includes(alarm.state)))onUrgent?.();
  for(const alarm of known)last.set(alarm.id,alarm.state);
  wait=known.some(alarm=>alarm.state in delays)?pace.counting:alarms.every(alarm=>alarm.state==='disarmed')?pace.off:pace.on;
  if(changed.length){
   quiet();
   const alarm=known.find(row=>row.state==='triggered')||known.find(row=>row.state==='pending')||known.find(row=>row.state==='arming');
   if(alarm?.state==='triggered'){let said=0;repeat=setInterval(()=>{if(++said>=repeats)clearInterval(repeat);if(active())say(announcement(undefined,alarm));},repeatEvery);}
   else if(alarm){
    const until=delays[alarm.state]-(Number(alarm.age)||0)-finalWarning;
    if(until>=6)warning=setTimeout(()=>{if(active())say(alarm.state==='pending'?`${finalWarning} seconds to disarm the alarm.`:`${finalWarning} seconds to leave.`);},until*1000);
   }
  }
  if(news)say(news.text);
  plan(wait);
 }
 function plan(time){clearTimeout(next);if(active())next=setTimeout(check,time);}
 async function check(){
  if(!active())return;
  if(Date.now()-heard<wait-500)return plan(wait);
  controller?.abort();const mine=controller=new AbortController();
  try{
   const result=await request('/api/security',{signal:mine.signal}).then(response=>response.json());
   if(mine.signal.aborted)return;
   // Not connected yet: look again now and then rather than stopping for good.
   if(result.status==='ready')hear(result.alarms);else plan(5*60e3);
  }catch(error){if(!mine.signal.aborted)plan([401,403].includes(error.status)?5*60e3:Math.max(wait,pace.on));}
 }
 function stop(){clearTimeout(next);controller?.abort();quiet();synth?.cancel();last=new Map();heard=0;wait=pace.off;}
 function start(){stop();who=account();box.checked=on();showWake();check();}
 box.onchange=()=>{
  if(write(key,box.checked)===false){box.checked=on();return;}
  prepareTimerAlert();start();
  if(!box.checked)return;
  if(synth)say('Alarm announcements are on.');
  else{timerAlert();toast('This device has no voice for web pages, so Hearth will only play a chime.');}
 };
 addEventListener('pointerdown',()=>{if(on())prepareTimerAlert();},{passive:true,capture:true});
 wake.onclick=()=>{refused=false;prepareTimerAlert();showWake();say('Alarm announcements are on.');};
 addEventListener('click',()=>setTimeout(showWake),{capture:true});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')start();else stop();});
 // Called whenever someone may have signed in or out.
 return {hear,sync(){if(account()!==who)start();}};
}
