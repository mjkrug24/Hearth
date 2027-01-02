import {cleanPeople} from './task-people.js';
import {productsFromHash} from './walmart-cart.js';
import {installRecipeEditor} from './recipe-editor.js';
import {installQuickAdd} from './quick-add.js';
import {HouseholdStore} from './household-store.js';
import {installHousehold} from './household-ui.js';
import {shortcutLinks} from './shortcuts.js';
import {kinds,applyChanges,foodKey} from './household-model.js';
import {buildBackup,backupFileName,downloadJSON,readBackup,restorePlan,restoreSummary} from './backup.js';
import {createMonthView} from './calendar-month.js';
import {dateKey,parseDay,addDays,clock,pad,escapeHTML as esc,safeColor,normalizeEvent,occursOn,eventsByDay,layoutEvents,isDateKey,shiftEnd,dateRange} from './calendar-model.js';
import {recipes,withNutrition} from './recipes.js';
import {Outbox,unreachable} from './offline.js';
import {overlaps,shiftedEvent,expandLocal,mergePending} from './planning.js';
import {pb as pocketbase} from './pocketbase.js';
import {loadAccountBackend} from './account-backend.js';
import {installMedia} from './media-ui.js';
import {installSecurity} from './security-ui.js';
import {installAlarmVoice} from './alarm-voice.js';
import {installNotifications} from './notifications-ui.js';
import {installIdleScreen} from './idle-screen.js';
import {installPersonPage} from './person-page.js';
import {syncDetailsMarkup} from './sync-details.js';
const {provider,client:pb,emailAuth=false}=await loadAccountBackend(pocketbase);
const hosted=provider!=='pocketbase';
const hostedCalendar=provider==='supabase'&&pb.googleCalendar;
const guestMode=()=>!!(localStorage.getItem('hearth-guest')||sessionStorage.getItem('hearth-guest'));
let hostedRecovery=false;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{toast('Device storage is full or unavailable.');return false;}};
const localCalendar={id:'local',name:'On this device',backgroundColor:'#6b7340',foregroundColor:'#ffffff',accessRole:'owner'};
// Curated calendar palette: warm and distinct. Events show a tint of the colour with it at full strength on the edge.
// Choices are saved by position, so add new colours at the end.
const calendarPalette=[
 {name:'Olive',bg:'#6b7340',fg:'#ffffff'}, // olive (local / primary)
 {name:'Warm red',bg:'#c44536',fg:'#ffffff'}, // warm red
 {name:'Soft purple',bg:'#7b68a5',fg:'#ffffff'}, // soft purple
 {name:'Forest green',bg:'#3a7d44',fg:'#ffffff'}, // forest green
 {name:'Amber',bg:'#d4853a',fg:'#ffffff'}, // amber / burnt orange
 {name:'Ocean blue',bg:'#3872a8',fg:'#ffffff'}, // ocean blue
 {name:'Rose',bg:'#b5566e',fg:'#ffffff'}, // rose
 {name:'Sage',bg:'#5a8a6f',fg:'#ffffff'}, // sage
 {name:'Warm brown',bg:'#8c6e3f',fg:'#ffffff'}, // warm brown
 {name:'Steel teal',bg:'#4a7c91',fg:'#ffffff'}, // steel teal
];
const calColorKey='hearth-calendar-colors';
function colorizeCalendars(calendars){const saved=read(calColorKey,{});return calendars.map((c,i)=>{const pi=saved[c.id]??((i+1)%calendarPalette.length);const color=calendarPalette[pi]||calendarPalette[0];return {...c,backgroundColor:color.bg,foregroundColor:color.fg};});}
function applyLocalColor(){const saved=read(calColorKey,{});const pi=saved['local'];if(pi!=null&&calendarPalette[pi]){localCalendar.backgroundColor=calendarPalette[pi].bg;localCalendar.foregroundColor=calendarPalette[pi].fg;}}
applyLocalColor();
const settings=read('hearth-settings',{theme:read('hearth-dark-mode',false)?'dark':'system',view:'month'});
const state={date:new Date(),mini:new Date(new Date().getFullYear(),new Date().getMonth(),1),view:settings.view||'month',app:settings.destination||'home',connected:false,configured:false,loading:false,mutating:false,events:[],calendars:[localCalendar],hidden:read('hearth-hidden-calendars',[]),editing:null,home:read('hearth-home',{tasks:[],groceries:[],pantry:[],meals:[]}),shared:false,homeReady:false,homeAccount:'device',account:'device',members:[],partner:null,verified:false,lastCalendarSync:null,lastHomeSync:null,lastError:'',mealWeek:addDays(new Date(),-((new Date().getDay()+6)%7))};
const allRecipes=()=>[...recipes,...homeItems('recipes').map(withNutrition)];
const outbox=new Outbox();
// Old synced data is never reused across Google accounts or uploaded on connection.
state.localEvents=read('hearth-events',[]).filter(e=>!e.googleEventId).map(e=>normalizeEvent({...e,calendar:'local',googleCalendarId:null}));
state.events=[...state.localEvents];
for(const kind of kinds) state.home[kind]=(state.home[kind]||[]).map(item=>({...item,id:item.id||crypto.randomUUID(),kind}));
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const monthTitle=d=>d.toLocaleDateString(undefined,{month:'long',year:'numeric'});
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
function availableFocus(reference,root=document){
 if(!reference)return null;
 const element=root.contains(reference.element)?reference.element:reference.selector?[...root.querySelectorAll(reference.selector)].find(element=>element.checkVisibility()):null;
 return element&&!element.matches(':disabled')&&element.checkVisibility()?element:availableFocus(reference.summary,root);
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
// A toast can carry one action, such as Undo; it then stays up a little longer.
function toast(message,{action,actionLabel='Undo'}={}){
 const box=$('#toast');box.textContent=message;
 if(action){const button=document.createElement('button');button.type='button';button.className='toast-action';button.textContent=actionLabel;button.onclick=()=>{box.classList.add('hidden');clearTimeout(toastTimer);action();};box.append(' ',button);}
 box.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.classList.add('hidden'),action?10000:6000);
}
async function api(url,options={}){
 const request={cache:'no-store',credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...options.headers}};
 const requiresAccount=url==='/api/media'||url==='/api/recipe-import'||hostedCalendar&&url.startsWith('/api/google/');
 const response=await (requiresAccount&&hostedAccountId()?pb.hearthRequest(url,request):fetch(url,request));
 const data=response.status===204?null:await response.json().catch(()=>({error:'The service returned an unexpected response.'}));
 if(!response.ok){const error=new Error(data?.error||'Request failed');error.status=response.status;throw error;}
 return data;
}
const post=(url,body,method='POST')=>api(url,{method,body:JSON.stringify(body)});
const media=installMedia({account:hostedAccountId,request:signal=>api('/api/media',{signal})});
// Security answers with pictures as well as JSON, so it takes the response itself.
const securityRequest=async(url,options)=>{
 const response=await pb.hearthRequest(url,{cache:'no-store',credentials:'same-origin',...options});
 if(response.ok)return response;
 throw Object.assign(new Error((await response.json().catch(()=>null))?.error||'Hearth can’t reach the alarm. Use the UniFi Protect app.'),{status:response.status});
};
const security=installSecurity({account:hostedAccountId,visible:()=>state.app==='security',toast,request:securityRequest,onAlarms:alarms=>alarmVoice.hear(alarms)});
const alarmVoice=installAlarmVoice({account:hostedAccountId,request:securityRequest,read,write,toast,onUrgent(){urgentAt=Date.now();idleScreen.hide();personPage.hide();}});
let urgentAt=0;
const notifications=installNotifications({account:hostedAccountId,rpc:pb.pushDevice?request=>pb.pushDevice(request):null,read,write,toast});
const idleScreen=installIdleScreen({read,write,paint,
 events:()=>displayEvents().filter(event=>!state.hidden.includes(event.googleCalendarId||'local')),
 // The calendar may have been left on another month, whose events are the only ones loaded.
 onShow(){if(state.date.getMonth()!==new Date().getMonth()||state.date.getFullYear()!==new Date().getFullYear())$('#todayBtn').click();}});
// The household's own code comes up later, so these ask for it when they are used.
const personPage=installPersonPage({read,write,account:hostedAccountId,listen:pb.listenForFaces?onNames=>pb.listenForFaces(onNames):null,link:()=>pb.faceLink(),
 people:()=>householdUI.peopleNames(),person:name=>householdUI.personToday(name),complete:id=>householdUI.completeTask(id),
 blocked:()=>state.app==='security'||Date.now()-urgentAt<5*60e3,onUse:()=>idleScreen.hide()});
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
 if(removed('people'))data={...data,people:[]};
 if(removed('calendarColors'))data={...data,calendarColors:{}};
 if(removed('hiddenCalendars'))data={...data,hiddenCalendars:[]};
 if(['light','dark','system'].includes(data.theme)){settings.theme=data.theme;theme();}
 if(['month','week','day','schedule'].includes(data.view)){settings.view=data.view;$('#defaultView').value=data.view;}
 if(data.spouse!==undefined){settings.spouse=data.spouse;$('#spouseSetting').value=data.spouse||'';}
 if(data.people!==undefined)settings.people=cleanPeople(data.people);
 if(data.calendarColors&&typeof data.calendarColors==='object'){
  write(calColorKey,data.calendarColors);applyLocalColor();state.calendars=colorizeCalendars(state.calendars);renderCalendars();
 }
 if(Array.isArray(data.hiddenCalendars)){state.hidden=data.hiddenCalendars;write('hearth-hidden-calendars',state.hidden);}
 for(const [name,key] of [['favorites','favorites'],['hiddenRecipes','hidden-recipes'],['macroLogs','macro-logs'],['rememberedProducts','remembered-products'],['stapleRules','staple-rules'],['bodyWeights','body-weights'],['peopleWeights','people-weights'],['walmartProducts','walmart-products']]){
  if(Array.isArray(data[name]))write('hearth-'+key+'-'+state.homeAccount,data[name]);
  else if(authoritative||removed(name))write('hearth-'+key+'-'+state.homeAccount,[]);
 }
 if(data.macroTargets===null||data.macroTargets&&typeof data.macroTargets==='object'){
  write('hearth-macro-targets-'+state.homeAccount,data.macroTargets);
 }else if(authoritative||removed('macroTargets'))write('hearth-macro-targets-'+state.homeAccount,null);
 if(data.peopleTargets&&typeof data.peopleTargets==='object')write('hearth-people-targets-'+state.homeAccount,data.peopleTargets);
 else if(authoritative||removed('peopleTargets'))write('hearth-people-targets-'+state.homeAccount,{});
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
 renderHome();render();renderSyncDetails();updatePocketBaseUI();
}
function closeAccountEditors(){
 dialogFocusEpoch++;
 lastOutsideFocus=null;
 for(const id of ['recipeDialog','cookingDialog','customRecipeDialog','recipeImportDialog','macroEntryDialog','itemDialog','previewDialog','pickerDialog','postponeDialog','eventDialog','quickDialog','walmartDialog','syncDialog','mealDraftDialog','leftoversDialog','pantryLogDialog'])$('#'+id)?.close();
 $('#undoDelete').removeAttribute('data-id');
 $('#undoBar').classList.add('hidden');
}
function activateHousehold(){const key=pb.getUrl()+':'+pb.user()?.id;if(householdStore?.identity===key)return;closeAccountEditors();householdStore?.close();state.lastHomeSync=null;householdStore=new HouseholdStore(pb,localStorage,renderHouseholdStore);householdStore.identity=key;renderHouseholdStore();}
function leaveHousehold(){closeAccountEditors();householdStore?.close();householdStore=null;lastSettingsStore=null;lastSettingsView=null;unsubscribeHousehold?.();unsubscribeHousehold=null;state.shared=false;state.homeAccount='device';state.members=[];state.homePending=0;state.homeSyncError='';state.householdSyncBlocked=false;state.lastHomeSync=null;restoreDeviceHome();state.localEvents=read('hearth-events',[]).map(normalizeEvent);state.events=[...state.events.filter(e=>e.googleCalendarId),...state.localEvents];renderHome();render();renderSyncDetails();}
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

function updatePocketBaseUI(){alarmVoice.sync();notifications.sync();personPage.sync();
 const isAuth=pb.isAuthenticated()&&!hostedRecovery;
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
  // The spoken name starts with the visible text, so voice control users can say what they see.
  accountBtn?.setAttribute('aria-label',accountText.textContent==='Sign In'?'Sign In to Hearth':accountText.textContent+', Hearth account');
 }
 if(accountBtn){
  const hasAccount=isAuth||!!(state.connected&&state.account&&state.account!=='device');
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
function paint(e){const c=calendarFor(e);return `--event:${safeColor(c.backgroundColor)}`;}
let listCache={source:null,key:'',value:null};
function displayEvents(){let from=dateKey(addDays(new Date(state.date.getFullYear(),state.date.getMonth(),1),-7)),to=dateKey(addDays(new Date(state.date.getFullYear(),state.date.getMonth()+1,1),190));const range=month.range();if(range){if(range.from<from)from=range.from;if(range.to>to)to=range.to;}const key=from+'|'+to+'|'+state.account+'|'+outbox.revision;if(listCache.source===state.events&&listCache.key===key)return listCache.value;const value=mergePending(expandLocal(state.events,from,to),outbox.forAccount(state.account));listCache={source:state.events,key,value};return value;}
function events(){const q=$('#searchInput').value.trim().toLowerCase();return displayEvents().filter(e=>!state.hidden.includes(e.googleCalendarId||'local')&&(!q||[e.title,e.notes,e.location].some(s=>(s||'').toLowerCase().includes(q))));}
$('#downloadBackup').onclick=()=>{
 const personal=(key,fallback)=>read('hearth-'+key+'-'+state.homeAccount,fallback);
 downloadJSON(backupFileName(),buildBackup({
  household:Object.fromEntries(kinds.map(kind=>[kind,homeItems(kind)])),
  personal:{favorites:personal('favorites',[]),hiddenRecipes:personal('hidden-recipes',[]),macroTargets:personal('macro-targets',null),macroLogs:personal('macro-logs',[]),
   workouts:personal('workouts',{}),rememberedProducts:personal('remembered-products',[]),stapleRules:personal('staple-rules',[]),bodyWeights:personal('body-weights',[]),peopleTargets:personal('people-targets',{}),peopleWeights:personal('people-weights',[]),walmartProducts:personal('walmart-products',[])},
  calendar:{localEvents:read('hearth-events',[]).filter(event=>!event.googleEventId),hiddenCalendars:state.hidden||[],calendarColors:read(calColorKey,{})}
 }));
 toast('Backup downloaded.');
};
const personalKeys={favorites:'favorites',hiddenRecipes:'hidden-recipes',macroTargets:'macro-targets',macroLogs:'macro-logs',workouts:'workouts',rememberedProducts:'remembered-products',bodyWeights:'body-weights',peopleTargets:'people-targets',peopleWeights:'people-weights',walmartProducts:'walmart-products',stapleRules:'staple-rules'};
$('#restoreBackup').onclick=()=>$('#restoreBackupFile').click();
$('#restoreBackupFile').onchange=async event=>{
 const file=event.target.files?.[0];event.target.value='';if(!file)return;
 const button=$('#restoreBackup');button.disabled=true;
 try{
  if(file.size>25e6)throw Error('This backup file is too large.');
  const backup=readBackup(await file.text());
  const current={household:Object.fromEntries(kinds.map(kind=>[kind,homeItems(kind)])),calendar:{localEvents:state.localEvents},
   personal:Object.fromEntries(Object.entries(personalKeys).map(([name,key])=>[name,read('hearth-'+key+'-'+state.homeAccount,name==='macroTargets'?null:['workouts','peopleTargets'].includes(name)?{}:[])]))};
  const plan=restorePlan(backup,current,kinds,{sharedIds:state.shared});
  if(plan.empty){toast('Everything in this backup is already in Hearth.');return;}
  const saved=new Date(backup.exportedAt),from=Number.isFinite(+saved)?' from '+saved.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';
  const skipped=plan.skipped?` ${plan.skipped} older item${plan.skipped===1?'':'s'} can't be added to a shared household and will be skipped.`:'';
  if(!confirm(`Restore ${restoreSummary(plan)} from this backup${from}? Nothing you have now is changed or removed.${skipped}`))return;
  for(const [name,value] of Object.entries(plan.personal))if(write('hearth-'+personalKeys[name]+'-'+state.homeAccount,value)===false)throw Error('Could not restore the backup. Device storage is full or unavailable.');
  if(Object.keys(plan.personal).length)syncSettingsToPocketBase(plan.personal);
  for(let index=0;index<plan.household.length;index+=200)await householdUI.restoreItems(plan.household.slice(index,index+200));
  const events=plan.events.map(item=>normalizeEvent({...item,calendar:'local',googleCalendarId:null}));
  if(householdStore)for(let index=0;index<events.length;index+=200)await saveHouseholdChange('events','Restore events from backup',events.slice(index,index+200).map(item=>({item})));
  else if(events.length){state.events.push(...events);saveLocal();}
  renderHome();render();
  toast('Backup restored.');
 }catch(error){toast(error.message||'Could not restore the backup.');}
 finally{button.disabled=false;}
};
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
 $('.sync-card').classList.toggle('connected',state.connected);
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
function syncRange(){let start=new Date(state.date.getFullYear(),state.date.getMonth(),1),end=new Date(state.date.getFullYear(),state.date.getMonth()+1,1);if(state.app==='home'||state.view==='schedule'){start=parseDay(dateKey(new Date()));end=addDays(start,state.app==='home'?14:180);}else{start=addDays(start,-7);end=addDays(end,7);const range=month.range();if(range&&state.view==='month'){start=parseDay(range.from);end=addDays(parseDay(range.to),1);}}return {from:start.toISOString(),to:end.toISOString()};}
async function sync(){
  if(!state.connected||state.mutating)return;
  const sequence=++syncSequence;state.loading=true;$('#connectBtn').disabled=true;$('#syncStatus').textContent='Syncing…';notice();
  try{const remote=await api('/api/google/events?'+new URLSearchParams(syncRange()));if(sequence!==syncSequence)return;
    state.calendars=colorizeCalendars(remote.calendars);state.events=[...remote.events.map(normalizeEvent),...state.localEvents];if(state.account==='device')state.account=remote.calendars.find(c=>c.primary)?.id||'device';state.lastCalendarSync=Date.now();state.lastError='';cacheAccount();
    $('#syncStatus').textContent='Synced at '+new Date().toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    if(remote.warnings?.length){notice(remote.warnings.join(' '));state.lastError=remote.warnings.join(' ');}render();renderDashboard();
  }catch(error){
   if(sequence!==syncSequence)return;
   $('#syncStatus').textContent='Sync failed — retry';notice(unreachable(error.message)?'Can’t reach Hearth online. Check this device’s internet. Showing saved events; some may be missing.':error.message);
   if(error.status===401){
    if(hosted){
     const key=calendarCacheKey();if(key)localStorage.removeItem(key);
     resetCalendar();updateCalendarActions();render();renderDashboard();
    }else{state.connected=false;$('.sync-card').classList.remove('connected');$('#connectBtn').textContent='Reconnect';}
   }
  }
  finally{if(sequence===syncSequence){state.loading=false;$('#connectBtn').disabled=false;}}
}
async function initConnection(){
  const key=calendarCacheKey();
  try{
   const s=await api('/api/google/status');
   if(key!==calendarCacheKey())return;
   if(state.account!==(s.account||'device'))$$('dialog[open]:not(#hostedRecoveryDialog,#walmartOrderDialog)').forEach(dialog=>dialog.close());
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
const calendarMarkup=new WeakMap();
function updateCalendarRegion(region,markup,{fallback,afterReplace}={}){
 const scope=JSON.stringify([state.account,state.homeAccount,state.connected]),previous=calendarMarkup.get(region);
 const sameAccount=previous?.scope===scope;
 if(sameAccount&&previous.markup===markup)return;
 const active=document.activeElement;
 const focus=sameAccount&&region.contains(active)?focusReference(active):null;
 const {scrollLeft,scrollTop}=region;
 region.innerHTML=markup;
 calendarMarkup.set(region,{scope,markup});
 afterReplace?.(sameAccount);
 if(focus){
  const event=active.dataset.event;
  const sameEvent=event&&region.querySelector(`button[data-event="${CSS.escape(event)}"]`);
  const target=availableFocus(focus,region)||[sameEvent,fallback].find(el=>el&&el.checkVisibility()&&!el.matches(':disabled'));
  target?.focus({preventScroll:true});
 }
 region.scrollLeft=scrollLeft;region.scrollTop=scrollTop;
}

function renderCalendars(){
  const groups=state.connected?[['My calendars',state.calendars.filter(c=>c.accessRole==='owner')],['Other calendars',state.calendars.filter(c=>c.accessRole!=='owner')]]:[['Local calendar',[localCalendar]]];
  const list=$('#calendarLists'),palette=list.querySelector('.color-palette-popover');
  const markup=groups.map(([name,rows])=>`<section class="calendar-group"><h3>${name}</h3>${rows.map(c=>`<div class="calendar-row"><button type="button" class="color-swatch" data-color-for="${esc(c.id)}" style="background:${safeColor(c.backgroundColor)}" aria-label="Change color for ${esc(c.name)}" title="Change color"></button><label title="${esc(c.name)}"><input type="checkbox" data-calendar="${esc(c.id)}" style="accent-color:${safeColor(c.backgroundColor)}" ${state.hidden.includes(c.id)?'':'checked'}><span>${esc(c.name)}</span></label>${state.connected&&c.accessRole==='owner'?`<button class="icon" data-share="${esc(c.id)}" aria-label="Share ${esc(c.name)}">↗</button>`:''}</div>`).join('')||'<p class="muted">No calendars in this group.</p>'}</section>`).join('');
  updateCalendarRegion(list,markup,{fallback:$('#connectBtn'),afterReplace(sameAccount){
   if(!sameAccount||!palette)return;
   const swatch=list.querySelector(`[data-color-for="${CSS.escape(palette.dataset.calId)}"]`);
   if(!swatch)return;
   const calendar=state.calendars.find(item=>item.id===palette.dataset.calId)||localCalendar;
   for(const dot of palette.querySelectorAll('[data-pick-color]'))dot.classList.toggle('selected',calendarPalette[Number(dot.dataset.pickColor)].bg===safeColor(calendar.backgroundColor));
   swatch.closest('.calendar-row').append(palette);
  }});
}
function renderMini(){const first=state.mini,start=addDays(first,-first.getDay());$('#miniTitle').textContent=monthTitle(first);updateCalendarRegion($('#miniGrid'),['S','M','T','W','T','F','S'].map(x=>`<span>${x}</span>`).join('')+Array.from({length:42},(_,i)=>{const d=addDays(start,i);return `<button data-day="${dateKey(d)}" class="${d.getMonth()!==first.getMonth()?'dim ':''}${dateKey(d)===dateKey(state.date)?'selected':''}" aria-label="${esc(d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'}))}">${d.getDate()}</button>`;}).join(''),{fallback:$('#todayBtn')});}
const eventAttributes=(event,date)=>`data-event="${esc(event.id)}" data-event-day="${esc(date)}"`;
function chip(e,date=e.date){return `<button class="event-chip" ${eventAttributes(e,date)} style="${paint(e)}" title="${esc(e.title)}">${e.pending?'◷ ':''}${e.allDay?'':'<span class="chip-time">'+esc(timeLabel(e.time))+' </span>'}${esc(e.title)}${e.localParentId?' ↻':''}</button>`;}
// Tasks due on a day show as small checkable items on the calendar.
// Pass list to reuse one tasks lookup across many days.
const taskChip=t=>`<label class="cal-task ${t.done?'done':''}" title="${esc(t.name)}"><input type="checkbox" data-check="${esc(t.id)}" data-kind="tasks" aria-label="Complete ${esc(t.name)} (calendar)" ${t.done?'checked':''}><span>${esc(t.name)}</span></label>`;
// Searching the calendar narrows its tasks as well as its events.
function calendarTasks(){const q=$('#searchInput').value.trim().toLowerCase();return homeItems('tasks').filter(t=>!q||String(t.name||'').toLowerCase().includes(q));}
function taskChips(key,list=calendarTasks()){return list.filter(t=>t.due===key).map(taskChip).join('');}
const month=createMonthView({state,$,events,chip,taskChips,tasks:calendarTasks,esc,renderMini,monthTitle,updateCalendarRegion,decorateTimedEvents,sync});
// The all-day row holds three lines before the hours lose too much room. A busier day shows two and "+N more",
// which opens the row for every day on screen; moving to another week or day closes it again.
const allDayLines=3;let allDayOpen='';
function renderTimeline(){
 const start=state.view==='day'?state.date:addDays(state.date,-state.date.getDay());
 const days=Array.from({length:state.view==='day'?1:7},(_,i)=>addDays(start,i)),columns=`var(--time-gutter,60px) repeat(${days.length},minmax(0,1fr))`;
 const current=dateKey(new Date()),visible=events(),tasks=calendarTasks(),period=state.view+dateKey(start),open=allDayOpen===period;
 const headers=days.map(day=>{
  const key=dateKey(day),due=tasks.filter(task=>task.due===key).sort((a,b)=>Number(!!a.done)-Number(!!b.done));
  const rows=[...visible.filter(event=>event.allDay&&occursOn(event,key)).map(event=>chip(event,key)),...due.map(taskChip)],over=rows.length>allDayLines,hidden=over&&!open?rows.length-allDayLines+1:0;
  const date=day.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  const allDay=rows.slice(0,rows.length-hidden).join(''),toggle=over?`<button type="button" class="more-events" data-all-day="${key}" data-period="${period}" aria-expanded="${open}" aria-label="${open?'Show fewer all-day items':`Show all ${rows.length} all-day items on ${esc(date)}`}">${open?'Show less':`+${hidden} more`}</button>`:'';
  return `<div class="timeline-day-head ${key===current?'today':''}"><div class="weekday">${day.toLocaleDateString(undefined,{weekday:'short'})}</div><div class="date-circle">${day.getDate()}</div><div class="all-day"><div class="all-day-items">${allDay}</div>${toggle}</div></div>`;
 }).join('');
 const hours=Array.from({length:24},(_,hour)=>`<span class="hour-label" data-hour="${hour}" style="top:${hour*60}px">${timeLabel(`${pad(hour)}:00`)}</span>`).join('');
 const body=days.map(day=>{
  const key=dateKey(day);
  const blocks=layoutEvents(visible,key).map(({event,start,end,lane,lanes})=>{
   const time=esc(timeLabel(event.time)+' – '+timeLabel(event.end));
   return `<button class="timed-event${end-start<45?' compact':''}" ${eventAttributes(event,key)} style="top:${start}px;height:${end-start}px;left:calc(${lane/lanes*100}% + 2px);width:calc(${100/lanes}% - 4px);${paint(event)}" title="${esc(event.title)} · ${time}"><b>${esc(event.title)}</b><small>${time}</small></button>`;
  }).join('');
  return `<div class="time-day" data-time-day="${key}">${blocks}${key===current?'<div class="now-line"></div>':''}</div>`;
 }).join('');
 return `<div class="timeline" style="grid-template-columns:${columns};${days.length===1?'min-width:0':''}"><div class="timeline-header" style="grid-template-columns:${columns}"><div class="timeline-zone">All day</div>${headers}</div><div class="time-gutter">${hours}</div>${body}</div>`;
}
// Schedule: the next 180 days of events, with open tasks on their due day.
// Open overdue tasks join today so nothing slips out of view; finished ones stay crossed off.
function renderAgenda(){
 const today=dateKey(new Date()),end=addDays(parseDay(today),180),last=dateKey(addDays(end,-1)),days=[],byDay=eventsByDay(events(),today,last);
 const tasks=new Map();
 for(const t of calendarTasks())if(t.due&&t.due<=last&&(t.done?t.due>=today:true)){const key=t.due<today?today:t.due;(tasks.get(key)||tasks.set(key,[]).get(key)).push(t);}
 for(let d=parseDay(today);d<end;d=addDays(d,1)){
  const key=dateKey(d),list=(byDay.get(key)||[]).slice().sort((a,b)=>Number(b.allDay)-Number(a.allDay)||(a.time||'').localeCompare(b.time||'')),due=tasks.get(key)||[];
  if(list.length||due.length)days.push(`<section class="agenda-day"><div class="agenda-date">${esc(d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))}</div><div>${due.length?`<div class="agenda-tasks">${due.map(taskChip).join('')}</div>`:''}${list.map(e=>`<button class="agenda-event" ${eventAttributes(e,key)} style="border-color:${safeColor(calendarFor(e).backgroundColor)}"><time>${e.allDay?'All day':'<span>'+esc(timeLabel(e.time))+' –</span> <span>'+esc(timeLabel(e.end))+'</span>'}</time><span>${esc(e.title)}${state.calendars.length>1?`<small class="muted"> · ${esc(calendarFor(e).name)}</small>`:''}</span></button>`).join('')}</div></section>`);
 }
 return '<div class="agenda">'+(days.join('')||'<p class="empty">No upcoming events or tasks match your selected calendars and search.</p>')+'</div>';
}
function render(){
  renderMini();renderCalendars();$('#viewSelect').value=state.view;
  const title=state.view==='schedule'?'Next 6 months':state.view==='day'?state.date.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric',year:'numeric'}):state.view==='week'?dateRange(addDays(state.date,-state.date.getDay()),addDays(state.date,6-state.date.getDay())):monthTitle(state.date);
  $('#periodTitle').textContent=title;$('#prevBtn').disabled=$('#nextBtn').disabled=state.view==='schedule';
  const content=$('#calendarContent'),markup=state.view==='month'?month.render():state.view==='schedule'?renderAgenda():renderTimeline();
  const anchor=state.view==='month'&&!month.pending&&content.querySelector('.month-grid')?month.anchor():null;
  updateCalendarRegion(content,markup,{fallback:$('#viewSelect')});
  if(state.view==='month')month.layout(anchor);else month.reset();
  const nowLine=content.querySelector('.now-line');
  if(nowLine){const now=new Date();nowLine.style.top=(now.getHours()*60+now.getMinutes())+'px';}
  $('#calendarFooter').textContent=zone+' · '+(state.connected?'Google events · refreshes every minute while open':'Local events stay on this device');
  $('#createBtn').disabled=state.connected&&!state.calendars.some(c=>['owner','writer'].includes(c.accessRole));decorateTimedEvents();renderSyncDetails();
}
function navigate(delta){if(state.view==='month'){state.date=new Date(state.date.getFullYear(),state.date.getMonth()+delta,1);}else state.date=addDays(state.date,delta*(state.view==='week'?7:1));state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);render();sync();}
// A new event explains all-day end dates only once All day is on.
const allDayNote='All-day end dates include the selected last day.';
function toggleAllDay(){for(const el of $$('.time-field'))el.classList.toggle('hidden',$('#allDay').checked);if(!state.editing)$('#eventInfo').textContent=$('#allDay').checked?allDayNote:'';$('#eventTime').required=$('#eventEnd').required=!$('#allDay').checked;}
function openEvent(e=null,day=dateKey(state.date),time='10:00',preset={}){
 const writable=state.calendars.filter(c=>(!state.connected||c.id!=='local')&&['owner','writer'].includes(c.accessRole));
 if(state.mutating||state.loading&&(!preset.end||!writable.length))return toast('Wait for the current calendar operation to finish.');
 state.editing=e;$('#eventForm').reset();$('#eventMore').open=!!e;$('#eventError').textContent='';
 const c=e?calendarFor(e):writable.find(x=>x.primary)||writable[0];
 if(!c)return toast('No writable calendar is available.');
 // A boolean: classList.toggle(name, undefined) flips the class instead of removing it.
 const readOnly=!!e&&(!['owner','writer'].includes(c.accessRole)||!!e.eventType&&e.eventType!=='default');
 const end=new Date(day+'T'+time);end.setHours(end.getHours()+1);
 $('#eventHeading').textContent=readOnly?'Event details':e?'Edit event':'New event';$('#eventTitle').value=e?.title||preset.title||'';$('#eventDate').value=e?.date||day;$('#eventTime').value=e?.time||time;$('#eventEnd').value=e?.end||preset.end||clock(end);$('#allDay').checked=e?.allDay||false;
 $('#eventEndDate').value=e?(e.allDay?dateKey(addDays(parseDay(e.endDate),-1)):e.endDate):preset.endDate||dateKey(end);
 $('#eventCalendar').innerHTML=(e?[c]:writable).map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');$('#eventCalendar').value=c.id;
 // With one calendar to choose from, a new event has nothing to pick; an edit still shows its calendar.
 $('#eventCalendar').closest('label').classList.toggle('hidden',!e&&writable.length<2);
 $('#eventLocation').value=e?.location||'';$('#eventNotes').value=e?.notes||'';$('#eventReminder').value=e?.reminder||'default';$('#eventTimezone').textContent='Times shown in '+zone;
 $('#eventRepeat').value=e?.repeat||'none';$('#eventRepeatCount').value=e?.repeatCount||12;$('#eventConflicts').classList.add('hidden');
 $('#eventInfo').textContent=readOnly?'This event is read-only here. Open it in Google for more options.':e?.recurringEventId||e?.localParentId?'Changes apply to this occurrence only. Create a new series to use a different repeat pattern.':e?'The event stays on its original calendar.':$('#allDay').checked?allDayNote:'';
 for(const input of $$('#eventForm input, #eventForm textarea, #eventForm select'))input.disabled=readOnly;
 $('#eventCalendar').disabled=!!e||readOnly;$('#eventRepeat').disabled=$('#eventRepeatCount').disabled=!!e||readOnly;$('#deleteBtn').classList.toggle('hidden',!e||readOnly);$('#eventAsTask').classList.toggle('hidden',!!e);$('#duplicateEvent').classList.toggle('hidden',!e||!writable.length);$('#saveEventBtn').classList.toggle('hidden',readOnly);
 $('#googleEventLink').classList.toggle('hidden',!e?.htmlLink);$('#googleEventLink').href=e?.htmlLink?.startsWith('https://')?e.htmlLink:'#';
 toggleAllDay();$('#eventDialog').showModal();$('#eventTitle').focus();
 return true;
}

// Duplicate: reopen the dialog as a new event with this one's details (as shown, so edits carry
// over), on the same calendar when it can be written to. It doesn't repeat; pick a new date and save.
function duplicateEvent(){
 const source=state.editing;if(!source)return;
 const field=id=>$('#'+id).value,allDay=$('#allDay').checked,calendar=source.googleCalendarId||'local';
 const copy={title:field('eventTitle'),date:field('eventDate'),endDate:field('eventEndDate'),time:field('eventTime'),end:field('eventEnd'),location:field('eventLocation'),notes:field('eventNotes'),reminder:field('eventReminder')};
 $('#eventDialog').close();
 if(!openEvent(null,copy.date,copy.time||'10:00',{title:copy.title,end:copy.end,endDate:copy.endDate}))return;
 $('#allDay').checked=allDay;toggleAllDay();$('#eventEndDate').value=copy.endDate;
 $('#eventLocation').value=copy.location;$('#eventNotes').value=copy.notes;$('#eventReminder').value=copy.reminder;$('#eventMore').open=!!(copy.location||copy.notes);
 if([...$('#eventCalendar').options].some(option=>option.value===calendar))$('#eventCalendar').value=calendar;
 $('#eventHeading').textContent='Duplicate event';$('#eventDate').focus();
}

async function planningEvents(start,end){
 if(!isDateKey(start)||!isDateKey(end)||end<=start)throw Error('Choose a valid planning date.');
 const account=state.account,household=state.homeAccount,connected=state.connected;
 const remote=connected?await api('/api/google/events?'+new URLSearchParams({from:parseDay(start).toISOString(),to:parseDay(end).toISOString()})):null;
 if(account!==state.account||household!==state.homeAccount||connected!==state.connected)throw Error('Your calendar connection changed. Refresh the suggestions.');
 if(remote&&(remote.warnings?.length||!Array.isArray(remote.events)))throw Error('Calendar availability is incomplete. Try again.');
 const events=mergePending([...(remote?.events||[]).map(normalizeEvent),...expandLocal(state.localEvents,start,end)],outbox.forAccount(account));
 return events.filter(event=>!state.hidden.includes(event.googleCalendarId||'local')&&event.date<end&&event.endDate>=start);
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
 $('#timezoneLabel').textContent=zone;notifications.draw();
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
function renderHome(){householdUI.render();personPage.refresh();}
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
// Clear checked/completed: shown only when something is ticked (household-ui render; it keeps its space so
// ticking the first item doesn't move the list). Groceries say they skip
// the pantry, since Put away purchased items is the other way to finish a shop.
for(const [button,kind] of [['#clearTasks','tasks'],['#clearGroceries','groceries']])$(button).onclick=async()=>{
 const completed=homeItems(kind).filter(x=>x.done),count=completed.length;if(!count)return toast('No completed items to clear.');
 const question=kind==='groceries'?`Remove ${count} checked ${count===1?'item':'items'} from the list without adding ${count===1?'it':'them'} to the pantry?`:`Remove ${count} completed ${count===1?'task':'tasks'}?`;
 if(!confirm(question))return;
 const heading=$(button).closest('.card').querySelector('h2'),hadFocus=document.activeElement===$(button);
 $(button).disabled=true;try{for(const item of completed)await homeChange(kind,item,true);}catch{}finally{$(button).disabled=false;}
 if(hadFocus&&$(button).style.visibility==='hidden'){heading.tabIndex=-1;heading.focus({preventScroll:true});}
};

$('#shareForm').onsubmit=async e=>{e.preventDefault();const button=$('#shareAddBtn'),email=$('#shareEmail').value.trim();if(!email)return;button.disabled=true;$('#shareError').textContent='';try{await post('/api/google/share',{calendar:shareCalendar.id,email,role:$('#shareRole').value});$('#shareEmail').value='';toast('Shared with '+email);await loadSharing();}catch(error){$('#shareError').textContent=error.message;}finally{button.disabled=false;}};
document.addEventListener('click',async e=>{
 const popover=$('.color-palette-popover');
 if(popover&&!e.target.closest('.color-palette-popover')&&!e.target.closest('[data-color-for]'))popover.remove();
 const b=e.target.closest('button,a');if(b?.hasAttribute('data-close')){b.closest('dialog').close();return;}
 if(b?.dataset.event){if(state.suppressClick){state.suppressClick=false;return;}openEvent(displayEvents().find(x=>x.id===b.dataset.event));return;}
 if(b?.dataset.day){state.date=parseDay(b.dataset.day);state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);render();sync();return;}
 if(b?.dataset.share){shareCalendar=state.calendars.find(c=>c.id===b.dataset.share);$('#shareName').textContent=shareCalendar.name;$('#shareEmail').value=state.partner||settings.spouse||'';$('#shareRole').value='reader';$('#shareError').textContent='';$('#shareDialog').showModal();loadSharing();return;}
 if(b?.dataset.colorFor){const calId=b.dataset.colorFor;const existing=$('.color-palette-popover');const wasSame=existing&&existing.dataset.calId===calId;existing?.remove();if(wasSame)return;const pop=document.createElement('div');pop.className='color-palette-popover';pop.dataset.calId=calId;pop.innerHTML=calendarPalette.map((p,i)=>`<button type="button" class="palette-dot${safeColor((state.calendars.find(c=>c.id===calId)||localCalendar).backgroundColor)===p.bg?' selected':''}" data-pick-color="${i}" data-pick-cal="${esc(calId)}" style="background:${p.bg};color:${p.fg}" aria-label="${p.name}" title="${p.name}"></button>`).join('');pop.setAttribute('role','group');pop.setAttribute('aria-label','Calendar color');b.closest('.calendar-row').appendChild(pop);pop.scrollIntoView({block:'nearest'});return;}
 if(b?.dataset.pickColor!=null){const calId=b.dataset.pickCal,pi=Number(b.dataset.pickColor);const saved=read(calColorKey,{});saved[calId]=pi;write(calColorKey,saved);syncSettingsToPocketBase({calendarColors:saved});$('.color-palette-popover')?.remove();if(calId==='local'){applyLocalColor();const localInState=state.calendars.find(c=>c.id==='local');if(localInState){localInState.backgroundColor=localCalendar.backgroundColor;localInState.foregroundColor=localCalendar.foregroundColor;}}else{state.calendars=colorizeCalendars(state.calendars.map(c=>({...c})));}renderCalendars();render();renderDashboard();return;}
 if(b?.dataset.recipe){openRecipe(b.dataset.recipe);return;}
 if(b?.dataset.deleteItem||b?.dataset.editItem){const kind=b.dataset.kind,item=homeItems(kind).find(x=>x.id===(b.dataset.deleteItem||b.dataset.editItem));if(!item)return;if(b.dataset.deleteItem){try{await homeChange(kind,item,true);}catch{}}else{editingItem={...item,kind};$('#itemName').value=item.name;$('#itemDue').value=item.due||'';$('#itemQuantity').value=item.quantity||'';$('#taskFields').classList.toggle('hidden',kind!=='tasks');$('#inventoryFields').classList.toggle('hidden',!['pantry','groceries'].includes(kind));$('#itemPriority').value=item.priority||'normal';$('#itemRepeat').value=item.repeat||'none';$('#itemAmount').value=item.amount||'';$('#itemUnit').value=item.unit||'each';householdUI.prepareItem(item);$('#itemError').textContent='';$('#itemDialog').showModal();}return;}
 const allDay=e.target.closest('[data-all-day]');if(allDay){allDayOpen=allDay.getAttribute('aria-expanded')==='true'?'':allDay.dataset.period;render();return;}
 const more=e.target.closest('[data-day-view]');if(more){state.date=parseDay(more.dataset.dayView);state.view='day';month.reset();render();$('#calendarContent').scrollTop=7*60-12;sync();return;}
 if(e.target.closest('.cal-task'))return;
 const day=e.target.closest('[data-new-day]');if(day){openEvent(null,day.dataset.newDay);return;}
 const timeline=e.target.closest('[data-time-day]');if(timeline){const min=Math.max(0,Math.min(1425,Math.floor((e.clientY-timeline.getBoundingClientRect().top)/15)*15));openEvent(null,timeline.dataset.timeDay,String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0'));}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('.color-palette-popover')?.remove();});
document.addEventListener('change',async e=>{if(e.target.dataset.calendar){const id=e.target.dataset.calendar;state.hidden=state.hidden.filter(x=>x!==id);if(!e.target.checked)state.hidden.push(id);write('hearth-hidden-calendars',state.hidden);syncSettingsToPocketBase({hiddenCalendars:state.hidden});render();renderDashboard();}if(e.target.dataset.check){const kind=e.target.dataset.kind,item=homeItems(kind).find(x=>x.id===e.target.dataset.check);try{await completeItem(kind,item,e.target.checked);}catch(error){toast(error.message);}}});
$('#todayBtn').onclick=()=>{state.date=new Date();state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);render();sync();};
$('#prevBtn').onclick=()=>navigate(-1);$('#nextBtn').onclick=()=>navigate(1);
$('#miniPrev').onclick=()=>{state.mini=new Date(state.mini.getFullYear(),state.mini.getMonth()-1,1);renderMini();};$('#miniNext').onclick=()=>{state.mini=new Date(state.mini.getFullYear(),state.mini.getMonth()+1,1);renderMini();};
$('#viewSelect').onchange=e=>{state.view=e.target.value;month.reset();$('#calendarContent').scrollTop=0;render();if(['day','week'].includes(state.view))$('#calendarContent').scrollTop=7*60-12;sync();};
const calendarCreate=$('#createBtn');calendarCreate.className='primary calendar-create';calendarCreate.textContent='Add event';$('.toolbar').append(calendarCreate);
$('#searchInput').oninput=render;calendarCreate.onclick=()=>openEvent();$('#allDay').onchange=toggleAllDay;
// Moving the start carries the end along, keeping the event's length.
let eventStart=null;const startNow=()=>({date:$('#eventDate').value,time:$('#eventTime').value});
for(const id of ['eventDate','eventTime']){$('#'+id).addEventListener('focus',()=>{eventStart=startNow();});$('#'+id).addEventListener('change',()=>{const next=startNow(),moved=shiftEnd(eventStart,next,{endDate:$('#eventEndDate').value,end:$('#eventEnd').value});if(moved){$('#eventEndDate').value=moved.endDate;$('#eventEnd').value=moved.end;}eventStart=next;});}$('#eventForm').onsubmit=saveEvent;$('#deleteBtn').onclick=deleteEvent;
$('#duplicateEvent').onclick=duplicateEvent;
// A new event can become a task due that day instead; the task form saves it.
$('#eventAsTask').onclick=()=>{const name=$('#eventTitle').value.trim(),form=$('#taskForm');if(!name){$('#eventError').textContent='Add a title to save it as a task.';$('#eventTitle').focus();return;}form.reset();form.elements.name.value=name;form.elements.due.value=$('#eventDate').value;$('#eventDialog').close();form.requestSubmit();};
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
// A screen left open (a wall display) keeps up with the clock: the current-time line moves every minute, and
// after midnight "today" moves on. A calendar on today follows it; one opened to another date stays put.
let shownDay=dateKey(new Date());
function keepCurrent(){
 if(document.hidden)return;
 const now=new Date(),line=$('#calendarContent .now-line'),day=dateKey(now);
 if(line&&day===shownDay)line.style.top=(now.getHours()*60+now.getMinutes())+'px';
 if(day===shownDay||state.mutating||$('dialog[open]'))return;
 const follow=dateKey(state.date)===shownDay;
 shownDay=day;
 if(follow){state.date=parseDay(day);state.mini=new Date(state.date.getFullYear(),state.date.getMonth(),1);if(state.date.getDate()===1)month.reset();}
 render();renderHome();sync();
}
setInterval(keepCurrent,15000);document.addEventListener('visibilitychange',keepCurrent);
setInterval(()=>{if(!document.hidden&&(hosted||state.app!=='calendar')&&state.shared)loadHome();},15000);
$('#itemForm').onsubmit=async event=>{
 event.preventDefault();
 const button=event.target.querySelector('.primary'),original=editingItem,account=state.homeAccount;
 button.disabled=true;
 try{
  const item={...original,name:$('#itemName').value.trim(),due:$('#itemDue').value,quantity:$('#itemQuantity').value,
   priority:$('#itemPriority').value,repeat:$('#itemRepeat').value,amount:Number($('#itemAmount').value)||0,unit:$('#itemUnit').value,...householdUI.itemFields()};
  if(item.kind==='groceries'&&(foodKey(item)!==foodKey(original)||Number(original.amount||0)!==item.amount))delete item.planAmount;
  if(item.kind==='tasks'&&item.repeat!=='none'&&!item.due)throw Error('Add a due date for a recurring chore.');
  if(item.kind==='tasks'&&item.due!==original.due)item.scheduledDue=original.scheduledDue||original.due;
  if(item.repeat!==original.repeat){item.scheduledDue=item.due;item.seriesAnchor=item.due;}
  await homeChange(item.kind,item);
  if(account!==state.homeAccount||editingItem!==original||!$('#itemDialog').open)return;
  if(item.kind==='pantry')householdUI.rememberPantryEdit(item);
  $('#itemDialog').close();
 }catch(error){if(account===state.homeAccount&&editingItem===original)$('#itemError').textContent=error.message;}
 finally{button.disabled=false;}
};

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
function renderSyncDetails(){
 const relevant=outbox.rows.filter(o=>o.account==='device'||o.account===state.account),other=outbox.rows.length-relevant.length;
 const details=$('#syncDetails'),store=householdStore;
 if(!details)return;
 const focused=details.contains(document.activeElement)?document.activeElement:null;
 const {html,pending,queue,settingsPending}=syncDetailsMarkup({relevant,other,store,state,online:navigator.onLine});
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
function decorateTimedEvents(){
 const writable=new Set(displayEvents().filter(event=>!event.pending&&['owner','writer'].includes(calendarFor(event).accessRole)&&(!event.eventType||event.eventType==='default')).map(event=>event.id));
 for(const block of $$('.timed-event')){
  const enabled=writable.has(block.dataset.event),handle=block.querySelector('.resize-handle');
  block.classList.toggle('draggable-event',enabled);
  if(enabled&&!handle)block.insertAdjacentHTML('beforeend','<span class="resize-handle" title="Drag to change end time" aria-hidden="true"></span>');
  if(!enabled)handle?.remove();
 }
}

// Sync inspection and a ten-second undo window for deletion.
const personName=$('#personName'),addPersonName=()=>{if(!personName.value.trim())return personName.focus();householdUI.addPerson(personName.value);personName.value='';personName.focus();};
$('#addPersonName').onclick=addPersonName;personName.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();addPersonName();}};
$('#peopleList').onclick=event=>{const name=event.target.closest('[data-remove-person]')?.dataset.removePerson;if(name)householdUI.removePerson(name);};
$('#managePeople').onclick=()=>{$('#accountDialog').close();openSettings();$('#peopleHeading').scrollIntoView({block:'start'});personName.focus({preventScroll:true});};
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

const openCustomRecipeModal=installRecipeEditor({api,getAccount:()=>state.homeAccount,getPantry:()=>homeItems('pantry'),homeChange,renderHome,toast});

// Drag uses the same minute/pixel coordinates as the grid, snapped to 15 minutes.
document.addEventListener('pointerdown',e=>{
 const block=e.target.closest('.draggable-event');if(!block||e.button!==0)return;
 const event=displayEvents().find(item=>item.id===block.dataset.event);if(!event)return;
 const startX=e.clientX,startY=e.clientY,style=block.getAttribute('style'),resize=e.target.classList.contains('resize-handle');
 let moved=false,lastY=startY;
 const move=ev=>{
  if(!block.isConnected||!moved&&Math.abs(ev.clientY-startY)+Math.abs(ev.clientX-startX)<6)return;
  moved=true;block.style.opacity='.6';block.style.pointerEvents='none';
  if(resize)block.style.height=Math.max(15,Number.parseFloat(block.style.height)+ev.clientY-lastY)+'px';
  else block.style.transform=`translate(${ev.clientX-startX}px,${ev.clientY-startY}px)`;
  lastY=ev.clientY;
 };
 const cancel=()=>{
  document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',cancel);
  if(moved&&block.isConnected)block.setAttribute('style',style);
 };
 const up=async ev=>{
  const column=moved?document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.time-day'):null;
  cancel();if(!moved)return;
  state.suppressClick=true;setTimeout(()=>state.suppressClick=false,150);
  if(!block.isConnected||!block.classList.contains('draggable-event'))return toast('The calendar changed. Try moving the event again.');
  if(!column)return;
  const y=ev.clientY-column.getBoundingClientRect().top;
  const minutes=resize?Math.round(y/15)*15:Math.round((Number(event.time.slice(0,2))*60+Number(event.time.slice(3,5))+ev.clientY-startY)/15)*15;
  const data=shiftedEvent(event,column.dataset.timeDay,Math.max(0,Math.min(resize?1440:1425,minutes)),resize);
  if(!data)return toast('End must be after start.');
  const conflict=displayEvents().some(other=>other.id!==event.id&&overlaps(other,data));if(conflict&&!confirm('This overlaps another event. Save the new time?'))return;
  state.mutating=true;try{await persistEvent(data,event);render();renderDashboard();}catch(error){toast(error.message);}finally{state.mutating=false;}
 };
 document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',cancel);
});
window.addEventListener('online',async()=>{if(state.app==='media')media.load();else if(state.app==='security')security.load();await initConnection();await flushQueue();});
if(provider==='supabase')window.addEventListener('storage',event=>{
 if((event.key===pb.storageKey||event.key===null)&&pb.isAuthenticated()&&!calendarCacheKey()){
  media.clear();security.clear();alarmVoice.sync();notifications.sync();personPage.sync();resetCalendar();$('#shareDialog').close();$('#eventDialog').close();updateCalendarActions();render();renderDashboard();
 }
});
window.addEventListener('offline',()=>{state.verified=false;renderSyncDetails();toast('Offline · your changes will wait to sync');});
setInterval(()=>{if(!state.loading&&!state.mutating)flushQueue();},15000);
if('serviceWorker' in navigator){
 // When a new version takes over an open page, offer a reload instead of forcing one,
 // so nothing typed is lost. An installed app can stay open for days, so look for a
 // new version whenever it returns to the foreground (at most every 30 minutes).
 const hadController=!!navigator.serviceWorker.controller;let reloading=false,lastCheck=Date.now();
 navigator.serviceWorker.register('/sw.js').then(registration=>{
  const check=()=>{if(document.visibilityState==='visible'&&Date.now()-lastCheck>30*60e3){lastCheck=Date.now();registration.update().catch(()=>{});}};
  document.addEventListener('visibilitychange',check);
  // A wall display never leaves the foreground, and may have been offline when a version came out.
  setInterval(check,60e3);window.addEventListener('online',()=>{lastCheck=0;check();});
 }).catch(()=>{});
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController&&!reloading){updateWaiting=true;$('#updateBar').classList.remove('hidden');}});
 // Nobody may tap Reload on a wall display, so it takes the new version once it has been left alone for
 // ten minutes with nothing open or half typed.
 let updateWaiting=false,lastTouch=Date.now();const wall=matchMedia('(pointer:coarse) and (min-width:1200px)');
 for(const type of ['pointerdown','keydown','wheel'])addEventListener(type,()=>{lastTouch=Date.now();},{passive:true,capture:true});
 const typing=()=>$$('input:not([type]),input[type=text],input[type=search],textarea').some(field=>field.checkVisibility()&&field.value!==field.defaultValue);
 setInterval(()=>{if(!updateWaiting||reloading||!wall.matches||!navigator.onLine||Date.now()-lastTouch<10*60e3||$('dialog[open]')||typing())return;reloading=true;location.reload();},60e3);
 $('#reloadApp').onclick=()=>{reloading=true;location.reload();};
 $('#dismissUpdate').onclick=()=>$('#updateBar').classList.add('hidden');
}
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
 if(state.app==='media')media.load();else if(state.app==='security')security.load();
 hideAuthOverlay();updatePocketBaseUI();setupPocketBaseSubscriptions();await loadPocketBaseData();
 if(hostedCalendar)await initConnection();
}
function loginError(error){
 const message=error?.message||'';
 if(!unreachable(message))return message||'Authentication failed. Try again.';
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
 notifications.signOut();pb.logout();leaveHousehold();$('#settingsDialog').close();$('#accountDialog').close();
 media.clear();security.clear();alarmVoice.sync();notifications.sync();personPage.sync();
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
 state,settings,read,write,homeItems,homeChange,allRecipes,outbox,post,enqueue,flushQueue,cacheAccount,loadHome,toast,person,chip,displayEvents,planningEvents,openCustomRecipeModal,openEvent,sync,renderCalendar:render,centerCalendar:()=>month.reset(),syncSettingsToPocketBase,householdBatch,focusReference,availableFocus,
 loadMedia:media.load,loadSecurity:security.load,clearSecurity:security.clear,
 householdScope:()=>householdStore?.data.household?.id,
 householdOperationPending:id=>householdStore?.data.queue.some(op=>op.operationId===id),
 householdOperationResult:id=>householdStore?.acknowledged.get(id),
 currentMember:()=>state.shared?pb.user()?.email:'device',
 myName:()=>{const profile=pb.user()?.user_metadata;return String(profile?.given_name||profile?.full_name||profile?.name||'').trim().split(/\s+/)[0];}
});
await householdUI.migrateLocal();
installQuickAdd({homeChange,homeItems,openEvent,toast,saveGroceries:householdUI.saveGroceries,getShoppingScope:householdUI.getShoppingScope,getActions:householdUI.quickAddActions,scanFood:householdUI.scanFood,getScope:()=>state.homeAccount});
householdUI.navigate(state.app,false);theme();render();renderHome();
// Installed-app shortcuts open one place by hash; the hash is cleared so a reload returns to the remembered page.
function openShortcut(){const link=shortcutLinks[location.hash];if(!link)return;history.replaceState(null,'',location.pathname+location.search);householdUI.openPlace(link.go,link.section);}
openShortcut();addEventListener('hashchange',openShortcut);
// A tapped notification brings an open Hearth to the front and says where to go.
navigator.serviceWorker?.addEventListener('message',event=>{if(Object.hasOwn(shortcutLinks,event.data?.hearthOpen)){idleScreen.hide();location.hash=event.data.hearthOpen;}});
// A Walmart order sent by the Send to Hearth bookmark arrives after the #. It is kept for this visit, so it survives signing in.
function openWalmartOrder(){
 const products=productsFromHash(location.hash);if(!products)return;
 history.replaceState(null,'',location.pathname+location.search);
 try{sessionStorage.setItem('hearth-walmart-order',JSON.stringify(products));}catch{return toast('Device storage is full or unavailable.');}
 householdUI.openPlace('shopping','list');renderHome();
}
openWalmartOrder();addEventListener('hashchange',openWalmartOrder);
// Shared to Hearth from another app (manifest share_target): a link opens recipe import with it filled
// in; other text opens Quick Add with it. The share fields are cleared so a reload doesn't repeat it.
function openShared(){
 const params=new URLSearchParams(location.search),keys=['share-url','share-text','share-title'];
 if(!keys.some(key=>params.has(key)))return;
 const text=(params.get('share-text')||'').trim(),title=(params.get('share-title')||'').trim();
 const link=[params.get('share-url')||'',text].map(value=>value.match(/https?:\/\/\S+/)?.[0]).find(Boolean)||'';
 for(const key of keys)params.delete(key);
 const rest=params.toString();history.replaceState(null,'',location.pathname+(rest?'?'+rest:'')+location.hash);
 if(link){householdUI.openPlace('meals','recipes');$('#importRecipeBtn').click();$('#recipeImportUrl').value=link;return;}
 const words=text||title;if(!words)return;
 $('#quickAddBtn').click();$('#quickText').value=words.slice(0,500);$('#quickText').dispatchEvent(new Event('input',{bubbles:true}));
}
openShared();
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
updatePocketBaseUI();initConnection();if(state.app==='media')media.load();else if(state.app==='security')security.load();
