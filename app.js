import {installRecipeImages} from './recipe-images.js';
import {installQuickAdd} from './quick-add.js';
import {HouseholdStore} from './household-store.js';
import {installHousehold} from './household-ui.js';
import {kinds,applyChanges,foodKey,quantity} from './household-model.js';
import {dateKey,parseDay,addDays,clock,escapeHTML as esc,safeColor,normalizeEvent,occursOn,layoutEvents,monthDates} from './calendar-model.js';
import {recipes,mealGroups,normalizeCustomRecipe} from './recipes.js';
import {ingredientUnits,macroNames,normalizeIngredientNutrition,normalizeMacros,nutritionDescription,recipeIngredientNutrition} from './nutrition.js';
import {Outbox} from './offline.js';
import {overlaps,shiftedEvent,expandLocal,mergePending} from './planning.js';
import {pb as pocketbase} from './pocketbase.js';
import {loadAccountBackend} from './account-backend.js';
import {installMedia} from './media-ui.js';
const {provider,client:pb,emailAuth=false}=await loadAccountBackend(pocketbase);
const hosted=provider!=='pocketbase';
const hostedCalendar=provider==='supabase'&&pb.googleCalendar;
const guestMode=()=>!!(localStorage.getItem('hearth-guest')||sessionStorage.getItem('hearth-guest'));
let hostedRecovery=false;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{toast('Device storage is full or unavailable.');return false;}};
const localCalendar={id:'local',name:'On this device',backgroundColor:'#2b6777',foregroundColor:'#ffffff',accessRole:'owner'};
// Curated calendar palette — warm, distinct, readable on white text in both light and dark modes.
const calendarPalette=[
 {bg:'#2b6777',fg:'#ffffff'}, // teal (local / primary)
 {bg:'#c44536',fg:'#ffffff'}, // warm red
 {bg:'#7b68a5',fg:'#ffffff'}, // soft purple
 {bg:'#3a7d44',fg:'#ffffff'}, // forest green
 {bg:'#d4853a',fg:'#ffffff'}, // amber / burnt orange
 {bg:'#3872a8',fg:'#ffffff'}, // ocean blue
 {bg:'#b5566e',fg:'#ffffff'}, // rose
 {bg:'#5a8a6f',fg:'#ffffff'}, // sage
 {bg:'#8c6e3f',fg:'#ffffff'}, // warm brown
 {bg:'#4a7c91',fg:'#ffffff'}, // steel teal
];
const calColorKey='hearth-calendar-colors';
function colorizeCalendars(calendars){const saved=read(calColorKey,{});return calendars.map((c,i)=>{const pi=saved[c.id]??((i+1)%calendarPalette.length);const color=calendarPalette[pi]||calendarPalette[0];return {...c,backgroundColor:color.bg,foregroundColor:color.fg};});}
function applyLocalColor(){const saved=read(calColorKey,{});const pi=saved['local'];if(pi!=null&&calendarPalette[pi]){localCalendar.backgroundColor=calendarPalette[pi].bg;localCalendar.foregroundColor=calendarPalette[pi].fg;}}
applyLocalColor();
const settings=read('hearth-settings',{theme:read('hearth-dark-mode',false)?'dark':'system',view:'month'});
const state={date:new Date(),mini:new Date(new Date().getFullYear(),new Date().getMonth(),1),view:settings.view||'month',app:settings.destination||'home',connected:false,configured:false,loading:false,mutating:false,events:[],calendars:[localCalendar],hidden:read('hearth-hidden-calendars',[]),editing:null,home:read('hearth-home',{tasks:[],groceries:[],pantry:[],meals:[]}),shared:false,homeReady:false,homeAccount:'device',account:'device',members:[],partner:null,verified:false,lastCalendarSync:null,lastHomeSync:null,lastError:'',mealWeek:addDays(new Date(),-((new Date().getDay()+6)%7))};
const allRecipes=()=>[...recipes,...homeItems('recipes')];
const outbox=new Outbox();
// Old synced data is never reused across Google accounts or uploaded on connection.
state.localEvents=read('hearth-events',[]).filter(e=>!e.googleEventId).map(e=>normalizeEvent({...e,calendar:'local',googleCalendarId:null}));
state.events=[...state.localEvents];
for(const kind of kinds) state.home[kind]=(state.home[kind]||[]).map(item=>({...item,id:item.id||crypto.randomUUID(),kind}));
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const monthTitle=d=>d.toLocaleDateString(undefined,{month:'long',year:'numeric'});
const shortDate=d=>d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
const timeLabel=t=>{const [h,m]=t.split(':').map(Number);return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h<12?' AM':' PM');};
let toastTimer,syncSequence=0,shareCalendar=null,editingItem=null;
// Restore a dialog's trigger even when a refresh has replaced its original row.
let dialogFocusEpoch=0,lastOutsideFocus=null;
const dialogFocus=new WeakMap();
function focusReference(element){
 if(!(element instanceof HTMLElement)||element===document.body)return null;
 const attributes=[...element.attributes].filter(a=>a.name.startsWith('data-'));
 const selector=element.id?'#'+CSS.escape(element.id):attributes.length?element.tagName.toLowerCase()+attributes.map(a=>'['+a.name+'="'+CSS.escape(a.value)+'"]').join(''):null;
 const summary=element.closest('details')?.querySelector(':scope > summary');
 return {element,selector,summary:summary&&summary!==element?focusReference(summary):null};
}
function availableFocus(reference){
 if(!reference)return null;
 const element=reference.element?.isConnected?reference.element:reference.selector?$$(reference.selector).find(element=>element.checkVisibility()):null;
 return element&&!element.matches(':disabled')&&element.checkVisibility()?element:availableFocus(reference.summary);
}
function rememberDialogFocus(dialog){if(!dialogFocus.has(dialog))dialogFocus.set(dialog,{reference:focusReference(document.activeElement)||lastOutsideFocus,epoch:dialogFocusEpoch});}
document.addEventListener('beforetoggle',event=>{if(event.target instanceof HTMLDialogElement&&event.newState==='open')rememberDialogFocus(event.target);},true);
document.addEventListener('focusin',event=>{const dialog=event.target.closest('dialog');if(dialog){if(!dialogFocus.has(dialog))dialogFocus.set(dialog,{reference:lastOutsideFocus,epoch:dialogFocusEpoch});}else lastOutsideFocus=focusReference(event.target);});
document.addEventListener('close',event=>{
 if(!(event.target instanceof HTMLDialogElement))return;
 const saved=dialogFocus.get(event.target);dialogFocus.delete(event.target);
 requestAnimationFrame(()=>{
  if(!saved||event.target.open)return;
  const openDialogs=$$('dialog[open]'),activeDialog=openDialogs.at(-1);
  if(saved.epoch!==dialogFocusEpoch){if(!activeDialog)($('#authOverlay:not(.hidden) input')||$('.app-tabs [aria-current="page"]'))?.focus({preventScroll:true});return;}
  const target=availableFocus(saved.reference);
  if(target&&(!activeDialog||activeDialog.contains(target)))target.focus({preventScroll:true});
  else if(!activeDialog&&(!document.activeElement?.checkVisibility()||document.activeElement===document.body))$('.app-tabs [aria-current="page"]')?.focus({preventScroll:true});
 });
},true);
document.addEventListener('invalid',event=>{for(let details=event.target.closest('details');details;details=details.parentElement?.closest('details'))details.open=true;},true);
function toast(message){$('#toast').textContent=message;$('#toast').classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.add('hidden'),6000);}
async function api(url,options={}){
 const request={cache:'no-store',credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...options.headers}};
 const requiresAccount=url==='/api/media'||hostedCalendar&&url.startsWith('/api/google/');
 const response=await (requiresAccount&&hostedAccountId()?pb.hearthRequest(url,request):fetch(url,request));
 const data=response.status===204?null:await response.json().catch(()=>({error:'The service returned an unexpected response.'}));
 if(!response.ok){const error=new Error(data?.error||'Request failed');error.status=response.status;throw error;}
 return data;
}
const post=(url,body,method='POST')=>api(url,{method,body:JSON.stringify(body)});
const media=installMedia({account:hostedAccountId,request:signal=>api('/api/media',{signal})});
function notice(message=''){$('#calendarNotice').textContent=message;$('#calendarNotice').classList.toggle('hidden',!message);}
// Household identity is independent of the connected Google calendar.
let householdStore=null,unsubscribeHousehold=null,lastSettingsStore=null,lastSettingsView=null;
function syncSettingsToPocketBase(edits){
 const store=householdStore;if(!store)return;
 const failed=error=>{
  if(store!==householdStore)return;
  state.homeSyncError=error.message;toast('Saved on this device. Account sync needs attention.');renderHome();
 };
 try{store.saveSettings(edits);store.flush().catch(failed);}catch(error){failed(error);}
}
function applyPocketBaseSettings(data,previous,authoritative){
 const removed=key=>previous&&Object.hasOwn(previous,key)&&!Object.hasOwn(data,key);
 if(removed('theme'))data={...data,theme:'system'};
 if(removed('view'))data={...data,view:'month'};
 if(removed('spouse'))data={...data,spouse:''};
 if(removed('calendarColors'))data={...data,calendarColors:{}};
 if(removed('hiddenCalendars'))data={...data,hiddenCalendars:[]};
 if(['light','dark','system'].includes(data.theme)){settings.theme=data.theme;theme();}
 if(['month','week','day','schedule'].includes(data.view)){settings.view=data.view;$('#defaultView').value=data.view;}
 if(data.spouse!==undefined){settings.spouse=data.spouse;$('#spouseSetting').value=data.spouse||'';}
 if(data.calendarColors&&typeof data.calendarColors==='object'){
  write(calColorKey,data.calendarColors);applyLocalColor();state.calendars=colorizeCalendars(state.calendars);renderCalendars();
 }
 if(Array.isArray(data.hiddenCalendars)){state.hidden=data.hiddenCalendars;write('hearth-hidden-calendars',state.hidden);}
 for(const [name,key] of [['favorites','favorites'],['macroLogs','macro-logs']]){
  if(Array.isArray(data[name]))write('hearth-'+key+'-'+state.homeAccount,data[name]);
  else if(authoritative||removed(name))write('hearth-'+key+'-'+state.homeAccount,[]);
 }
 if(data.macroTargets===null||data.macroTargets&&typeof data.macroTargets==='object'){
  write('hearth-macro-targets-'+state.homeAccount,data.macroTargets);
 }else if(authoritative||removed('macroTargets'))write('hearth-macro-targets-'+state.homeAccount,null);
 if(data.workouts&&typeof data.workouts==='object'&&!Array.isArray(data.workouts))write('hearth-workouts-'+state.homeAccount,data.workouts);
 else if(authoritative||removed('workouts'))write('hearth-workouts-'+state.homeAccount,{});
 write('hearth-settings',settings);
}
function renderHouseholdStore(){
 const store=householdStore;if(!store?.current)return;
 state.shared=true;state.homeAccount=store.key;state.members=(store.data.members||[]).map(member=>member.email);
 const items=store.view('items');
 state.home=Object.fromEntries(kinds.map(kind=>[kind,items.filter(item=>item.kind===kind)]));
 state.localEvents=store.view('events').map(event=>normalizeEvent({...event,calendar:'local',googleCalendarId:null}));
 state.events=[...state.events.filter(event=>event.googleCalendarId),...state.localEvents];
 state.homeSyncError=store.error||'';
 state.householdSyncBlocked=!!(store.data.queue[0]?.error||store.refreshError);
 state.homePending=store.data.queue.length+Number(!!store.data.pendingSettings);
 state.homeReady=!!store.data.household;
 const settingsView=store.data.pendingSettings||store.data.settings;
 if(settingsView&&(lastSettingsStore!==store||lastSettingsView!==settingsView)){
  const previous=lastSettingsStore===store?lastSettingsView:null;
  lastSettingsStore=store;lastSettingsView=settingsView;
  applyPocketBaseSettings(settingsView,previous,Object.hasOwn(store.data,'settingsVersion'));
 }
 renderHome();householdUI?.refreshWorkouts?.();render();renderSyncDetails();updatePocketBaseUI();
}
function closeAccountEditors(){
 dialogFocusEpoch++;
 lastOutsideFocus=null;
 for(const id of ['recipeDialog','cookingDialog','customRecipeDialog','recipeImportDialog','workoutDialog','workoutTemplateDialog','macroEntryDialog','itemDialog','previewDialog','pickerDialog','postponeDialog','eventDialog','quickDialog','walmartDialog','syncDialog','mealDraftDialog','leftoversDialog'])$('#'+id)?.close();
 $('#undoDelete').removeAttribute('data-id');
 $('#undoBar').classList.add('hidden');
}
function activateHousehold(){const key=pb.getUrl()+':'+pb.user()?.id;if(householdStore?.identity===key)return;closeAccountEditors();householdStore?.close();state.lastHomeSync=null;householdStore=new HouseholdStore(pb,localStorage,renderHouseholdStore);householdStore.identity=key;renderHouseholdStore();}
function leaveHousehold(){closeAccountEditors();householdStore?.close();householdStore=null;lastSettingsStore=null;lastSettingsView=null;unsubscribeHousehold?.();unsubscribeHousehold=null;state.shared=false;state.homeAccount='device';state.members=[];state.homePending=0;state.homeSyncError='';state.householdSyncBlocked=false;state.lastHomeSync=null;restoreDeviceHome();state.localEvents=read('hearth-events',[]).map(normalizeEvent);state.events=[...state.events.filter(e=>e.googleCalendarId),...state.localEvents];renderHome();householdUI?.refreshWorkouts?.();render();renderSyncDetails();}
async function loadPocketBaseData(){
 if(!pb.isAuthenticated())return;
 activateHousehold();
 const store=householdStore;
 if(store.refreshTask)return store.refreshTask;
 store.refreshTask=(async()=>{
  try{
   await store.flush();
   await store.refresh();
   if(store!==householdStore||!store.current)return;
   state.lastHomeSync=Date.now();
   if(store.data.queue[0]?.status!=='failed')await householdUI.migrateShared();
  }catch(error){
   if(store!==householdStore||!store.current)return;
   state.homeSyncError=error.status===404?(hosted?'Apply the Hearth database migrations to your Supabase project.':'Install the Hearth household migration and hooks on your server.'):error.message;
   renderHome();
  }
  renderSyncDetails();
 })();
 try{await store.refreshTask;}
 finally{store.refreshTask=null;}
}
function setupPocketBaseSubscriptions(){activateHousehold();unsubscribeHousehold?.();unsubscribeHousehold=pb.subscribe('*',()=>loadPocketBaseData());pb.connectRealtime();}
async function saveHouseholdChange(collection,label,changes,expected=null){
 const store=householdStore;
 if(!store)throw Error('Sign in to your Hearth account.');
 const op=store.enqueue(collection,changes,label,{expected});
 await store.flush();
 if(store!==householdStore||!store.current)throw Error('Your Hearth account changed. Reopen this form.');
 if(op.status==='failed')throw Error(op.error);
 return {status:op.result?'saved':'pending',operationId:op.operationId,result:op.result};
}
const householdBatch=(label,changes,expected=null)=>saveHouseholdChange('items',label,changes,expected);
async function uploadDeviceDataToPocketBase(){if(!householdStore)throw Error('Sign in first.');await loadPocketBaseData();const local=read('hearth-home',{}),existing=householdStore.view('items');const changes=kinds.flatMap(k=>(local[k]||[]).filter(i=>!existing.some(x=>x.id===i.id)).map(i=>({item:{...i,kind:k,assignedTo:state.members.includes(i.assignedTo)?i.assignedTo:'',rotation:(i.rotation||[]).filter(m=>state.members.includes(m))}})));for(let i=0;i<changes.length;i+=200)await householdBatch('Import device data',changes.slice(i,i+200));toast(changes.length?'Device lists imported; matching IDs were kept.':'These device lists are already imported.');}

function updatePocketBaseUI(){
 const isAuth=pb.isAuthenticated()&&!hostedRecovery;
 if(!isAuth&&$('#inviteCodePanel'))resetInvitation();
 if($('#householdMembers')){$('#householdName').textContent=householdStore?.data.household?.name||'Connecting to your household…';$('#householdMembers').innerHTML=(householdStore?.data.members||[]).map(m=>'<li>'+esc(m.email)+'</li>').join('');$('#createInvite').classList.toggle('hidden',householdStore?.data.household?.owner!==pb.user()?.id);}
 const accountText=$('#pbAccountText'),accountBtn=$('#pbAccountBtn');
 if(accountText){
  if(isAuth){
   const user=pb.user();
   accountText.textContent=(user?.email||'User').split('@')[0];
  }else if(state.connected&&state.account&&state.account!=='device'){
   accountText.textContent=state.account.split('@')[0];
  }else{
   accountText.textContent='Sign In';
  }
 }
 if(accountBtn){
  const hasAccount=isAuth||(state.connected&&state.account&&state.account!=='device');
  accountBtn.classList.toggle('connected',hasAccount);
  accountBtn.title=isAuth?`Signed in as ${pb.user()?.email||'Hearth user'}`:state.connected?`Google Calendar connected as ${state.account}`:'Sign in to Hearth';
 }
 const disconnected=$('#pbDisconnectedState'),connected=$('#pbConnectedState');
 if(!disconnected||!connected)return;
 disconnected.classList.toggle('hidden',isAuth);
 connected.classList.toggle('hidden',!isAuth);
 if(isAuth){
  const user=pb.user();
  $('#pbUserEmail').textContent=user?.email||'Signed in to Hearth';
  $('#pbServerUrl').textContent=hosted?'Hosted Hearth sync':pb.getUrl();
 }else{
  $('#pbUrlInput').value=pb.getUrl();
 }
}
function calendarFor(e){return state.calendars.find(c=>c.id===(e.googleCalendarId||'local'))||localCalendar;}
function paint(e){const c=calendarFor(e);return `background:${safeColor(c.backgroundColor)};color:${safeColor(c.foregroundColor)}`;}
let listCache={source:null,key:'',value:null};
function displayEvents(){const from=dateKey(addDays(new Date(state.date.getFullYear(),state.date.getMonth(),1),-7)),to=dateKey(addDays(new Date(state.date.getFullYear(),state.date.getMonth()+1,1),190)),key=state.date.getTime()+'|'+state.account+'|'+outbox.revision;if(listCache.source===state.events&&listCache.key===key)return listCache.value;const value=mergePending(expandLocal(state.events,from,to),outbox.forAccount(state.account));listCache={source:state.events,key,value};return value;}
function events(){const q=$('#searchInput').value.trim().toLowerCase();return displayEvents().filter(e=>!state.hidden.includes(e.googleCalendarId||'local')&&(!q||[e.title,e.notes,e.location].some(s=>(s||'').toLowerCase().includes(q))));}
function saveLocal(){state.localEvents=state.events.filter(e=>!e.googleEventId);write('hearth-events',state.localEvents);}
function hostedAccountId(){
 if(provider!=='supabase'||hostedRecovery)return null;
 const id=pb.user()?.id;
 return id&&(!pb.persisted||read(pb.storageKey,null)?.record?.id===id)?id:null;
}
function calendarCacheKey(){
 if(!hosted)return 'hearth-account-cache';
 const id=hostedAccountId();
 return id?'hearth-account-cache:'+id:null;
}
function resetCalendar(){
 ++syncSequence;
 Object.assign(state,{connected:false,verified:false,account:'device',partner:null,calendars:[localCalendar],events:[...state.localEvents],lastCalendarSync:null,loading:false});
 $('#connectBtn').disabled=false;
}
function updateCalendarActions(){
 const button=$('#connectBtn'),accountAction=$('#signInBtn');
 if(hosted){
  const signedIn=pb.isAuthenticated();
  const label=signedIn?'Allow Calendar access':'Sign in with Google';
  button.textContent=state.connected?'Sync now':label;
  button.classList.toggle('hidden',!hostedCalendar);
  accountAction.textContent=label;
  accountAction.classList.toggle('hidden',!hostedCalendar||state.connected||!signedIn);
  $('#disconnectBtn').classList.add('hidden');
 }else{
  button.textContent=state.connected?'Sync now':'Connect Google';
  accountAction.textContent=state.connected?'Switch Google account':'Connect Google';
  $('#disconnectBtn').classList.toggle('hidden',!state.connected);
 }
}
function syncRange(){let start=new Date(state.date.getFullYear(),state.date.getMonth(),1),end=new Date(state.date.getFullYear(),state.date.getMonth()+1,1);if(state.app==='home'||state.view==='schedule'){start=parseDay(dateKey(new Date()));end=addDays(start,state.app==='home'?14:180);}else{start=addDays(start,-7);end=addDays(end,7);}return {from:start.toISOString(),to:end.toISOString()};}
async function sync(){
  if(!state.connected||state.mutating)return;
  const sequence=++syncSequence;state.loading=true;$('#connectBtn').disabled=true;$('#syncStatus').textContent='Syncing…';notice();
  try{const remote=await api('/api/google/events?'+new URLSearchParams(syncRange()));if(sequence!==syncSequence)return;
    state.calendars=colorizeCalendars(remote.calendars);state.events=[...remote.events.map(normalizeEvent),...state.localEvents];if(state.account==='device')state.account=remote.calendars.find(c=>c.primary)?.id||'device';state.lastCalendarSync=Date.now();state.lastError='';cacheAccount();
    $('#syncStatus').textContent='Synced at '+new Date().toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    if(remote.warnings?.length){notice(remote.warnings.join(' '));state.lastError=remote.warnings.join(' ');}render();renderDashboard();
  }catch(error){
   if(sequence!==syncSequence)return;
   $('#syncStatus').textContent='Sync failed — retry';notice(error.message);
   if(error.status===401){
    if(hosted){
     const key=calendarCacheKey();if(key)localStorage.removeItem(key);
     resetCalendar();updateCalendarActions();render();renderDashboard();
    }else{state.connected=false;$('#connectBtn').textContent='Reconnect';}
   }
  }
  finally{if(sequence===syncSequence){state.loading=false;$('#connectBtn').disabled=false;}}
}
async function initConnection(){
  const key=calendarCacheKey();
  try{
   const s=await api('/api/google/status');
   if(key!==calendarCacheKey())return;
   if(state.account!==(s.account||'device'))$$('dialog[open]:not(#hostedRecoveryDialog)').forEach(dialog=>dialog.close());
   if(hosted&&!s.connected){resetCalendar();if(key)localStorage.removeItem(key);}
   state.connected=s.connected;state.configured=s.configured;state.verified=!!s.connected;state.account=s.account||'device';state.partner=s.partner||null;state.householdConfigured=s.householdConfigured;
   updateCalendarActions();
   $('#syncStatus').textContent=s.connected?'Connected':!s.configured?'Google Calendar is unavailable':hosted&&pb.isAuthenticated()?'Calendar access needs permission':'Sign in to see your calendars';
   if(s.connected){
    localStorage.setItem('hearth-google-authed','1');
    if(!hosted||pb.isAuthenticated()||guestMode())hideAuthOverlay();
    state.events=[...state.localEvents];await sync();await flushQueue();
   }else{
    localStorage.removeItem('hearth-google-authed');
    if(!pb.isAuthenticated()&&!guestMode()&&$('#authOverlay').classList.contains('hidden'))showAuthOverlay();
   }
  }
  catch{
   if(key!==calendarCacheKey())return;
   const cached=key?read(key,null):null;
   if(cached){Object.assign(state,{account:cached.account,calendars:colorizeCalendars(cached.calendars),events:[...cached.events.filter(e=>e.googleCalendarId),...state.localEvents],connected:true,partner:cached.partner,verified:false});}
   updateCalendarActions();
   $('#syncStatus').textContent=cached?'Offline · cached calendars':'Offline · local calendar';
   if(cached)$('#connectBtn').textContent='Retry sync';
  }
  updatePocketBaseUI();await loadHome();render();
}
function renderCalendars(){
  const groups=state.connected?[['My calendars',state.calendars.filter(c=>c.accessRole==='owner')],['Other calendars',state.calendars.filter(c=>c.accessRole!=='owner')]]:[['Local calendar',[localCalendar]]];
  $('#calendarLists').innerHTML=groups.map(([name,list])=>`<section class="calendar-group"><h3>${name}</h3>${list.map(c=>`<div class="calendar-row"><button type="button" class="color-swatch" data-color-for="${esc(c.id)}" style="background:${safeColor(c.backgroundColor)}" aria-label="Change color for ${esc(c.name)}" title="Change color"></button><label title="${esc(c.name)}"><input type="checkbox" data-calendar="${esc(c.id)}" style="accent-color:${safeColor(c.backgroundColor)}" ${state.hidden.includes(c.id)?'':'checked'}><span>${esc(c.name)}</span></label>${state.connected&&c.accessRole==='owner'?`<button class="icon" data-share="${esc(c.id)}" aria-label="Share ${esc(c.name)}">↗</button>`:''}</div>`).join('')||'<p class="muted">No calendars in this group.</p>'}</section>`).join('');
}
function renderMini(){const first=state.mini,start=addDays(first,-first.getDay());$('#miniTitle').textContent=monthTitle(first);$('#miniGrid').innerHTML=['S','M','T','W','T','F','S'].map(x=>`<span>${x}</span>`).join('')+Array.from({length:42},(_,i)=>{const d=addDays(start,i);return `<button data-day="${dateKey(d)}" class="${d.getMonth()!==first.getMonth()?'dim ':''}${dateKey(d)===dateKey(state.date)?'selected':''}" aria-label="${esc(d.toDateString())}">${d.getDate()}</button>`;}).join('');}
function chip(e){return `<button class="event-chip" data-event="${esc(e.id)}" style="${paint(e)}" title="${esc(e.title)}">${e.pending?'◷ ':''}${e.allDay?'':esc(timeLabel(e.time))+' '}${esc(e.title)}${e.localParentId?' ↻':''}</button>`;}
function renderMonth(){const dates=monthDates(state.date);return `<div class="month"><div class="weekdays">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(s=>`<span>${s}</span>`).join('')}</div><div class="month-grid" style="grid-template-rows:repeat(${dates.length/7},minmax(85px,1fr))">${dates.map(d=>{const key=dateKey(d);return `<div class="day-cell ${key===dateKey(new Date())?'today':''}" data-new-day="${key}"><button class="day-num ${d.getMonth()!==state.date.getMonth()?'dim':''}" data-new-day="${key}" aria-label="Create event on ${key}">${d.getDate()}</button>${events().filter(e=>occursOn(e,key)).map(chip).join('')}</div>`;}).join('')}</div></div>`;}
function renderTimeline(){
  const start=state.view==='day'?state.date:addDays(state.date,-state.date.getDay()),days=Array.from({length:state.view==='day'?1:7},(_,i)=>addDays(start,i)),cols=`60px repeat(${days.length},minmax(0,1fr))`,current=dateKey(new Date());
  return `<div class="timeline" style="grid-template-columns:${cols};${days.length===1?'min-width:0':''}"><div class="timeline-header" style="grid-template-columns:${cols}"><div class="timeline-zone">All day</div>${days.map(d=>`<div class="timeline-day-head ${dateKey(d)===current?'today':''}"><div class="weekday">${d.toLocaleDateString(undefined,{weekday:'short'})}</div><div class="date-circle">${d.getDate()}</div><div class="all-day">${events().filter(e=>e.allDay&&occursOn(e,dateKey(d))).map(chip).join('')}</div></div>`).join('')}</div><div class="time-gutter">${Array.from({length:24},(_,h)=>`<span class="hour-label" data-hour="${h}" style="top:${h*60}px">${timeLabel(String(h).padStart(2,'0')+':00')}</span>`).join('')}</div>${days.map(d=>{const key=dateKey(d);return `<div class="time-day" data-time-day="${key}">${layoutEvents(events(),key).map(s=>`<button class="timed-event" data-event="${esc(s.event.id)}" style="top:${s.start}px;height:${s.end-s.start}px;left:calc(${s.lane/s.lanes*100}% + 2px);width:calc(${100/s.lanes}% - 4px);${paint(s.event)}" title="${esc(s.event.title+' · '+timeLabel(s.event.time)+' – '+timeLabel(s.event.end))}"><b>${esc(s.event.title)}</b><small>${esc(timeLabel(s.event.time)+' – '+timeLabel(s.event.end))}</small></button>`).join('')}${key===current?`<div class="now-line" style="top:${new Date().getHours()*60+new Date().getMinutes()}px"></div>`:''}</div>`;}).join('')}</div>`;
}
function renderAgenda(){
 const today=dateKey(new Date()),end=addDays(parseDay(today),180),days=[];
 for(let d=parseDay(today);d<end;d=addDays(d,1)){const list=events().filter(e=>occursOn(e,dateKey(d))).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||(a.time||'').localeCompare(b.time||''));if(list.length)days.push(`<section class="agenda-day"><div class="agenda-date">${esc(d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))}</div><div>${list.map(e=>`<button class="agenda-event" data-event="${esc(e.id)}" style="border-color:${safeColor(calendarFor(e).backgroundColor)}"><time>${e.allDay?'All day':esc(timeLabel(e.time)+' – '+timeLabel(e.end))}</time><span>${esc(e.title)}<small class="muted"> · ${esc(calendarFor(e).name)}</small></span></button>`).join('')}</div></section>`);}
 return '<div class="agenda">'+(days.join('')||'<p class="empty">No upcoming events match your selected calendars and search.</p>')+'</div>';
}
function render(){
  renderMini();renderCalendars();$('#viewSelect').value=state.view;
  const title=state.view==='schedule'?'Upcoming · next 6 months':state.view==='day'?state.date.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric',year:'numeric'}):state.view==='week'?shortDate(addDays(state.date,-state.date.getDay()))+' – '+shortDate(addDays(state.date,6-state.date.getDay())):monthTitle(state.date);
  $('#periodTitle').textContent=title;$('#prevBtn').disabled=$('#nextBtn').disabled=state.view==='schedule';
  const scroll=$('#calendarContent').scrollTop;$('#calendarContent').innerHTML=state.view==='month'?renderMonth():state.view==='schedule'?renderAgenda():renderTimeline();$('#calendarContent').scrollTop=scroll;
  $('#calendarFooter').textContent=zone+' · '+(state.connected?'Google events · refreshes every minute while open':'Local events stay on this device');
  $('#createBtn').disabled=state.connected&&!state.calendars.some(c=>['owner','writer'].includes(c.accessRole));decorateTimedEvents();renderSyncDetails();
}
function navigate(delta){if(state.view==='month'){state.date=new Date(state.date.getFullYear(),state.date.getMonth()+delta,1);}else state.date=addDays(state.date,delta*(state.view==='week'?7:1));state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);render();sync();}
function toggleAllDay(){for(const el of $$('.time-field'))el.classList.toggle('hidden',$('#allDay').checked);$('#eventTime').required=$('#eventEnd').required=!$('#allDay').checked;}
function openEvent(e=null,day=dateKey(state.date),time='10:00'){
 if(state.loading||state.mutating)return toast('Wait for the current calendar operation to finish.');
 state.editing=e;$('#eventForm').reset();$('#eventMore').open=!!e;$('#eventError').textContent='';
 const writable=state.calendars.filter(c=>['owner','writer'].includes(c.accessRole)),c=e?calendarFor(e):writable.find(x=>x.primary)||writable[0];
 if(!c)return toast('No writable calendar is available.');
 const readOnly=!!e&&(!['owner','writer'].includes(c.accessRole)||e.eventType&&e.eventType!=='default');
 const end=new Date(day+'T'+time);end.setHours(end.getHours()+1);
 $('#eventHeading').textContent=readOnly?'Event details':e?'Edit event':'New event';$('#eventTitle').value=e?.title||'';$('#eventDate').value=e?.date||day;$('#eventTime').value=e?.time||time;$('#eventEnd').value=e?.end||clock(end);$('#allDay').checked=e?.allDay||false;
 $('#eventEndDate').value=e?(e.allDay?dateKey(addDays(parseDay(e.endDate),-1)):e.endDate):dateKey(end);
 $('#eventCalendar').innerHTML=(e?[c]:writable).map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');$('#eventCalendar').value=c.id;
 $('#eventLocation').value=e?.location||'';$('#eventNotes').value=e?.notes||'';$('#eventReminder').value=e?.reminder||'default';$('#eventTimezone').textContent='Times shown in '+zone;
 $('#eventRepeat').value=e?.repeat||'none';$('#eventRepeatCount').value=e?.repeatCount||12;$('#eventConflicts').classList.add('hidden');
 $('#eventInfo').textContent=readOnly?'This event is read-only here. Open it in Google for more options.':e?.recurringEventId||e?.localParentId?'Changes apply to this occurrence only. Create a new series to use a different repeat pattern.':e?'The event stays on its original calendar.':'All-day end dates include the selected last day.';
 for(const input of $$('#eventForm input, #eventForm textarea, #eventForm select'))input.disabled=readOnly;
 $('#eventCalendar').disabled=!!e||readOnly;$('#eventRepeat').disabled=$('#eventRepeatCount').disabled=!!e||readOnly;$('#deleteBtn').classList.toggle('hidden',!e||readOnly);$('#saveEventBtn').classList.toggle('hidden',readOnly);
 $('#googleEventLink').classList.toggle('hidden',!e?.htmlLink);$('#googleEventLink').href=e?.htmlLink?.startsWith('https://')?e.htmlLink:'#';
 toggleAllDay();$('#eventDialog').showModal();$('#eventTitle').focus();
}
async function saveEvent(ev){
 ev.preventDefault();const old=state.editing,allDay=$('#allDay').checked;
 const data={...old,id:old?.id||crypto.randomUUID(),title:$('#eventTitle').value.trim(),date:$('#eventDate').value,endDate:$('#eventEndDate').value,time:$('#eventTime').value,end:$('#eventEnd').value,allDay,location:$('#eventLocation').value,notes:$('#eventNotes').value,reminder:$('#eventReminder').value,googleCalendarId:state.connected?$('#eventCalendar').value:null,repeat:old?'none':$('#eventRepeat').value,repeatCount:Number($('#eventRepeatCount').value),timeZone:zone};
 if(!data.title)return;
 if(allDay){if(data.endDate<data.date){$('#eventError').textContent='End date must be on or after start date.';return;}data.endDate=dateKey(addDays(parseDay(data.endDate),1));}
 else{const a=new Date(data.date+'T'+data.time),b=new Date(data.endDate+'T'+data.end);if(!(b>a)){$('#eventError').textContent='End must be after start. Use the next date for overnight events.';return;}data.startDateTime=a.toISOString();data.endDateTime=b.toISOString();}
 state.mutating=true;$('#saveEventBtn').disabled=true;$('#deleteBtn').disabled=true;++syncSequence;state.loading=false;
 try{const changedTime=!old||['date','endDate','time','end','allDay'].some(k=>old[k]!==data[k]);const conflicts=changedTime?displayEvents().filter(e=>e.id!==old?.id&&e.localParentId!==old?.id&&overlaps(e,data)):[];if(conflicts.length&&!confirm('This overlaps '+conflicts.map(e=>e.title).slice(0,3).join(', ')+'. Save anyway?'))return;await persistEvent(data,old);$('#eventDialog').close();render();renderDashboard();}
 catch(error){$('#eventError').textContent=error.message;}
 finally{state.mutating=false;$('#saveEventBtn').disabled=false;$('#deleteBtn').disabled=false;$('#connectBtn').disabled=false;}
}
async function deleteEvent(){
 const e=state.editing;if(!e)return;
 if(householdStore&&!e.googleCalendarId){
  const store=householdStore,parent=state.localEvents.find(x=>x.id===e.localParentId);
  const changes=parent?[{item:{...parent,excludedDates:[...new Set([...(parent.excludedDates||[]),e.occurrenceDate])]}}]:[{item:e,remove:true}];
  try{
   const result=await saveHouseholdChange('events','Delete '+e.title,changes);
   if(store!==householdStore)return;
   $('#eventDialog').close();
   toast(result.status==='pending'?'Deletion waiting to sync':'Event deleted');
  }catch(error){if(store===householdStore)$('#eventError').textContent=error.message;}
  return;
 }
 if(e.pending)return toast('Sync or discard this pending edit in Sync details before deleting it.');
 try{deferDelete({type:'event',item:e,before:e,account:state.connected?state.account:'device'});$('#eventDialog').close();render();}catch(error){$('#eventError').textContent=error.message;}
}
function theme(){const dark=settings.theme==='dark'||settings.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.dataset.theme=dark?'dark':'light';$('#themeSelect').value=settings.theme;write('hearth-settings',settings);}
function openSettings(){
 $('#defaultView').value=settings.view;
 $('#timezoneLabel').textContent=zone;
 $('#settingsDialog').showModal();
}
function openAccount(){
 updatePocketBaseUI();
 $('#accountStatus').textContent=state.connected?'Google Calendar is connected in this browser.':state.configured?'Sign in with Google to load your calendars.':'Google connection needs deployment configuration.';
 updateCalendarActions();
 $('#storageExplanation').textContent=state.shared?'Recipes, meals, tasks, pantry, and shopping are shared with your household and refresh while a household screen is open.':'Household lists and recipes currently save on this device. Connect a configured household to share them across devices.';
 $('#accountDialog').showModal();
}
function restoreDeviceHome(){state.home=read('hearth-home',{tasks:[],groceries:[],pantry:[],meals:[]});for(const kind of kinds)state.home[kind]=(state.home[kind]||[]).map(item=>({...item,id:item.id||crypto.randomUUID(),kind}));}
async function loadHome(){if(pb.isAuthenticated()&&!hostedRecovery)await loadPocketBaseData();else{state.homeReady=true;renderHome();}}
function homeItems(kind){let home=state.home;if(!state.shared)for(const op of outbox.forAccount('device')){if(op.status==='failed')break;if(op.type==='batch')home=applyChanges(home,op.changes);if(op.type==='home')home=applyChanges(home,[{item:{...op.item,pending:true},remove:op.action==='delete'}]);}return home[kind]||[];}
function renderHome(){householdUI.render();}
async function homeChange(kind,item,remove=false){
 item={...item,kind};
 if(state.shared){
  if(!remove)return householdBatch('Save '+item.name,[{item}]);
  const store=householdStore,op=store.enqueue('items',[{item,remove:true}],'Delete '+item.name,{delay:10000});
  $('#undoBar span').textContent='Removed '+item.name;
  $('#undoBar').classList.remove('hidden');
  $('#undoDelete').dataset.id=op.operationId;
  setTimeout(()=>{if(store===householdStore)store.flush().catch(error=>toast(error.message));},10100);
  return {status:'pending',operationId:op.operationId};
 }
 if(remove){deferDelete({type:'home',item,before:item,account:'device'});renderHome();return;}
 const next=applyChanges(state.home,[{item}]);
 localStorage.setItem('hearth-home',JSON.stringify(next));
 state.home=next;
 renderHome();
}
for(const [button,kind] of [['#clearTasks','tasks'],['#clearGroceries','groceries']])$(button).onclick=async()=>{const completed=state.home[kind].filter(x=>x.done);if(!completed.length)return toast('No completed items to clear.');if(!confirm('Remove '+completed.length+' completed items?'))return;$(button).disabled=true;try{for(const item of completed)await homeChange(kind,item,true);}catch{}finally{$(button).disabled=false;}};
$('#mealForm').onsubmit=e=>{e.preventDefault();const groups=mealGroups($('#mealInput').value);$('#mealResult').innerHTML=groups.map(g=>`<div>${g.found.length?'✓':'○'} ${esc(g.name)}: ${g.found.length?esc(g.found.join(', ')):'not recognized'}</div>`).join('')+'<p class="muted">Missing recognition is not proof an ingredient is absent. Use this as a planning checklist; adjust portions to your needs.</p>';};
$('#shareForm').onsubmit=async e=>{e.preventDefault();const button=$('#shareAddBtn'),email=$('#shareEmail').value.trim();if(!email)return;button.disabled=true;$('#shareError').textContent='';try{await post('/api/google/share',{calendar:shareCalendar.id,email,role:$('#shareRole').value});$('#shareEmail').value='';toast('Shared with '+email);await loadSharing();}catch(error){$('#shareError').textContent=error.message;}finally{button.disabled=false;}};
document.addEventListener('click',async e=>{
 const popover=$('.color-palette-popover');
 if(popover&&!e.target.closest('.color-palette-popover')&&!e.target.closest('[data-color-for]'))popover.remove();
 const b=e.target.closest('button,a');if(b?.hasAttribute('data-close')){b.closest('dialog').close();return;}
 if(b?.dataset.event){if(state.suppressClick){state.suppressClick=false;return;}openEvent(displayEvents().find(x=>x.id===b.dataset.event));return;}
 if(b?.dataset.day){state.date=parseDay(b.dataset.day);state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);render();sync();return;}
 if(b?.dataset.share){shareCalendar=state.calendars.find(c=>c.id===b.dataset.share);$('#shareName').textContent=shareCalendar.name;$('#shareEmail').value=state.partner||settings.spouse||'';$('#shareRole').value='reader';$('#shareError').textContent='';$('#shareDialog').showModal();loadSharing();return;}
 if(b?.dataset.colorFor){const calId=b.dataset.colorFor;const existing=$('.color-palette-popover');const wasSame=existing&&existing.dataset.calId===calId;existing?.remove();if(wasSame)return;const pop=document.createElement('div');pop.className='color-palette-popover';pop.dataset.calId=calId;pop.innerHTML=calendarPalette.map((p,i)=>`<button type="button" class="palette-dot${safeColor((state.calendars.find(c=>c.id===calId)||localCalendar).backgroundColor)===p.bg?' selected':''}" data-pick-color="${i}" data-pick-cal="${esc(calId)}" style="background:${p.bg}" aria-label="Color ${i+1}" title="Select color"></button>`).join('');b.closest('.calendar-row').appendChild(pop);return;}
 if(b?.dataset.pickColor!=null){const calId=b.dataset.pickCal,pi=Number(b.dataset.pickColor);const saved=read(calColorKey,{});saved[calId]=pi;write(calColorKey,saved);syncSettingsToPocketBase({calendarColors:saved});$('.color-palette-popover')?.remove();if(calId==='local'){applyLocalColor();const localInState=state.calendars.find(c=>c.id==='local');if(localInState){localInState.backgroundColor=localCalendar.backgroundColor;localInState.foregroundColor=localCalendar.foregroundColor;}}else{state.calendars=colorizeCalendars(state.calendars.map(c=>({...c})));}renderCalendars();render();renderDashboard();return;}
 if(b?.dataset.recipe){openRecipe(b.dataset.recipe);return;}
 if(b?.dataset.deleteItem||b?.dataset.editItem){const kind=b.dataset.kind,item=homeItems(kind).find(x=>x.id===(b.dataset.deleteItem||b.dataset.editItem));if(!item)return;if(b.dataset.deleteItem){try{await homeChange(kind,item,true);}catch{}}else{editingItem={...item,kind};$('#itemName').value=item.name;$('#itemDue').value=item.due||'';$('#itemQuantity').value=item.quantity||'';$('#taskFields').classList.toggle('hidden',kind!=='tasks');$('#inventoryFields').classList.toggle('hidden',!['pantry','groceries'].includes(kind));$('#itemAssignee').innerHTML='<option value="">Anyone</option>'+[...new Set((state.shared?state.members:['device']))].map(email=>`<option value="${esc(email)}">${esc(person(email))}</option>`).join('');$('#itemAssignee').value=item.assignedTo||'';$('#itemPriority').value=item.priority||'normal';$('#itemRepeat').value=item.repeat||'none';$('#itemAmount').value=item.amount||'';$('#itemUnit').value=item.unit||'each';householdUI.prepareItem(item);$('#itemError').textContent='';$('#itemDialog').showModal();}return;}
 const day=e.target.closest('[data-new-day]');if(day){openEvent(null,day.dataset.newDay);return;}
 const timeline=e.target.closest('[data-time-day]');if(timeline){const min=Math.max(0,Math.min(1425,Math.floor((e.clientY-timeline.getBoundingClientRect().top)/15)*15));openEvent(null,timeline.dataset.timeDay,String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0'));}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('.color-palette-popover')?.remove();});
document.addEventListener('change',async e=>{if(e.target.dataset.calendar){const id=e.target.dataset.calendar;state.hidden=state.hidden.filter(x=>x!==id);if(!e.target.checked)state.hidden.push(id);write('hearth-hidden-calendars',state.hidden);syncSettingsToPocketBase({hiddenCalendars:state.hidden});render();renderDashboard();}if(e.target.dataset.check){const kind=e.target.dataset.kind,item=homeItems(kind).find(x=>x.id===e.target.dataset.check);try{await completeItem(kind,item,e.target.checked);}catch(error){toast(error.message);}}});
$('#todayBtn').onclick=()=>{state.date=new Date();state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);render();sync();};
$('#prevBtn').onclick=()=>navigate(-1);$('#nextBtn').onclick=()=>navigate(1);
$('#miniPrev').onclick=()=>{state.mini=new Date(state.mini.getFullYear(),state.mini.getMonth()-1,1);renderMini();};$('#miniNext').onclick=()=>{state.mini=new Date(state.mini.getFullYear(),state.mini.getMonth()+1,1);renderMini();};
$('#viewSelect').onchange=e=>{state.view=e.target.value;$('#calendarContent').scrollTop=0;render();if(['day','week'].includes(state.view))$('#calendarContent').scrollTop=420;sync();};
const calendarCreate=$('#createBtn');calendarCreate.className='primary calendar-create';calendarCreate.textContent='Add event';$('.toolbar').append(calendarCreate);
$('#searchInput').oninput=render;calendarCreate.onclick=()=>openEvent();$('#allDay').onchange=toggleAllDay;$('#eventForm').onsubmit=saveEvent;$('#deleteBtn').onclick=deleteEvent;
function signInForCalendar(button){
 if(hostedCalendar)return signInWithHostedGoogle(button,button.id==='signInBtn'?$('#accountStatus'):$('#syncStatus'));
 if(!hosted)location.assign('/auth/google');
}
$('#connectBtn').onclick=()=>state.connected?sync():signInForCalendar($('#connectBtn'));
$('#signInBtn').onclick=()=>signInForCalendar($('#signInBtn'));
$('#disconnectBtn').onclick=async()=>{try{await post('/api/google/status',{},'DELETE');++syncSequence;state.connected=false;state.account='device';state.verified=false;localStorage.removeItem('hearth-account-cache');localStorage.removeItem('hearth-google-authed');state.events=[...state.localEvents];state.calendars=[localCalendar];$('#settingsDialog').close();await initConnection();toast('Disconnected Google account.');if(!pb.isAuthenticated()&&!localStorage.getItem('hearth-guest')&&!sessionStorage.getItem('hearth-guest')){showAuthOverlay();}}catch(e){toast(e.message);}};
$('#themeSelect').onchange=e=>{settings.theme=e.target.value;theme();syncSettingsToPocketBase({theme:settings.theme});};matchMedia('(prefers-color-scheme: dark)').addEventListener('change',theme);
$('#defaultView').onchange=e=>{settings.view=e.target.value;write('hearth-settings',settings);syncSettingsToPocketBase({view:settings.view});};
$('#settingsBtn').onclick=openSettings;
$('#accountBtn').onclick=openAccount;
$('#menuBtn').onclick=()=>document.body.classList.toggle(matchMedia('(max-width:700px)').matches?'sidebar-open':'sidebar-closed');
document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select,dialog')||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key.toLowerCase()==='t')$('#todayBtn').click();if(e.key.toLowerCase()==='c')openEvent();});
setInterval(()=>{if(!document.hidden&&state.connected&&!state.loading&&!state.mutating&&!$('dialog[open]'))sync();},60000);
setInterval(()=>{if(!document.hidden&&(hosted||state.app!=='calendar')&&state.shared)loadHome();},15000);
$('#itemForm').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('.primary');button.disabled=true;try{const item={...editingItem,name:$('#itemName').value.trim(),due:$('#itemDue').value,quantity:$('#itemQuantity').value,assignedTo:$('#itemAssignee').value,priority:$('#itemPriority').value,repeat:$('#itemRepeat').value,amount:Number($('#itemAmount').value)||0,unit:$('#itemUnit').value,...householdUI.itemFields()};if(item.kind==='groceries'&&(foodKey(item)!==foodKey(editingItem)||Number(editingItem.amount||0)!==item.amount))delete item.planAmount;if(item.kind==='tasks'&&item.repeat!=='none'&&!item.due)throw Error('Add a due date for a recurring chore.');if(item.kind==='tasks'&&item.due!==editingItem.due)item.scheduledDue=editingItem.scheduledDue||editingItem.due;if(item.repeat!==editingItem.repeat){item.scheduledDue=item.due;item.seriesAnchor=item.due;}await homeChange(item.kind,item);$('#itemDialog').close();}catch(error){$('#itemError').textContent=error.message;}finally{button.disabled=false;}};

const oauthResult=new URLSearchParams(location.search).get('sync');if(oauthResult){history.replaceState({},'',location.pathname);if(oauthResult==='connected'){localStorage.setItem('hearth-google-authed','1');hideAuthOverlay();toast('Connected Google account and calendar');}else toast('Google connection: '+oauthResult.replaceAll('-',' '));}
// Planning, account-bound offline writes, and delayed deletion.
function person(email){return email==='device'?'Me (this device)':email===pb.user()?.email?'Me':email===state.partner?'Spouse':email;}
function cacheAccount(){const key=calendarCacheKey();if(key&&state.connected&&state.account!=='device')write(key,{account:state.account,calendars:state.calendars,events:state.events.filter(e=>e.googleCalendarId),partner:state.partner,lastCalendarSync:state.lastCalendarSync,lastHomeSync:state.lastHomeSync});}
function enqueue(op){const row=outbox.add(op);state.lastError='';renderSyncDetails();return row;}
function applyLocalEvent(item,remove=false){
 if(item.localParentId){state.events=state.events.map(e=>e.id===item.localParentId?{...e,excludedDates:[...new Set([...(e.excludedDates||[]),item.occurrenceDate])]}:e);}
 state.events=state.events.filter(e=>e.id!==item.id);if(!remove)state.events.push(item);saveLocal();
}
async function persistEvent(item,before){
 const waiting=outbox.forAccount(state.account).find(op=>op.type==='event'&&op.action==='upsert'&&op.item.id===item.id);
 if(waiting){if(waiting.status==='sending')throw Error('This event is being sent. Try again shortly.');waiting.item={...waiting.item,...item,pending:undefined};waiting.status='pending';waiting.error='';outbox.persist();toast('Pending change updated');return;}
 const data={...item,clientEventId:item.clientEventId||crypto.randomUUID().replaceAll('-',''),account:state.account};
 if(!state.connected||!data.googleCalendarId){
  if(householdStore){
   const store=householdStore,changes=[{item:data}];
   const parent=state.localEvents.find(e=>e.id===data.localParentId);
   if(parent)changes.unshift({item:{...parent,excludedDates:[...new Set([...(parent.excludedDates||[]),data.occurrenceDate])]}});
   const result=await saveHouseholdChange('events','Save '+data.title,changes);
   if(store===householdStore)toast(result.status==='pending'?'Event waiting to sync':'Event saved to Hearth');
  }else{
   applyLocalEvent(data);
   toast('Saved on this device');
  }
  return;
 }
 try{if(!navigator.onLine||!state.verified)throw new TypeError('Offline');const result=await post('/api/google/events',data);const saved=normalizeEvent(result.event);state.events=state.events.filter(e=>e.id!==before?.id&&e.id!==saved.id);state.events.push(saved);cacheAccount();toast('Saved to Google Calendar');if(data.repeat&&data.repeat!=='none')setTimeout(sync,0);}
 catch(e){if(e.status&&e.status<500&&e.status!==429)throw e;enqueue({type:'event',action:'upsert',item:data,before,account:state.account});toast('Saved offline · waiting to sync');render();}
}
function deferDelete(op){const row=enqueue({...op,action:'delete',notBefore:Date.now()+10000});$('#undoBar span').textContent='Removed “'+(op.item.title||op.item.name)+'” · undo before it syncs';$('#undoBar').classList.remove('hidden');$('#undoDelete').dataset.id=row.id;setTimeout(()=>{flushQueue();renderSyncDetails();},10100);}
function rebasePending(items){let changed=false;for(const op of outbox.forAccount(state.account).filter(o=>o.type==='batch')){for(const expected of op.expected){const saved=items.find(i=>i.id===expected.id);if(saved){expected.updated_at=saved.updated_at;changed=true;}}}if(changed)outbox.persist();}
async function flushQueue(){
 const store=householdStore;
 try{await store?.flush();}
 catch(error){if(store===householdStore){state.homeSyncError=error.message;renderHome();renderSyncDetails();}}
 if(state.flushing||state.mutating)return;state.flushing=true;
 try{
  await outbox.flush('device',async op=>{if(op.type==='event'){if(state.shared){const events=read('hearth-events',[]).filter(e=>e.id!==op.item.id);if(op.action!=='delete')events.push(op.item);localStorage.setItem('hearth-events',JSON.stringify(events));}else applyLocalEvent(op.item,op.action==='delete');}else{const next=applyChanges(read('hearth-home',{}),[{item:op.item,remove:op.action==='delete'}]);localStorage.setItem('hearth-home',JSON.stringify(next));if(!state.shared)state.home=next;}},()=>{render();renderHome();});
  if(!navigator.onLine||!state.connected)return;
  if(!outbox.forAccount(state.account).length)return;
  const identity=await api('/api/google/status');if(!identity.connected||identity.account&&identity.account!==state.account){state.lastError='Reconnect the account that owns these pending changes.';return;}state.verified=true;
  await outbox.flush(state.account,async op=>{
   if(op.type!=='event')throw Error('Legacy household edit retained. Export or resolve it before migrating this queue.');
   if(op.type==='batch')return post('/api/household/batch',{operationId:op.id,account:op.account,changes:op.changes,expected:op.expected});
   if(op.type==='event'){if(op.action==='delete')return post('/api/google/events/'+encodeURIComponent(op.item.googleEventId)+'?calendar='+encodeURIComponent(op.item.googleCalendarId),{etag:op.item.etag,account:op.account},'DELETE');return post('/api/google/events',{...op.item,account:op.account});}
   return post('/api/household',{...op.item,account:op.account},op.action==='delete'?'DELETE':'POST');
  },async(op,result)=>{
   if(state.account!==op.account)return;
   if(op.type==='event'){state.events=state.events.filter(e=>e.id!==op.item.id&&e.id!==op.before?.id);if(result?.event)state.events.push(normalizeEvent(result.event));}
   else if(op.type==='batch'){const actual=op.changes.map(c=>({...c,item:result?.items?.find(i=>i.id===c.item.id)||c.item}));state.home=applyChanges(state.home,actual);}else{state.home[op.item.kind]=(state.home[op.item.kind]||[]).filter(x=>x.id!==op.item.id);if(op.action!=='delete')state.home[op.item.kind].push(result?.items?.[0]||op.item);}
   rebasePending(result?.items||[]);cacheAccount();render();renderHome();
  });
 }catch(e){state.lastError=e.message;}finally{state.flushing=false;renderSyncDetails();}
}
let renderedSyncDetails='';
function settingsConflictValue(settings,key){
 const value=key.slice(1).split('/').reduce((record,segment)=>{
  const part=segment.replaceAll('~1','/').replaceAll('~0','~');
  return Array.isArray(record)?record.find(entry=>entry?.id===part):record?.[part];
 },settings);
 if(value==null)return 'Removed or unset';
 if(Array.isArray(value))return value.length?value.join(', '):'None';
 if(typeof value!=='object')return String(value);
 const macros=value.macros||value;
 if(['protein','carbs','fat'].every(name=>Number.isFinite(macros[name]))){
  const portion=value.name?[value.name,value.date,`${value.servings||1} serving(s)`].filter(Boolean):[];
  return [...portion,`${macros.protein} g protein`,`${macros.carbs} g carbs`,`${macros.fat} g fat`,
   ...(Number.isFinite(macros.calories)?[`${macros.calories} kcal`]:[])].join(' · ');
 }
 if(Array.isArray(value.entries)){
  const sets=value.entries.flatMap(entry=>entry.sets||[]);
  const format=set=>[`${set.reps}${set.unit==='seconds'?' sec':' reps'}`,set.load?`${set.load} lb`:'',set.effort?`effort ${set.effort}/10`:''].filter(Boolean).join(' ');
  return [value.name||value.date,sets.slice(0,5).map(format).join(', '),sets.length>5?`and ${sets.length-5} more sets`:''].filter(Boolean).join(' · ');
 }
 return Object.entries(value).map(([name,entry])=>`${name} ${Array.isArray(entry)?entry.length+' entries':typeof entry==='object'?'settings':entry}`).join(' · ');
}
function renderSyncDetails(){
 const relevant=outbox.rows.filter(o=>o.account==='device'||o.account===state.account),other=outbox.rows.length-relevant.length;
 const details=$('#syncDetails'),store=householdStore;
 if(!details)return;
 const queue=store?.data.queue||[],settingsPending=!!store?.data.pendingSettings;
 const pending=relevant.length+queue.length+Number(settingsPending);
 const focused=details.contains(document.activeElement)?document.activeElement:null;
 const when=time=>time?esc(new Date(time).toLocaleString()):'Not synced this visit';
 const calendarRows=relevant.map(op=>{
  const status=op.status==='sending'?'Sending':op.status==='failed'?'Needs review':'Waiting to sync';
  return `<div class="queue-row"><strong>${esc(op.item.title||op.item.name)}</strong><p>${status}</p>${op.error?'<p class="error">'+esc(op.error)+'</p>':''}${op.status!=='sending'?`<button class="button" data-discard="${esc(op.id)}">${op.action==='delete'?'Undo deletion':'Discard pending edit'}</button>`:''}</div>`;
 }).join('');
 const householdRows=queue.map((op,index)=>{
  const sending=store.sendingId===op.operationId;
  const status=sending?'Sending':op.status==='failed'?(op.conflict?'Conflict with another edit':'Needs review'):queue[0].status==='failed'?'Waiting for an earlier change':op.attempted?'Server response unconfirmed':'Saved on this device. Waiting to sync.';
  const dependents=store.dependents(op.operationId).length-1;
  const discardLabel=op.status==='failed'?'Discard failed change':'Undo pending change';
  const retry=!index&&op.status==='pending'&&op.attempted;
  return `<div class="queue-row">
   <strong>${esc(op.label)}</strong><p>${status}</p>
   ${op.error?'<p class="error">'+esc(op.error)+'</p>':''}
   ${op.status==='failed'?'<p>Discard the failed change to refresh and review it again.</p>':''}
   ${retry?`<button class="button" data-retry-operation="${esc(op.operationId)}" ${sending?'disabled':''}>Retry this change</button>`:''}
   ${store.canDiscard(op)?`<button class="button" data-discard="${esc(op.operationId)}">${discardLabel}${dependents?` and ${dependents} dependent ${dependents===1?'change':'changes'}`:''}</button>`:''}
  </div>`;
 }).join('');
 const conflicts=store?.data.settingsConflicts||[];
 const review=conflicts.length?`<p>These entries or settings changed on both devices. Choose which version to keep for the listed conflicts. Other changes are merged.</p>
  <ul class="settings-conflicts">${conflicts.map(({key,label})=>`<li><strong>${esc(label)}</strong><dl>
  <dt>This device</dt><dd>${esc(settingsConflictValue(store.data.pendingSettings,key))}</dd>
  <dt>Synced</dt><dd>${esc(settingsConflictValue(store.data.settings,key))}</dd></dl></li>`).join('')}</ul>
  <div class="settings-resolution"><button class="button" data-settings-resolution="local" ${store.savingSettings?'disabled':''}>Keep this device’s versions</button>
  <button class="button" data-settings-resolution="remote" ${store.savingSettings?'disabled':''}>Use synced versions</button></div>`:'';
 const settingsRow=settingsPending?`<div class="queue-row"><strong>Personal settings and logs</strong>${review||`<p>${store.savingSettings?'Sending':store.data.settingsError?'Saved on this device. Waiting to retry.':'Saved on this device. Waiting to sync.'}</p>${store.data.settingsError?'<p class="error">'+esc(store.data.settingsError)+'</p>':''}<button class="button" data-retry-settings="" ${store.savingSettings?'disabled':''}>Retry personal changes</button>`}</div>`:'';
 const html=`<p>Network ${navigator.onLine?'online':'offline'}</p><p>Calendar last synced · ${when(state.lastCalendarSync)}</p><p>Household last synced · ${state.shared?when(state.lastHomeSync):'Device only'}</p>
  ${state.lastError?'<p class="error">'+esc(state.lastError)+'</p>':''}
  ${store?.refreshError?'<p class="error">'+esc(store.refreshError)+'</p>':''}
  ${calendarRows?'<h3>Calendar and device changes</h3>'+calendarRows:''}
  ${householdRows||settingsRow?'<h3>Hearth account changes</h3>'+householdRows+settingsRow:''}
  ${pending?'':'<p>No pending changes.</p>'}
  ${other?'<p>Sign in to the account that owns other queued changes to manage them.</p>':''}`;
 if(renderedSyncDetails!==html){
  renderedSyncDetails=html;
  details.innerHTML=html;
  if(focused){
   const replacement=[...details.querySelectorAll('button:not(:disabled)')].find(button=>['discard','retryOperation','retrySettings','settingsResolution'].some(key=>key in focused.dataset&&focused.dataset[key]===button.dataset[key]));
   (replacement||$('#syncDialog [data-close]'))?.focus({preventScroll:true});
  }
 }
 const undoId=$('#undoDelete').dataset.id;
 const deviceUndo=relevant.find(op=>op.id===undoId&&op.status!=='sending');
 const householdUndo=queue.find(op=>op.operationId===undoId&&store.canDiscard(op));
 $('#undoBar').classList.toggle('hidden',!deviceUndo&&!householdUndo);
 $('#syncDetailsButton').textContent='Sync details'+(pending?' ('+pending+' pending)':'');
 $('#retryQueue').disabled=!relevant.length&&!settingsPending&&(!queue.length||queue[0].status==='failed');
}
function renderDashboard(){householdUI.dashboard();}
function renderMealWeek(){householdUI.renderWeek();}
function openRecipe(...args){householdUI.openRecipe(...args);}
async function completeItem(...args){return householdUI.complete(...args);}
function decorateTimedEvents(){for(const el of $$('.timed-event')){const event=displayEvents().find(e=>e.id===el.dataset.event);if(event&&!event.pending&&['owner','writer'].includes(calendarFor(event).accessRole)&&(!event.eventType||event.eventType==='default')){el.classList.add('draggable-event');el.insertAdjacentHTML('beforeend','<span class="resize-handle" title="Drag to change end time" aria-hidden="true"></span>');}}}

// Sync inspection and a ten-second undo window for deletion.
$('.sync-card').insertAdjacentHTML('beforeend','<button class="text-button" id="syncDetailsButton">Sync details</button>');
$('#settingsDialog').insertAdjacentHTML('beforeend','<label>Spouse Google email<input id="spouseSetting" type="email" placeholder="your-spouse@gmail.com"></label><p class="muted">Used by your calendar sharing switch. Household membership is verified by the server configuration.</p>');
$('#spouseSetting').value=settings.spouse||state.partner||'';
$('#spouseSetting').onchange=e=>{if(e.target.validity.valid){settings.spouse=e.target.value.trim().toLowerCase();write('hearth-settings',settings);syncSettingsToPocketBase({spouse:settings.spouse});}};
$('#syncDetailsButton').onclick=()=>{renderSyncDetails();$('#syncDialog').showModal();};
$('#retryQueue').onclick=async()=>{
 const button=$('#retryQueue');
 if(!outbox.running){
  for(const op of outbox.rows.filter(o=>[state.account,'device'].includes(o.account))){
   if(op.status==='failed'&&(op.type==='batch'||op.error?.includes('changed in Google')))continue;
   op.status='pending';
   op.error='';
  }
  outbox.persist();
 }
 button.disabled=true;
 try{await flushQueue();}catch(error){toast(error.message);}finally{renderSyncDetails();}
};
$('#refreshAll').onclick=async()=>{await sync();await loadHome();renderSyncDetails();};
$('#undoDelete').onclick=()=>undoOperation($('#undoDelete').dataset.id);
async function undoOperation(id){
 const store=householdStore,operation=store?.data.queue.find(op=>op.operationId===id);
 if(operation){
  try{
   const count=store.dependents(id).length;
   if(count>1&&!confirm(`Discard this change and ${count-1} dependent ${count===2?'change':'changes'}?`))return;
   store.discard(id);
   $('#undoBar').classList.add('hidden');
   toast(operation.status==='failed'?'Failed change discarded':'Pending change undone');
   if(operation.status==='failed')await loadPocketBaseData();
  }catch(error){toast(error.message);}
  return;
 }
 const op=outbox.rows.find(x=>x.id===id&&[state.account,'device'].includes(x.account));
 if(!op||op.status==='sending')return toast('This change is already being sent.');
 outbox.remove(id);
 render();
 renderHome();
 renderSyncDetails();
 toast(op.action==='delete'?'Deletion undone':'Pending change discarded');
}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.discard){undoOperation(b.dataset.discard);return;}
 if(b.dataset.settingsResolution){
  const store=householdStore;
  try{await store?.resolveSettings(b.dataset.settingsResolution);}
  catch(error){if(store===householdStore)toast(error.message);}
  return;
 }
 if(b.dataset.retryOperation||b.hasAttribute('data-retry-settings')){
  const store=householdStore;
  try{await store?.flush({operationId:b.dataset.retryOperation||null,settingsOnly:b.hasAttribute('data-retry-settings')});}
  catch(error){if(store===householdStore)toast(error.message);}
  return;
 }
 if(b.dataset.planDay){state.planDay=b.dataset.planDay;householdUI.openPicker(state.planDay);return;}
  if(b.dataset.plannedMeal){
   const meal=homeItems('meals').find(m=>m.id===b.dataset.plannedMeal);
   if(meal){
    householdUI.openMeal(meal);
   }
   return;
  }
  if(b.dataset.stock){householdUI.transfer([homeItems('groceries').find(g=>g.id===b.dataset.stock)]);return;}
  if(b.dataset.revoke){if(!confirm('Remove access for '+b.dataset.revoke+'?'))return;try{await post('/api/google/share',{calendar:shareCalendar.id,email:b.dataset.revoke,role:'none'});await loadSharing();}catch(error){$('#shareError').textContent=error.message;}}
 });
document.addEventListener('change',async e=>{const select=e.target.closest('[data-member-email]');if(!select)return;select.disabled=true;$('#shareError').textContent='';try{await post('/api/google/share',{calendar:shareCalendar.id,email:select.dataset.memberEmail,role:select.value});await loadSharing();}catch(error){$('#shareError').textContent=error.message;select.disabled=false;}});
$('#mealWeekPrev').onclick=()=>{state.mealWeek=addDays(state.mealWeek,-7);renderMealWeek();};$('#mealWeekNext').onclick=()=>{state.mealWeek=addDays(state.mealWeek,7);renderMealWeek();};

let editingCustomRecipeId=null,customRecipeSourceUrl='';
const ingredientUnitOptions=unit=>[...new Set([...ingredientUnits,unit])].map(value=>`<option value="${esc(value)}" ${value===unit?'selected':''}>${esc(value)}</option>`).join('');
function addIngredientRow(amount='',unit='each',name='',nutrition=null){
 const div=document.createElement('div');div.className='ingredient-row';
 div.innerHTML=`<input type="number" class="ing-amount" aria-label="Ingredient amount" min="0.01" max="10000" step="any" placeholder="Amt" value="${esc(String(amount))}" required>
  <select class="ing-unit" aria-label="Ingredient unit">${ingredientUnitOptions(unit)}</select>
  <input type="text" class="ing-name" aria-label="Ingredient name" placeholder="Ingredient (e.g. olive oil)" maxlength="100" value="${esc(name)}" required>
  <button type="button" class="icon remove-ing-btn" aria-label="Remove ingredient">×</button>
  <details class="ingredient-nutrition">
    <summary>${nutrition?'Ingredient nutrition entered':'Add ingredient nutrition'}</summary>
    <p class="muted">Enter the amount and unit shown on the label or reference. Use the same unit or compatible weight or volume units.</p>
    <div class="ingredient-nutrition-fields">
      <label>Based on amount<input data-ingredient-basis type="number" min="0.0001" max="100000" step="any" placeholder="e.g. 100" value="${esc(String(nutrition?.amount??''))}"></label>
      <label>Basis unit<select data-ingredient-unit>${ingredientUnitOptions(nutrition?.unit||'g')}</select></label>
      <label>Source<select data-ingredient-source><option value="label">Package label</option><option value="reference" ${nutrition?.source==='reference'?'selected':''}>Reference values</option></select></label>
      <label>Brand or reference (optional)<input data-ingredient-reference type="text" maxlength="120" value="${esc(nutrition?.reference||'')}"></label>
      ${[['protein','Protein (g)'],['carbs','Carbs (g)'],['fat','Fat (g)'],['calories','Calories (optional)']].map(([key,label])=>`<label>${label}<input data-ingredient-macro="${key}" type="number" min="0" max="${key==='calories'?9000:1000}" step="${key==='calories'?1:0.1}" value="${esc(String(nutrition?.macros?.[key]??''))}"></label>`).join('')}
    </div>
  </details>`;
 div.querySelector('.remove-ing-btn').onclick=()=>{
  if($('#customRecipeIngredientsList').children.length>1){div.remove();renderIngredientNutrition();}
  else toast('A recipe needs at least one ingredient.');
 };
 $('#customRecipeIngredientsList').appendChild(div);
}
$('#customRecipeProtein').closest('.form-grid').insertAdjacentHTML('afterbegin','<label>Calories per serving (optional)<input id="customRecipeCalories" type="number" min="0" max="9000" step="1" placeholder="Calculate from macros"></label>');
const recipeNutritionFields=$('#customRecipeProtein').closest('fieldset');
recipeNutritionFields.querySelector('legend').textContent='Nutrition per serving';
recipeNutritionFields.querySelector('p').innerHTML='Leave these totals blank to calculate from complete ingredient nutrition. For reference values, see <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">USDA FoodData Central</a>.';
recipeNutritionFields.querySelector('.form-grid').insertAdjacentHTML('afterend','<label>Source of entered totals<select id="customRecipeMacroSource"><option value="entered">Entered values</option><option value="label">Package label</option><option value="reference">Reference values</option><option value="estimate">Estimate</option></select></label><p class="muted" id="ingredientNutritionPreview" aria-live="polite"></p>');
const recipePictures=installRecipeImages();

const readRecipeMacros=()=>Object.fromEntries([...macroNames,'calories'].map(key=>[key,$('#customRecipe'+key[0].toUpperCase()+key.slice(1)).value]));
function readRecipeIngredients({revealInvalid=false}={}){
 return $$('#customRecipeIngredientsList .ingredient-row').map(row=>{
  const get=selector=>row.querySelector(selector).value;
  const name=get('.ing-name').trim(),amount=quantity(get('.ing-amount')),unit=get('.ing-unit');
  const fields=row.querySelector('.ingredient-nutrition');
  const macros=Object.fromEntries([...fields.querySelectorAll('[data-ingredient-macro]')].map(input=>[input.dataset.ingredientMacro,input.value]));
  try{
   const nutrition=normalizeIngredientNutrition({amount:get('[data-ingredient-basis]'),unit:get('[data-ingredient-unit]'),source:get('[data-ingredient-source]'),reference:get('[data-ingredient-reference]'),macros});
   fields.querySelector('summary').textContent=nutrition?'Ingredient nutrition entered':'Add ingredient nutrition';
   return {name,amount,unit,...(nutrition?{nutrition}:{})};
  }catch(error){
   fields.querySelector('summary').textContent='Review ingredient nutrition';
   if(revealInvalid){fields.open=true;fields.querySelector('[data-ingredient-basis]').focus();}
   throw new Error(`${name||'Ingredient'}: ${error.message}`);
  }
 });
}
function renderIngredientNutrition(){
 const output=$('#ingredientNutritionPreview');
 let message='';
 try{
  const portions=readRecipeIngredients(),entered=normalizeMacros(readRecipeMacros(),{optional:true});
  if(entered){
   message='The entered totals will be used. Review them after changing ingredients or servings.';
  }else if(portions.some(portion=>portion.nutrition)){
   const calculated=recipeIngredientNutrition(portions.map(portion=>({...portion,name:portion.name||'Unnamed ingredient'})),$('#customRecipeServings').value);
   if(calculated.macros){
    const {protein,carbs,fat,calories}=calculated.macros;
    message=`Per serving: ${calories} kcal · ${protein} g protein · ${carbs} g carbs · ${fat} g fat. ${nutritionDescription({...calculated,macroSource:'ingredients'})}.`;
   }else if(calculated.issues.length){
    message='Nutrition needs review. '+calculated.issues.join(' ');
   }
  }
 }catch(error){message=error.message;}
 if(output.textContent!==message)output.textContent=message;
}
$('#customRecipeForm').addEventListener('input',event=>{
 if(event.target.closest('.ingredient-row,.recipe-macros-form')||event.target.id==='customRecipeServings')renderIngredientNutrition();
});
function openCustomRecipeModal(recipe=null,imported=null){
 editingCustomRecipeId=recipe?.id||null;
 customRecipeSourceUrl=imported?.sourceUrl||recipe?.sourceUrl||'';
 $('#customRecipeHeading').textContent=imported?'Review imported recipe':recipe?'Edit recipe':'Add your own recipe';
 const review=$('#customRecipeImportReview');
 review.classList.toggle('hidden',!imported);
 review.textContent=imported?['Check the ingredients and directions before saving.',...imported.warnings].join(' '):'';
 const entered=recipe?.macroSource==='ingredients'?null:recipe?.macros;
 $('#customRecipeName').value=recipe?.name||'';recipePictures.reset(recipe);$('#customRecipeCalories').value=entered?.calories??'';
 $('#customRecipeMinutes').value=recipe?.minutes??30;
 $('#customRecipeServings').value=recipe?.servings??2;
 for(const name of ['Protein','Carbs','Fat'])$('#customRecipe'+name).value=entered?.[name.toLowerCase()]??'';
 $('#customRecipeMacroSource').value=['label','reference','estimate'].includes(recipe?.macroSource)?recipe.macroSource:'entered';
 $('#customRecipeSteps').value=recipe?.steps?recipe.steps.join('\n'):'';
 $('#customRecipeError').textContent='';
 $('#customRecipeIngredientsList').innerHTML='';
 if(recipe?.portions?.length){
  for(const p of recipe.portions)addIngredientRow(p.amount,p.unit,p.name,p.nutrition);
 } else {
  addIngredientRow(1,'each','');
  addIngredientRow(1,'cup','');
 }
 renderIngredientNutrition();
 $('#customRecipeDialog').showModal();
}
$('#addRecipeBtn').onclick=()=>openCustomRecipeModal();
const recipeImportDialog=$('#recipeImportDialog'),recipeImportForm=$('#recipeImportForm'),recipeImportButton=$('#importRecipeBtn');
let recipeImportRequest=null;
recipeImportButton.onclick=()=>{
 recipeImportRequest?.abort();
 recipeImportRequest=null;
 $('#previewRecipeImport').disabled=false;
 recipeImportForm.reset();
 $('#recipeImportError').textContent='';
 recipeImportDialog.showModal();
 $('#recipeImportUrl').focus();
};
recipeImportDialog.addEventListener('close',()=>{
 if(recipeImportDialog.open)return;
 recipeImportRequest?.abort();
 recipeImportRequest=null;
 $('#previewRecipeImport').disabled=false;
});
recipeImportForm.onsubmit=async event=>{
 event.preventDefault();
 if(recipeImportRequest)return;
 const account=state.homeAccount,request=new AbortController(),button=$('#previewRecipeImport'),error=$('#recipeImportError');
 recipeImportRequest=request;
 button.disabled=true;
 error.textContent='';
 const current=()=>recipeImportRequest===request&&recipeImportDialog.open&&account===state.homeAccount;
 try{
  const result=await api('/api/recipe-import',{method:'POST',body:JSON.stringify({url:$('#recipeImportUrl').value.trim()}),signal:request.signal});
  if(!current())return;
  recipeImportDialog.close();
  recipeImportButton.focus();
  openCustomRecipeModal(result.recipe,{sourceUrl:result.sourceUrl,warnings:result.warnings||[]});
 }catch(caught){
  if(current())error.textContent=caught instanceof TypeError?'Could not reach Hearth. Check your connection and try again.':caught.message;
 }finally{if(recipeImportRequest===request){recipeImportRequest=null;button.disabled=false;}}
};
$('#addIngredientRowBtn').onclick=()=>{addIngredientRow(1,'each','');renderIngredientNutrition();};
$('#customRecipeForm').onsubmit=async e=>{
 e.preventDefault();$('#customRecipeError').textContent='';
 try{
  const recipeData={...recipePictures.value(),
   id:editingCustomRecipeId||crypto.randomUUID(),
   name:$('#customRecipeName').value.trim(),
   minutes:$('#customRecipeMinutes').value,
   servings:$('#customRecipeServings').value,
   portions:readRecipeIngredients({revealInvalid:true}),
   steps:$('#customRecipeSteps').value,
   macros:readRecipeMacros(),
   macroSource:$('#customRecipeMacroSource').value,
   sourceUrl:customRecipeSourceUrl
  };
  const normalized=normalizeCustomRecipe(recipeData);$('#saveCustomRecipeBtn').disabled=true;
  await homeChange('recipes',normalized);
  $('#customRecipeDialog').close();
  renderHome();
  toast(editingCustomRecipeId?'Recipe updated':'Recipe added');
 }catch(err){
  $('#customRecipeError').textContent=err.message;
 }finally{$('#saveCustomRecipeBtn').disabled=false;}
};
// Drag uses the same minute/pixel coordinates as the grid, snapped to 15 minutes.
document.addEventListener('pointerdown',e=>{
 const block=e.target.closest('.draggable-event');if(!block||e.button!==0)return;
 const event=displayEvents().find(item=>item.id===block.dataset.event);if(!event)return;
 const startX=e.clientX,startY=e.clientY,resize=e.target.classList.contains('resize-handle');let moved=false;
 const move=ev=>{if(Math.abs(ev.clientY-startY)+Math.abs(ev.clientX-startX)<6&&!moved)return;moved=true;block.style.opacity='.6';block.style.pointerEvents='none';if(!resize)block.style.transform='translate('+ (ev.clientX-startX)+'px,'+(ev.clientY-startY)+'px)';else block.style.height=Math.max(15,Number.parseFloat(block.style.height)+ev.clientY-(block._lastY??startY))+'px';block._lastY=ev.clientY;};
 const up=async ev=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',cancel);if(!moved)return;
  state.suppressClick=true;setTimeout(()=>state.suppressClick=false,150);
  const column=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.time-day');if(!column){render();return;}
  const y=ev.clientY-column.getBoundingClientRect().top;
  const minutes=resize?Math.round(y/15)*15:Math.round((Number(event.time.slice(0,2))*60+Number(event.time.slice(3,5))+ev.clientY-startY)/15)*15;
  const data=shiftedEvent(event,column.dataset.timeDay,Math.max(0,Math.min(resize?1440:1425,minutes)),resize);
  render();if(!data)return toast('End must be after start.');
  const conflict=displayEvents().some(other=>other.id!==event.id&&overlaps(other,data));if(conflict&&!confirm('This overlaps another event. Save the new time?'))return;
  state.mutating=true;try{await persistEvent(data,event);render();renderDashboard();}catch(error){toast(error.message);}finally{state.mutating=false;}
 };
 const cancel=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',cancel);render();};
 document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',cancel);
});
window.addEventListener('online',async()=>{if(state.app==='media')media.load();await initConnection();await flushQueue();});
if(provider==='supabase')window.addEventListener('storage',event=>{
 if((event.key===pb.storageKey||event.key===null)&&pb.isAuthenticated()&&!calendarCacheKey()){
  media.clear();resetCalendar();$('#shareDialog').close();$('#eventDialog').close();updateCalendarActions();render();renderDashboard();
 }
});
window.addEventListener('offline',()=>{state.verified=false;renderSyncDetails();toast('Offline · your changes will wait to sync');});
setInterval(()=>{if(!state.loading&&!state.mutating)flushQueue();},15000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
async function loadSharing(){
 const houseList=$('#householdShareList'),otherList=$('#sharingRules'),otherSection=$('#otherShareSection');
 houseList.innerHTML='<p class="muted">Loading sharing status…</p>';otherList.innerHTML='';otherSection.classList.add('hidden');
 try{
  const result=await api('/api/google/share?calendar='+encodeURIComponent(shareCalendar.id)),rules=result.rules||[];state.sharingRules=rules;
  const members=[...new Set([...(householdStore?.data.members||[]).map(m=>m.email),...(state.members||[]),state.partner||settings.spouse].map(v=>String(v||'').trim().toLowerCase()).filter(v=>v&&v!==String(state.account||'').toLowerCase()))];
  houseList.innerHTML=members.length?members.map(email=>{const role=rules.find(r=>r.email?.toLowerCase()===email)?.role||'none';return `<div class="household-share-row"><span>${esc(person(email))}<small class="muted">${esc(email)}</small></span><select class="share-role-select" data-member-email="${esc(email)}" aria-label="Access for ${esc(email)}"><option value="none" ${role==='none'?'selected':''}>Private</option><option value="reader" ${role==='reader'?'selected':''}>Can view</option><option value="writer" ${role==='writer'?'selected':''}>Can view & edit</option></select></div>`;}).join(''):'<p class="muted">No other household members are connected.</p>';
  const others=rules.filter(r=>!members.includes(String(r.email||'').toLowerCase()));otherSection.classList.toggle('hidden',!others.length);
  otherList.innerHTML=others.map(r=>`<div class="other-share-row"><span><strong>${esc(r.email)}</strong> · ${esc(r.role==='writer'?'Can view & edit':'Can view')}</span><button type="button" class="text-button" data-revoke="${esc(r.email)}">Revoke</button></div>`).join('');
 }catch(error){$('#shareError').textContent=error.message;houseList.innerHTML='<p class="error">Could not load sharing status.</p>';}
}

async function finishHearthSignIn(){
 localStorage.removeItem('hearth-guest');sessionStorage.removeItem('hearth-guest');
 if(state.app==='media')media.load();
 hideAuthOverlay();updatePocketBaseUI();setupPocketBaseSubscriptions();await loadPocketBaseData();
 if(hostedCalendar)await initConnection();
}
function loginError(error){
 const message=error?.message||'';
 if(!/Failed to fetch|NetworkError/.test(message))return message||'Authentication failed. Try again.';
 return hosted?'Could not reach hosted Hearth. Check your connection and try again.':'Could not reach server. Verify your PocketBase URL (e.g. https://ebook.krugcloud.com).';
}

$('#pbSignInBtn').onclick=async()=>{
 const url=$('#pbUrlInput').value.trim();
 const email=$('#pbEmailInput').value.trim();
 const password=$('#pbPasswordInput').value;
 $('#pbError').textContent='';
 if(!hosted&&!url)return $('#pbError').textContent='Please enter your PocketBase server URL.';
 if(!email||!password)return $('#pbError').textContent='Please enter your email and password.';
 $('#pbSignInBtn').disabled=true;
 try{
  if(!hosted)pb.setUrl(url);
  await pb.login(email,password);
  $('#pbPasswordInput').value='';
  await finishHearthSignIn();
  toast('Signed in to Hearth');
 }catch(err){
  $('#pbError').textContent=loginError(err);
 }finally{$('#pbSignInBtn').disabled=false;}
};

$('#pbSignUpBtn').onclick=async()=>{
 const url=$('#pbUrlInput').value.trim();
 const email=$('#pbEmailInput').value.trim();
 const password=$('#pbPasswordInput').value;
 $('#pbError').textContent='';
 if(!hosted&&!url)return $('#pbError').textContent='Please enter your PocketBase server URL.';
 if(!email||!password)return $('#pbError').textContent='Please enter an email and password to create an account.';
 if(password.length<8)return $('#pbError').textContent='Password must be at least 8 characters.';
 $('#pbSignUpBtn').disabled=true;
 try{
  if(!hosted)pb.setUrl(url);
  const result=await pb.register(email,password);
  $('#pbPasswordInput').value='';
  if(result?.confirmationRequired){$('#pbError').textContent='Check your email and open the confirmation link in this browser.';return;}
  await finishHearthSignIn();
  toast('Hearth account created');
 }catch(err){
  $('#pbError').textContent=loginError(err);
 }finally{$('#pbSignUpBtn').disabled=false;}
};

$('#pbDisconnectBtn').onclick=()=>{
 if(hosted){
  const key=calendarCacheKey();
  if(key)localStorage.removeItem(key);
  resetCalendar();
  $('#syncStatus').textContent='Sign in to see your calendars';
 }
 pb.logout();leaveHousehold();$('#settingsDialog').close();$('#accountDialog').close();
 media.clear();
 if(hosted)updateCalendarActions();
 if(hostedCalendar)post('/api/google/status',{},'DELETE').catch(()=>{});
 localStorage.removeItem('hearth-guest');
 sessionStorage.removeItem('hearth-guest');
 updatePocketBaseUI();
 toast('Signed out of Hearth');
 showAuthOverlay();
};

$('#pbUploadDataBtn').onclick=async()=>{
 $('#pbUploadDataBtn').disabled=true;
 try{
  toast('Importing device lists…');
  await uploadDeviceDataToPocketBase();
  toast('Device lists imported or queued for sync');
 }catch(err){
  toast('Failed to upload data: '+err.message);
 }finally{$('#pbUploadDataBtn').disabled=false;}
};

let authMode='signin';

function showAuthOverlay(){
 const overlay=$('#authOverlay');
 if(!overlay)return;
 overlay.classList.remove('hidden');
 const emailInput=$('#authEmail'),passInput=$('#authPassword'),errorText=$('#authError'),urlInput=$('#authServerUrl');
 if(emailInput)emailInput.value=pb.user()?.email||'';
 if(passInput)passInput.value='';
 if(errorText)errorText.textContent='';
 if(urlInput)urlInput.value=pb.getUrl();
 setAuthMode('signin');
 requestAnimationFrame(()=>{
  const input=hosted&&!emailAuth?$('#authGoogleBtn:not(.hidden)')||$('#authGuestBtn'):emailInput;
  input?.focus();
 });
}

function hideAuthOverlay(){
 const overlay=$('#authOverlay');
 if(overlay)overlay.classList.add('hidden');
}

function setAuthMode(mode){
 authMode=mode;
 const title=$('#authTitle'),sub=$('#authSubtitle'),submit=$('#authSubmitBtn'),toggle=$('#authToggleBtn');
 if(authMode==='signup'){
  if(title)title.textContent='Create your account';
  if(sub)sub.textContent='Create an account to automatically sync your Hearth data across all your devices.';
  if(submit)submit.textContent='Create Account';
  if(toggle)toggle.textContent='Already have an account? Sign in';
 }else{
  if(title)title.textContent='Sign in to continue';
  if(sub)sub.textContent=hostedCalendar?'Sign in with Google to sync Hearth and load your calendars.':hosted?'Sign in to sync your Hearth data across devices.':'Use your account to sync your calendar, meals, recipes, and lists across all your devices.';
  if(submit)submit.textContent='Sign In';
  if(toggle)toggle.textContent='Need an account? Create one';
 }
}

const authToggleBtn=$('#authToggleBtn');
if(authToggleBtn)authToggleBtn.onclick=()=>{
 setAuthMode(authMode==='signin'?'signup':'signin');
 const err=$('#authError');if(err)err.textContent='';
};

const authGuestBtn=$('#authGuestBtn');
if(authGuestBtn)authGuestBtn.onclick=()=>{
 localStorage.setItem('hearth-guest','1');
 sessionStorage.setItem('hearth-guest','1');
 hideAuthOverlay();
 toast('Using Hearth locally on this device');
};

const authGoogleBtn=$('#authGoogleBtn');
async function signInWithHostedGoogle(button,errorField){
 button.disabled=true;errorField.textContent='';
 try{await pb.startGoogle();}catch(error){errorField.textContent=loginError(error);button.disabled=false;}
}
if(authGoogleBtn)authGoogleBtn.onclick=()=>{
 if(hosted)return signInWithHostedGoogle(authGoogleBtn,$('#authError'));
 location.assign('/auth/google');
};
if(hosted){
 $('.auth-advanced').classList.add('hidden');$('#pbDisconnectedState details').classList.add('hidden');
 $('#pbDisconnectedState > p.muted').textContent=hostedCalendar?'Sign in with Google to sync your household and Calendar.':'Sign in to sync with your household.';
 updateCalendarActions();
 if(provider==='supabase'){
  $('#pbDisconnectedState').insertAdjacentHTML('afterbegin','<button type="button" class="button" id="hostedGoogleBtn">Sign in to Hearth with Google</button>');
  $('#hostedGoogleBtn').onclick=()=>signInWithHostedGoogle($('#hostedGoogleBtn'),$('#pbError'));
 }else{
  authGoogleBtn.classList.add('hidden');
  $('#pbDisconnectedState > p.muted').textContent='Hosted sign-in is unavailable. Device lists are still accessible.';
 }
 if(!emailAuth){
  $$('.auth-divider,.auth-fields,#authSubmitBtn,#authToggleBtn,#resetPassword,#pbDisconnectedState .form-grid,#pbDisconnectedState .dialog-actions').forEach(element=>element.classList.add('hidden'));
  for(const id of ['authEmail','authPassword'])$('#'+id).disabled=true;
 }
}

const authCard=$('#authCard');
if(authCard)authCard.onsubmit=async(e)=>{
 e.preventDefault();
 const email=$('#authEmail').value.trim();
 const password=$('#authPassword').value;
 const serverUrl=($('#authServerUrl')?.value.trim())||'https://ebook.krugcloud.com';
 const errEl=$('#authError');
 if(errEl)errEl.textContent='';
 if(!email||!password){
  if(errEl)errEl.textContent='Please enter both email and password.';
  return;
 }
 if(authMode==='signup'&&password.length<8){
  if(errEl)errEl.textContent='Password must be at least 8 characters.';
  return;
 }
 const submitBtn=$('#authSubmitBtn');
 if(submitBtn){
  submitBtn.disabled=true;
  submitBtn.textContent=authMode==='signup'?'Creating account…':'Signing in…';
 }
 try{
  if(!hosted)pb.setUrl(serverUrl);
  if(authMode==='signup'){
   const result=await pb.register(email,password);
   if(result?.confirmationRequired){$('#authPassword').value='';errEl.textContent='Check your email and open the confirmation link in this browser.';return;}
   toast('Account created & connected!');
  }else{
   await pb.login(email,password);
   toast('Signed in to Hearth');
  }
  await finishHearthSignIn();
 }catch(err){
  if(errEl)errEl.textContent=loginError(err);
 }finally{
  if(submitBtn){
   submitBtn.disabled=false;
   submitBtn.textContent=authMode==='signup'?'Create Account':'Sign In';
  }
 }
};

const pbAccountBtn=$('#pbAccountBtn');
if(pbAccountBtn)pbAccountBtn.onclick=openAccount;

$('#pbConnectedState').insertAdjacentHTML('beforeend','<h3>Your household</h3><p id="householdName"></p><ul id="householdMembers" class="household-members"></ul><button id="createInvite" class="button">Create invitation code</button><div id="inviteCodePanel" class="hidden"><label for="inviteCode">Your invitation code</label><div class="invitation-copy"><input id="inviteCode" class="household-code" readonly spellcheck="false" autocomplete="off"><button type="button" class="primary" id="copyInviteCode">Copy code</button></div><p class="muted">Share privately. This code expires in 24 hours.</p><p id="inviteCopyStatus" role="status" aria-live="polite"></p></div><details><summary>Join another household</summary><p>Your current lists will move with you. Sync pending edits before joining.</p><label>Invitation code<input id="joinCode" autocomplete="off" maxlength="32"></label><button id="joinHousehold" class="button">Join and bring my lists</button></details><p id="householdError" class="error" role="alert"></p>');
function resetInvitation(){$('#inviteCodePanel').classList.add('hidden');$('#inviteCode').value='';$('#inviteCopyStatus').textContent='';}
$('#createInvite').onclick=async()=>{
 const account=pb.user()?.id,home=householdStore?.data.household?.id;$('#createInvite').disabled=true;$('#householdError').textContent='';
 try{const result=await pb.invite();if(account!==pb.user()?.id||home!==householdStore?.data.household?.id)return;$('#inviteCode').value=result.code;$('#inviteCodePanel').classList.remove('hidden');$('#inviteCopyStatus').textContent='';$('#copyInviteCode').focus();}
 catch(e){$('#householdError').textContent=e.message;}finally{$('#createInvite').disabled=false;}
};
$('#inviteCode').onfocus=()=>$('#inviteCode').select();
$('#copyInviteCode').onclick=async()=>{
 const input=$('#inviteCode'),code=input.value,button=$('#copyInviteCode');if(!code)return;button.disabled=true;
 try{await navigator.clipboard.writeText(code);if(input.value===code)$('#inviteCopyStatus').textContent='Invitation code copied.';}
 catch{if(input.value===code){input.focus();input.select();$('#inviteCopyStatus').textContent='Code selected. Use your device’s Copy command to copy it.';}}
 finally{button.disabled=false;}
};
$('#joinHousehold').onclick=async()=>{const b=$('#joinHousehold');b.disabled=true;try{if(householdStore?.data.queue.length)throw Error('Sync or resolve pending edits before joining.');await pb.join($('#joinCode').value.trim());await loadPocketBaseData();$('#joinCode').value='';toast('Joined your household');}catch(e){$('#householdError').textContent=e.message;}finally{b.disabled=false;}};
$('#resetPassword').onclick=async()=>{const email=$('#authEmail').value.trim();if(!email||!$('#authEmail').validity.valid){$('#authError').textContent='Enter your account email first.';return;}$('#resetPassword').disabled=true;try{if(!hosted)pb.setUrl($('#authServerUrl').value);await pb.resetPassword(email);$('#authError').textContent='If this address has an account, password reset instructions will arrive by email.';}catch(e){$('#authError').textContent=e.message;}finally{$('#resetPassword').disabled=false;}};

function finishHostedPasswordRecovery(){
 hideAuthOverlay();
 document.body.insertAdjacentHTML('beforeend',`<dialog id="hostedRecoveryDialog" aria-labelledby="hostedRecoveryTitle">
  <form><h2 id="hostedRecoveryTitle">Choose a new Hearth password</h2>
  <label>New password<input type="password" autocomplete="new-password" minlength="8" required autofocus></label>
  <p class="error" role="alert"></p><div class="dialog-actions"><button class="button" type="button">Cancel</button>
  <button class="primary" type="submit">Save password</button></div></form></dialog>`);
 const dialog=$('#hostedRecoveryDialog'),form=dialog.querySelector('form'),password=form.querySelector('input'),errorField=form.querySelector('[role=alert]');
 const cancel=()=>{pb.logout();hostedRecovery=false;dialog.close();dialog.remove();showAuthOverlay();};
 dialog.addEventListener('cancel',event=>{event.preventDefault();cancel();});
 form.querySelector('[type=button]').onclick=cancel;
 form.onsubmit=async event=>{
  event.preventDefault();const submit=event.submitter;submit.disabled=true;errorField.textContent='';
  try{
   await pb.updatePassword(password.value);
   hostedRecovery=false;dialog.close();dialog.remove();await finishHearthSignIn();toast('Hearth password updated');
  }catch(error){errorField.textContent=loginError(error);}
  finally{submit.disabled=false;}
 };
 dialog.showModal();
}
let householdUI=installHousehold({
 state,settings,read,write,homeItems,homeChange,allRecipes,outbox,post,enqueue,flushQueue,cacheAccount,loadHome,toast,person,chip,displayEvents,openCustomRecipeModal,openEvent,sync,renderCalendar:render,syncSettingsToPocketBase,householdBatch,
 loadMedia:media.load,
 householdScope:()=>householdStore?.data.household?.id,
 householdOperationPending:id=>householdStore?.data.queue.some(op=>op.operationId===id),
 householdOperationResult:id=>householdStore?.acknowledged.get(id),
 currentMember:()=>state.shared?pb.user()?.email:'device'
});
await householdUI.migrateLocal();
installQuickAdd({homeChange,homeItems,openEvent,toast,getActions:householdUI.quickAddActions,getScope:()=>state.homeAccount});
householdUI.navigate(state.app,false);theme();render();renderHome();
let callbackError='';
if(provider==='supabase'){
 try{
  const callback=await pb.completeAuthCallback();
  hostedRecovery=callback?.recovery===true;
  if(callback&&!hostedRecovery){localStorage.removeItem('hearth-guest');sessionStorage.removeItem('hearth-guest');}
 }catch(error){callbackError=loginError(error);}
}
const isGoogleAuthed=!hosted&&(localStorage.getItem('hearth-google-authed')==='1'||new URLSearchParams(location.search).get('sync')==='connected');
if(hostedRecovery){
 finishHostedPasswordRecovery();
}else if(pb.isAuthenticated()){
 hideAuthOverlay();
 setupPocketBaseSubscriptions();
 loadPocketBaseData();
}else if(!guestMode()&&!isGoogleAuthed||callbackError){
 showAuthOverlay();
 if(callbackError||provider==='unavailable')$('#authError').textContent=callbackError||'Hosted sign-in is unavailable. You can keep using Hearth on this device.';
}
updatePocketBaseUI();initConnection();if(state.app==='media')media.load();
