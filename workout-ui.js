import {escapeHTML as esc,isDateKey} from './calendar-model.js';
import {EQUIPMENT,LIMITATIONS,getExercise,dayKey,addDay,normalizeProfile,normalizeSessions,inferredLimitations,effectiveLimitations,eligibleExercises,recommendSchedule,recommendWorkout,sessionSets} from './workout-model.js';

const $=selector=>document.querySelector(selector);
const weekdays=[{id:1,label:'Mon'},{id:2,label:'Tue'},{id:3,label:'Wed'},{id:4,label:'Thu'},{id:5,label:'Fri'},{id:6,label:'Sat'},{id:0,label:'Sun'}];
const patterns={squat:'Knee-dominant',hinge:'Hip-dominant',push:'Push',pull:'Pull',core:'Core'};
const dateLabel=(date,today)=>date===today?'Today':new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const fullDate=date=>new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
const effortLabel=effort=>effort>=9?'Very hard':effort>=7?'Hard':effort>=5?'Moderate':'Easy';
const setSummary=session=>{const sets=sessionSets(session);return `${sets.length} ${sets.length===1?'set':'sets'} · average effort ${sets.length?(sets.reduce((sum,set)=>sum+set.effort,0)/sets.length).toFixed(1):'—'}/10`;};

export function installWorkouts(ctx){
 const {state,read,write,toast}=ctx;
 const workspace=$('#workoutWorkspace');
 if(!workspace)return {render:()=>{}};
 const key=()=>`hearth-workouts-${state.homeAccount||'device'}`;
 const current=()=>{const stored=read(key(),{});return {profile:normalizeProfile(stored?.profile),sessions:normalizeSessions(stored?.sessions)};};
 const persist=next=>{if(write(key(),{profile:normalizeProfile(next.profile),sessions:normalizeSessions(next.sessions)})===false)throw Error('Could not save the workout. Device storage is full or unavailable.');ctx.syncSettingsToPocketBase?.();render();};
 let editingId=null,draft=[],editorAccount=null,profileAccount=null,profileDirty=false,historyLimit=12;

 document.body.insertAdjacentHTML('beforeend',`<dialog id="workoutDialog" class="workout-dialog" aria-labelledby="workoutDialogTitle"><form id="workoutSessionForm"><div class="dialog-heading"><div><p class="eyebrow">ACTUAL WORKOUT</p><h2 id="workoutDialogTitle">Log your sets</h2></div><button type="button" class="icon" data-close aria-label="Close workout">×</button></div><p class="muted">Enter completed reps or seconds and how hard each set felt. Leave a planned set empty if you skipped it.</p><p class="muted workout-effort-help">Effort is 1–10. A 6 means roughly 4 more reps felt possible; 7 ≈ 3, 8 ≈ 2, 9 ≈ 1, and 10 ≈ none. Stop if an exercise causes pain.</p><label class="workout-date-label">Workout date<input id="workoutDate" type="date" required></label><div id="workoutSessionExercises"></div><div class="workout-add-row"><select id="workoutAddExercise" aria-label="Choose another exercise"></select><button type="button" class="button" id="workoutAddExerciseBtn">Add exercise</button></div><details class="workout-custom"><summary>Log another movement you did</summary><div class="workout-custom-fields"><label>Movement name<input id="workoutCustomName" maxlength="80" placeholder="What did you do?"></label><label>Movement type<select id="workoutCustomPattern"><option value="squat">Knee-dominant</option><option value="hinge">Hip-dominant</option><option value="push">Push</option><option value="pull">Pull</option><option value="core">Core</option></select></label><button type="button" class="button" id="workoutAddCustomBtn">Add movement</button></div></details><p id="workoutSessionError" class="error" role="alert"></p><div class="dialog-actions"><button type="button" class="danger hidden" id="workoutDelete">Delete log</button><span class="dialog-spacer"></span><button type="button" class="button" data-close>Cancel</button><button type="submit" class="primary">Save completed sets</button></div></form></dialog>`);
 const dialog=$('#workoutDialog');
 dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>dialog.close());

 function renderProfile(profile){
  $('#workoutDays').value=String(profile.days);$('#workoutMinutes').value=String(profile.minutes);$('#workoutNotes').value=profile.notes;
  $('#workoutEquipment').innerHTML='<legend>Equipment you can use</legend>'+EQUIPMENT.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.equipment.includes(item.id)?'checked':''} ${item.id==='bodyweight'?'disabled':''}>${item.label}</label>`).join('');
  $('#workoutAvailableDays').innerHTML='<legend>Days you can train</legend>'+weekdays.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.availableDays.includes(item.id)?'checked':''}>${item.label}</label>`).join('');
  $('#workoutLimitations').innerHTML='<legend>Movements to avoid</legend><p class="muted">Select the areas you want excluded from recommendations.</p>'+LIMITATIONS.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.limitations.includes(item.id)?'checked':''}>${item.label}</label>`).join('');
  showInferred(profile.notes,profile.limitations);
 }

 function showInferred(notes){const inferred=inferredLimitations(notes),names=inferred.map(id=>LIMITATIONS.find(x=>x.id===id)?.label.toLowerCase());$('#workoutInferred').textContent=names.length?'Notes also exclude: '+names.join(', ')+'.':String(notes).trim()?'This note does not map to a movement exclusion. Choose areas or movements to avoid before using the plan.':'';}

 function renderPlan(data){
  const today=dayKey(new Date()),schedule=recommendSchedule(data.profile,data.sessions,today),done=data.sessions.filter(s=>s.date>=addDay(today,-6)&&s.date<=today),planned=schedule.filter(day=>day.type==='planned');
  $('#workoutPlanSummary').textContent=`${new Set(done.map(s=>s.date)).size} training days · ${planned.length} coming up`;
  const missing=[...new Set(schedule.filter(day=>day.type==='planned').flatMap(day=>day.workout.missing))];
  const warning=missing.length?`<p class="workout-alert">Your equipment or movement exclusions leave out ${esc(missing.map(x=>patterns[x]).join(', '))}. Adjust your setup if appropriate, or ask a qualified professional for alternatives.</p>`:'';
  const unmapped=data.profile.notes.trim()&&!inferredLimitations(data.profile.notes).length?'<p class="workout-alert">Your injury note is saved, but it did not map to an exercise filter. Select the movements or areas to avoid before following this plan.</p>':'';
  const limitations=effectiveLimitations(data.profile);
  const filterNote=limitations.length?`<p class="workout-filter-note">Filtered out movements involving: ${esc(limitations.map(id=>LIMITATIONS.find(x=>x.id===id)?.label.toLowerCase()).join(', '))}.</p>`:'';
  $('#workoutPlan').innerHTML=filterNote+unmapped+warning+schedule.map(day=>{
   const name=esc(dateLabel(day.date,today));
   if(day.type==='done')return `<section class="workout-day workout-day-done"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">Completed</span></div>${day.sessions.map(s=>`<p>${esc(setSummary(s))}</p><button type="button" class="text-button" data-workout-edit="${esc(s.id)}">Review log</button>`).join('')}</section>`;
   if(day.type==='planned')return `<section class="workout-day workout-day-planned"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">Strength plan</span></div>${day.workout.light?'<p class="workout-easy-note">Recent sets felt hard, so this plan starts lighter.</p>':''}<ul>${day.workout.exercises.map(item=>`<li><span>${esc(item.exercise.name)}</span><small>${item.sets} × ${esc(item.reps)} · target effort ${item.targetEffort}/10${item.reason?' · '+esc(item.reason):''}</small></li>`).join('')}</ul><button type="button" class="primary" data-workout-start="${day.date}">${day.date===today?'Log this workout':'Use this workout today'}</button></section>`;
   if(day.type==='limited')return `<section class="workout-day"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">Plan unavailable</span></div><p>${esc(day.reason)}</p></section>`;
   return `<section class="workout-day workout-day-rest"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">${day.type==='unavailable'?'Not available':'Recovery'}</span></div><p>${esc(day.reason||'Outside the days you selected.')}</p></section>`;
  }).join('');
 }

 function renderHistory(sessions){
  $('#workoutHistory').innerHTML=sessions.length?sessions.slice(0,historyLimit).map(session=>`<div class="workout-history-row"><div><strong>${esc(fullDate(session.date))}</strong><small>${esc(session.entries.map(entry=>entry.exerciseId==='custom'?entry.name:getExercise(entry.exerciseId)?.name).filter(Boolean).join(' · '))}</small><small>${esc(setSummary(session))}</small></div><button type="button" class="button" data-workout-edit="${esc(session.id)}">Edit</button></div>`).join('')+(sessions.length>historyLimit?'<button type="button" class="button" data-workout-more>Show earlier workouts</button>':''):'<p class="muted">No completed workouts yet. Log your first set to make the schedule respond to what you actually did.</p>';
 }

 function render(){const data=current(),accountChanged=profileAccount!==key();if(accountChanged){profileDirty=false;historyLimit=12;$('#workoutProfileStatus').textContent='';}$('#workoutStorage').textContent=state.shared?(state.homeSyncError?'Account sync needs attention':state.homePending?'Saved · waiting to sync':'Synced to your account'):'Saved on this device';if(accountChanged||!profileDirty)renderProfile(data.profile);profileAccount=key();renderPlan(data);renderHistory(data.sessions);}

 function readDraftFields(){
  for(const entryEl of dialog.querySelectorAll('[data-workout-entry]')){
   const entry=draft[Number(entryEl.dataset.workoutEntry)];if(!entry)continue;
   entry.sets=[...entryEl.querySelectorAll('[data-workout-set]')].map(row=>({reps:row.querySelector('.workout-reps').value,effort:row.querySelector('.workout-effort').value,load:row.querySelector('.workout-load').value}));
  }
 }

 function effortOptions(value=''){return '<option value="">Effort</option>'+Array.from({length:10},(_,i)=>{const n=i+1;return `<option value="${n}" ${String(value)===String(n)?'selected':''}>${n}/10 · ${effortLabel(n)}</option>`;}).join('');}

 function renderDraft(){
  $('#workoutSessionExercises').innerHTML=draft.map((entry,index)=>{
   const exercise=getExercise(entry.exerciseId),name=exercise?.name||entry.name,cue=exercise?.cue||'Record the movement you completed.',timed=exercise?.measure==='seconds',measure=timed?'Seconds':'Reps';
   const previous=current().sessions.find(session=>session.id!==editingId&&session.date<=$('#workoutDate').value&&session.entries.some(row=>row.exerciseId===entry.exerciseId&&(entry.exerciseId!=='custom'||row.name===entry.name)));
   const previousEntry=previous?.entries.find(row=>row.exerciseId===entry.exerciseId&&(entry.exerciseId!=='custom'||row.name===entry.name));
   const prior=previousEntry?`<p class="workout-previous">Last logged ${esc(fullDate(previous.date))}: ${esc(previousEntry.sets.map(set=>`${set.reps} ${timed?'sec':'reps'}${set.load?' at '+set.load+' lb':''} · effort ${set.effort}/10`).join('; '))}</p>`:'';
   return `<section class="workout-entry" data-workout-entry="${index}"><div class="workout-entry-head"><div><strong>${esc(name)}</strong><small>${esc(patterns[exercise?.pattern||entry.pattern]||'Movement')} · ${esc(cue)}</small></div><button type="button" class="icon" data-remove-exercise="${index}" aria-label="Remove ${esc(name)}">×</button></div>${prior}<div class="workout-set-list">${entry.sets.map((set,setIndex)=>`<div class="workout-set" data-workout-set="${setIndex}"><span>Set ${setIndex+1}</span><label><span class="sr-only">${measure} for ${esc(name)} set ${setIndex+1}</span><input class="workout-reps" type="number" min="1" max="${timed?3600:200}" step="1" inputmode="numeric" placeholder="${measure}" value="${esc(String(set.reps??''))}"></label><label><span class="sr-only">Effort for ${esc(name)} set ${setIndex+1}</span><select class="workout-effort">${effortOptions(set.effort)}</select></label><label><span class="sr-only">Weight in pounds for ${esc(name)} set ${setIndex+1}</span><input class="workout-load" type="number" min="0" max="10000" step="0.5" inputmode="decimal" placeholder="lb optional" value="${esc(String(set.load??''))}"></label><button type="button" class="icon" data-remove-set="${index}:${setIndex}" aria-label="Remove set ${setIndex+1}">×</button></div>`).join('')}</div><button type="button" class="text-button" data-add-set="${index}">+ Add set</button></section>`;
  }).join('')||'<p class="muted workout-empty-draft">Add an exercise you completed, then enter each set.</p>';
 }
 $('#workoutDate').addEventListener('change',()=>{readDraftFields();renderDraft();});

 function openSession(date,session=null,fromPlan=false){
  const data=current(),plan=fromPlan?recommendWorkout(data.profile,data.sessions,date):null;
  editingId=session?.id||null;editorAccount=key();
  draft=session?session.entries.map(entry=>({...entry,sets:entry.sets.map(set=>({...set}))})):plan?.exercises.map(item=>({exerciseId:item.exercise.id,sets:Array.from({length:item.sets},()=>({reps:'',effort:'',load:''}))}))||[];
  $('#workoutDialogTitle').textContent=session?'Edit completed workout':fromPlan?'Log this workout':'Log a workout';
  const today=dayKey(new Date());$('#workoutDate').max=today;$('#workoutDate').value=date>today?today:date;$('#workoutSessionError').textContent='';$('#workoutDelete').classList.toggle('hidden',!session);
  const available=eligibleExercises(data.profile);$('#workoutAddExercise').innerHTML='<option value="">Choose an exercise…</option>'+available.map(e=>`<option value="${e.id}">${esc(e.name)} · ${esc(patterns[e.pattern])}</option>`).join('');
  $('#workoutCustomName').value='';$('#workoutCustomPattern').value='squat';
  renderDraft();dialog.showModal();
 }

 function readProfile(){
  const availableDays=[...$('#workoutAvailableDays').querySelectorAll('input:checked')].map(input=>Number(input.value));
  if(!availableDays.length)throw Error('Choose at least one day you can train.');
  return normalizeProfile({days:Number($('#workoutDays').value),minutes:Number($('#workoutMinutes').value),equipment:[...$('#workoutEquipment').querySelectorAll('input:checked')].map(input=>input.value),availableDays,limitations:[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value),notes:$('#workoutNotes').value.trim()});
 }

 $('#workoutProfileForm').onsubmit=event=>{
  event.preventDefault();try{const data=current();data.profile=readProfile();persist(data);profileDirty=false;render();$('#workoutProfileStatus').textContent='Setup saved. The next 7 days have been recalculated.';}catch(error){$('#workoutProfileStatus').textContent=error.message;}
 };
 $('#workoutProfileForm').addEventListener('input',()=>{profileDirty=true;$('#workoutProfileStatus').textContent='Unsaved setup changes';});
 $('#workoutProfileForm').addEventListener('change',()=>{profileDirty=true;$('#workoutProfileStatus').textContent='Unsaved setup changes';});
 $('#workoutNotes').addEventListener('input',()=>showInferred($('#workoutNotes').value,[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value)));
 $('#workoutLimitations').addEventListener('change',()=>showInferred($('#workoutNotes').value,[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value)));
 $('#workoutLogToday').onclick=()=>openSession(dayKey(new Date()));
 workspace.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.hasAttribute('data-workout-more')){historyLimit+=12;renderHistory(current().sessions);}if(button.dataset.workoutStart)openSession(button.dataset.workoutStart,null,true);if(button.dataset.workoutEdit){const session=current().sessions.find(item=>item.id===button.dataset.workoutEdit);if(session)openSession(session.date,session);}});
 $('#workoutAddExerciseBtn').onclick=()=>{const id=$('#workoutAddExercise').value;if(!id)return;readDraftFields();draft.push({exerciseId:id,sets:[{reps:'',effort:'',load:''},{reps:'',effort:'',load:''}]});$('#workoutAddExercise').value='';renderDraft();};
 $('#workoutAddCustomBtn').onclick=()=>{const name=$('#workoutCustomName').value.trim();if(!name){$('#workoutSessionError').textContent='Name the movement you completed.';return;}readDraftFields();draft.push({exerciseId:'custom',name,pattern:$('#workoutCustomPattern').value,sets:[{reps:'',effort:'',load:''}]});$('#workoutCustomName').value='';$('#workoutSessionError').textContent='';renderDraft();};
 dialog.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.addSet!==undefined){readDraftFields();draft[Number(button.dataset.addSet)]?.sets.push({reps:'',effort:'',load:''});renderDraft();}if(button.dataset.removeSet){readDraftFields();const [entry,set]=button.dataset.removeSet.split(':').map(Number);draft[entry]?.sets.splice(set,1);renderDraft();}if(button.dataset.removeExercise!==undefined){readDraftFields();draft.splice(Number(button.dataset.removeExercise),1);renderDraft();}});
 $('#workoutSessionForm').onsubmit=event=>{
  event.preventDefault();readDraftFields();const entries=[],date=$('#workoutDate').value;let error='';
  if(editorAccount!==key())error='Your account changed. Reopen this workout.';
  else if(!isDateKey(date)||date>dayKey(new Date()))error='Completed workouts need a valid date today or earlier.';
  for(const entry of draft){if(error)break;const sets=[],timed=getExercise(entry.exerciseId)?.measure==='seconds';for(const row of entry.sets){const touched=String(row.reps).trim()||String(row.effort).trim()||String(row.load).trim();if(!touched)continue;const reps=Number(row.reps),effort=Number(row.effort),load=row.load===''?0:Number(row.load);if(!row.reps||!row.effort||!Number.isInteger(reps)||reps<1||reps>(timed?3600:200)||!Number.isInteger(effort)||effort<1||effort>10||!Number.isFinite(load)||load<0||load>10000){error=`For each completed set, enter ${timed?'1–3,600 seconds':'1–200 reps'} and effort from 1–10. Weight is optional.`;break;}sets.push({reps,effort,load,...(timed?{unit:'seconds'}:{})});}if(error)break;if(sets.length)entries.push({...entry,sets});}
  if(!error&&!entries.length)error='Log at least one completed set before saving.';
  if(error){$('#workoutSessionError').textContent=error;return;}
  try{const data=current(),id=editingId||crypto.randomUUID();data.sessions=data.sessions.filter(session=>session.id!==editingId);data.sessions.push({id,date,recordedAt:new Date().toISOString(),entries});persist(data);dialog.close();toast(editingId?'Workout updated':'Workout logged. Your schedule has changed.');}catch(error){$('#workoutSessionError').textContent=error.message;}
 };
 $('#workoutDelete').onclick=()=>{if(!editingId||editorAccount!==key()||!confirm('Delete this workout log?'))return;try{const data=current();data.sessions=data.sessions.filter(session=>session.id!==editingId);persist(data);dialog.close();toast('Workout log deleted. Your schedule has changed.');}catch(error){$('#workoutSessionError').textContent=error.message;}};

 return {render};
}
