// Sync details: what is waiting to sync, and the choices offered for each pending change.
import {escapeHTML as esc} from './calendar-model.js';

export function settingsConflictValue(settings,key){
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

// Builds the sync details panel. relevant holds this account's calendar and device operations.
export function syncDetailsMarkup({relevant,other,store,state,online}){
 const queue=store?.data.queue||[],settingsPending=!!store?.data.pendingSettings;
 const pending=relevant.length+queue.length+Number(settingsPending);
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
 const html=`<p>Network ${online?'online':'offline'}</p><p>Calendar last synced · ${when(state.lastCalendarSync)}</p><p>Household last synced · ${state.shared?when(state.lastHomeSync):'Device only'}</p>
  ${state.lastError?'<p class="error">'+esc(state.lastError)+'</p>':''}
  ${store?.refreshError?'<p class="error">'+esc(store.refreshError)+'</p>':''}
  ${calendarRows?'<h3>Calendar and device changes</h3>'+calendarRows:''}
  ${householdRows||settingsRow?'<h3>Hearth account changes</h3>'+householdRows+settingsRow:''}
  ${pending?'':'<p>No pending changes.</p>'}
  ${other?'<p>Sign in to the account that owns other queued changes to manage them.</p>':''}`;
 return {html,pending,queue,settingsPending};
}
