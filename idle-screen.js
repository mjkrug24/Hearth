// A clock and calendar that covers Hearth when a device has been left alone, for the wall display. Off until chosen,
// and chosen on each device separately. It isn't a dialog, so calendars keep syncing and updates still install behind it.
import {addDays,dateKey,escapeHTML as esc,eventsByDay,friendlyDay,monthDates,parseDay} from './calendar-model.js';

const key='hearth-idle-screen',waits=[1,2,5,10,30];
const timeOf=time=>{const [h,m]=time.split(':').map(Number);return `${h%12||12}${m?':'+String(m).padStart(2,'0'):''} ${h<12?'AM':'PM'}`;};
export const isNight=date=>date.getHours()>=22||date.getHours()<6;

// What is still to come: the rest of today, then the days after it, soonest first.
export function upcoming(events,now,{days=7,most=6}={}){
 const today=dateKey(now),last=dateKey(addDays(parseDay(today),days-1)),byDay=eventsByDay(events,today,last),list=[];
 for(let day=parseDay(today);dateKey(day)<=last&&list.length<most;day=addDays(day,1)){
  const date=dateKey(day),own=(byDay.get(date)||[]).filter(event=>(date===today||date===event.date)&&(event.allDay||new Date((event.endDate||event.date)+'T'+event.end)>now));
  own.sort((a,b)=>Number(!!b.allDay)-Number(!!a.allDay)||String(a.time||'').localeCompare(String(b.time||'')));
  list.push(...own.map(event=>({date,event})));
 }
 return list.slice(0,most);
}

export function installIdleScreen({read,write,events,paint,onShow}){
 const $=selector=>document.querySelector(selector);
 $('#idleSettings').innerHTML=`<h3>Clock screen</h3><label class="switch-row"><span>Show a clock and calendar when idle</span><input type="checkbox" role="switch" id="idleOn"></label>
  <label id="idleWaitRow" class="switch-row"><span>After</span><select id="idleWait">${waits.map(n=>`<option value="${n}">${n} minute${n===1?'':'s'}</option>`).join('')}</select></label>
  <p class="muted">For a wall display. It keeps this device’s screen on, dims from 10 PM to 6 AM, and goes away when you tap.</p><button type="button" class="button" id="idlePreview">Show it now</button>`;
 document.body.insertAdjacentHTML('beforeend','<div id="idleScreen" class="idle-screen" hidden tabindex="-1" role="region" aria-label="Clock. Tap to go back to Hearth"><div class="idle-now"><p id="idleTime" class="idle-time"></p><p id="idleDate" class="idle-date"></p><ul id="idleEvents" class="idle-events"></ul></div><div id="idleMonth" class="idle-month"></div></div>');
 const screen=$('#idleScreen'),box=$('#idleOn'),wait=$('#idleWait');
 let touched=Date.now(),tick=0,wake=null,asking=false,before=null;
 const minutes=()=>{const value=Number(read(key,0));return waits.includes(value)?value:0;};
 const typing=()=>[...document.querySelectorAll('input:not([type]),input[type=text],input[type=search],input[type=number],textarea')].some(field=>field.checkVisibility()&&field.value!==field.defaultValue);

 function draw(){
  const now=new Date(),today=dateKey(now),dates=monthDates(now),list=events(),byDay=eventsByDay(list,dateKey(dates[0]),dateKey(dates.at(-1)));
  const [time,half]=now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).split(/\s/);
  $('#idleTime').innerHTML=`${time}<small>${half}</small>`;
  $('#idleDate').textContent=now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  $('#idleEvents').innerHTML=upcoming(list,now).map(({date,event})=>`<li style="${paint(event)}"><span>${esc([date===today?'':friendlyDay(date,today),event.allDay?'':event.date<date?'Now':timeOf(event.time)].filter(Boolean).join(' · ')||'Today')}</span><strong>${esc(event.title||'Untitled')}</strong></li>`).join('')||'<li class="idle-none">Nothing coming up this week</li>';
  $('#idleMonth').innerHTML=`<h2>${now.toLocaleDateString(undefined,{month:'long'})}</h2><div class="idle-grid">${dates.slice(0,7).map(date=>`<b>${date.toLocaleDateString(undefined,{weekday:'short'})}</b>`).join('')}${dates.map(date=>{
   const day=dateKey(date),own=byDay.get(day)||[];
   return `<div class="${[day===today&&'today',day<today&&'past',date.getMonth()!==now.getMonth()&&'other'].filter(Boolean).join(' ')}"><span>${date.getDate()}</span><i>${own.slice(0,4).map(event=>`<u style="${paint(event)}"></u>`).join('')}</i></div>`;
  }).join('')}</div>`;
  screen.classList.toggle('night',isNight(now));
  // Moving a few pixels each minute keeps the picture from marking the screen.
  const step=Math.floor(now/60e3);screen.style.setProperty('--drift-x',(step%9-4)*2+'px');screen.style.setProperty('--drift-y',(Math.floor(step/9)%9-4)*2+'px');
 }
 function next(){clearTimeout(tick);tick=setTimeout(()=>{draw();next();},60_050-Date.now()%60e3);}
 function show(){
  if(!screen.hidden)return;
  before=document.activeElement;onShow?.();screen.hidden=false;draw();next();screen.focus({preventScroll:true});
 }
 function hide(){
  touched=Date.now();if(screen.hidden)return;
  clearTimeout(tick);screen.hidden=true;if(before?.isConnected)before.focus?.({preventScroll:true});before=null;
 }
 // The device's own screen timer would otherwise turn the display off before the clock is any use.
 async function stayOn(){
  const wanted=minutes()>0&&document.visibilityState==='visible';
  if(!wanted){wake?.release().catch(()=>{});wake=null;return;}
  if(wake||asking||!navigator.wakeLock)return;asking=true;
  try{wake=await navigator.wakeLock.request('screen');wake.addEventListener('release',()=>{wake=null;});}catch{/* Not allowed here. */}finally{asking=false;}
 }
 function check(){
  stayOn();
  if(!minutes()||!screen.hidden||document.visibilityState!=='visible'||Date.now()-touched<minutes()*60e3||document.querySelector('dialog[open],#authOverlay:not(.hidden)')||typing())return;
  show();
 }
 for(const type of ['pointerdown','pointermove','keydown','wheel','touchmove'])addEventListener(type,()=>{touched=Date.now();},{passive:true,capture:true});
 // Waking waits for the whole tap, so the same tap never presses a button underneath.
 screen.addEventListener('click',event=>{event.stopPropagation();hide();});
 screen.addEventListener('pointerup',()=>setTimeout(hide,400));
 addEventListener('keydown',event=>{if(screen.hidden)return;event.preventDefault();event.stopPropagation();hide();},{capture:true});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;stayOn();if(!screen.hidden){draw();next();}});
 function settings(){const now=minutes();box.checked=now>0;wait.value=String(now||5);$('#idleWaitRow').classList.toggle('hidden',!now);}
 box.onchange=()=>{write(key,box.checked?Number(wait.value):0);settings();stayOn();};
 wait.onchange=()=>{write(key,Number(wait.value));};
 $('#idlePreview').onclick=()=>{$('#settingsDialog').close();requestAnimationFrame(()=>requestAnimationFrame(show));};
 settings();stayOn();setInterval(check,5000);
 return {hide};
}
