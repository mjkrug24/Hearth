// Someone's own page on the wall display: their tasks and nutrition, shown for a moment when the kitchen camera
// recognizes them. Off until chosen, on each device separately. It only comes up when nobody is using the display.
import {escapeHTML as esc} from './calendar-model.js';
import {isNight} from './idle-screen.js';
import {nameList} from './nutrition-people.js';

const key='hearth-person-page',quiet=60e3,stay=45e3,rest=3*60e3,dismissed=15*60e3,most=2;
const plain=value=>String(value||'').trim().toLowerCase();
// Protect may know someone as "Mike Krug" where Hearth says "Mike". A first name only counts when one person has it.
export function personFor(face,people){
 const whole=people.find(name=>plain(name)===plain(face));if(whole)return whole;
 const first=plain(face).split(/\s+/)[0],same=people.filter(name=>plain(name).split(/\s+/)[0]===first);
 return first&&same.length===1?same[0]:'';
}
export const greeting=hour=>hour<5?'Hello':hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';

export function installPersonPage({read,write,account,listen,link,people,person,complete,blocked,onUse}){
 const $=selector=>document.querySelector(selector),section=$('#personSettings');
 section.innerHTML=`<h3>Personal pages</h3><label class="switch-row"><span>Show a person’s page when the camera sees them</span><input type="checkbox" role="switch" id="personOn"></label>
  <p class="muted" id="personNote" role="status"></p><div id="personLinkRow" class="hidden"><label>Address for UniFi Protect<input id="personLink" readonly></label><button type="button" class="button" id="personPreview">Show mine now</button></div>`;
 document.body.insertAdjacentHTML('beforeend','<div id="personPage" class="person-page" hidden role="region" aria-labelledby="personGreeting"><header><h1 id="personGreeting"></h1><button type="button" class="icon" id="personClose" aria-label="Close this page">×</button></header><div id="personDays" class="person-days"></div></div>');
 const page=$('#personPage'),box=$('#personOn');
 let stop=null,who=null,touched=0,shown=[],timer=0,markup='';const last=new Map();
 const on=()=>read(key,false)===true;
 const typing=()=>[...document.querySelectorAll('input:not([type]),input[type=text],input[type=search],input[type=number],textarea')].some(field=>!field.readOnly&&field.checkVisibility()&&field.value!==field.defaultValue);
 const free=()=>document.visibilityState==='visible'&&!blocked()&&!document.querySelector('dialog[open],#authOverlay:not(.hidden)')&&!typing();

 const list=(title,tasks,limit)=>tasks.length?`<h3>${title}</h3><ul class="person-tasks">${tasks.slice(0,limit).map(task=>`<li><label><input type="checkbox" data-person-task="${esc(task.id)}" aria-label="Complete ${esc(task.name)}"><span>${esc(task.name)}${task.late?`<small class="error">${esc(task.late)}</small>`:''}</span></label></li>`).join('')}</ul>${tasks.length>limit?`<p class="muted">+${tasks.length-limit} more</p>`:''}`:'';
 function draw(){
  const days=shown.map(({name})=>person(name)).filter(Boolean);if(!days.length)return hide();
  const pair=days.length>1;
  $('#personGreeting').textContent=`${greeting(new Date().getHours())}, ${nameList(days.map(day=>day.label))}`;
  const next=days.map(day=>`<section class="person-day" aria-label="${esc(day.label)}">${pair?`<h2>${esc(day.label)}</h2>`:''}
   <div class="person-todo">${list('To do',day.tasks,pair?4:6)||'<h3>To do</h3><p class="muted">Nothing due today.</p>'}${pair?'':list('Household',day.household,3)}</div>
   ${day.nutrition?`<div class="person-food"><h3>Nutrition</h3>${day.nutrition}</div>`:''}</section>`).join('');
  if(next!==markup){markup=next;$('#personDays').innerHTML=next;$('#personDays').dataset.count=days.length;}
 }
 function soon(){clearTimeout(timer);const now=Date.now();shown=shown.filter(row=>row.until>now);if(!shown.length)return hide();draw();if(shown.length)timer=setTimeout(soon,Math.min(...shown.map(row=>row.until))-now+50);}
 function hide(){clearTimeout(timer);shown=[];markup='';page.hidden=true;}
 function show(names,time=stay){
  const now=Date.now();
  for(const name of names){last.set(name,now+time+rest);shown=[...shown.filter(row=>row.name!==name),{name,until:now+time}].slice(-most);}
  page.hidden=false;soon();
 }
 function seen(faces){
  const now=Date.now(),known=[...new Set(faces.map(face=>personFor(face,people())).filter(Boolean))];
  const open=!page.hidden,names=known.filter(name=>shown.some(row=>row.name===name)||!(last.get(name)>now));
  if(!on()||!names.length||isNight(new Date())||!free())return;
  // While the page is up, touching it is fine; otherwise a minute without a touch means nobody is busy here.
  if(!open&&now-touched<quiet)return;
  show(names);
 }
 function start(){
  const id=account(),ready=!!listen&&!!id,wanted=ready&&on()&&document.visibilityState==='visible';
  section.classList.toggle('hidden',!ready);box.checked=ready&&on();
  $('#personLinkRow').classList.toggle('hidden',!box.checked);
  $('#personNote').textContent=box.checked?'It shows today’s tasks and nutrition for 45 seconds, and never while someone is using the display, overnight, or during an alarm.':'For the wall display. The kitchen camera has to know the person’s face.';
  if(wanted&&stop&&who===id)return;
  stop?.();stop=null;who=id;if(!wanted){if(!ready)hide();return;}
  stop=listen(seen);
  link().then(address=>{$('#personLink').value=address?`${location.origin}/api/seen/${address}`:'';}).catch(()=>{$('#personLink').value='';$('#personLink').placeholder='Couldn’t load the address. Try again later.';});
 }
 for(const type of ['pointerdown','keydown','wheel'])addEventListener(type,()=>{touched=Date.now();},{passive:true,capture:true});
 // Using the page keeps it up a little longer.
 page.addEventListener('pointerdown',()=>{const until=Date.now()+stay;for(const row of shown)row.until=Math.max(row.until,until);soon();});
 page.addEventListener('change',event=>{const id=event.target.dataset.personTask;if(id)complete(id);});
 function close(){for(const row of shown)last.set(row.name,Date.now()+dismissed);hide();onUse?.();}
 $('#personClose').onclick=close;
 addEventListener('keydown',event=>{if(!page.hidden&&event.key==='Escape')close();});
 box.onchange=()=>{write(key,box.checked);start();};
 $('#personLink').onfocus=event=>event.target.select();
 $('#personPreview').onclick=()=>{$('#settingsDialog').close();show(people().slice(0,1));};
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')start();else{stop?.();stop=null;hide();}});
 // Called whenever someone may have signed in or out, and when anything on the page may have changed.
 return {hide,sync:start,refresh(){if(!page.hidden)draw();}};
}
