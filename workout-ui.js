import {escapeHTML as esc,isDateKey} from './calendar-model.js';
import {EQUIPMENT,LIMITATIONS,getExercise,dayKey,addDay,normalizeProfile,normalizeSessions,inferredLimitations,effectiveLimitations,eligibleExercises,recommendSchedule,recommendWorkout,sessionSets,plannedSets,exerciseKey,exerciseName,exerciseHistory} from './workout-model.js';
import {exerciseDrawing} from './exercise-drawings.js';
import {normalizeTemplates} from './workout-templates-model.js';
import {settingsEqual} from './settings-merge.js';
import {installWorkoutTemplates} from './workout-templates.js';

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
 if(!workspace)return {render:()=>{},quickAddActions:()=>[]};
 const key=()=>`hearth-workouts-${state.homeAccount||'device'}`;
 const current=()=>{const stored=read(key(),{});return {profile:normalizeProfile(stored?.profile),sessions:normalizeSessions(stored?.sessions),templates:normalizeTemplates(stored?.templates)};};
 const persist=(next,part)=>{
  const workouts={...read(key(),{})};
  if(part==='profile')workouts.profile={...workouts.profile,...normalizeProfile(next.profile)};
  else{
   const normalize=part==='sessions'?normalizeSessions:normalizeTemplates;
   const visible=new Set(normalize(workouts[part]).map(row=>row.id));
   // Records outside the editable history view were not deleted by this edit.
   const outsideView=normalize(workouts[part],Infinity).filter(row=>!visible.has(row.id));
   workouts[part]=normalize([...next[part],...outsideView],Infinity);
  }
  if(write(key(),workouts)===false)throw Error('Could not save the workout. Device storage is full or unavailable.');
  ctx.syncSettingsToPocketBase?.({workouts});render();
 };
 let templateLibrary=null;
 let editingId=null,editingOriginal=null,draft=[],editorAccount=null,profileAccount=null,profileDirty=false,profileBefore=null,historyLimit=12,section='plan',setupOpen=false,returnFocus=null;
 const heading=workspace.querySelector('.workout-heading'),profileCard=workspace.querySelector('.workout-profile-card'),planCard=workspace.querySelector('.workout-plan-card'),historyCard=workspace.querySelector('.workout-history-card');
 heading.querySelector('.eyebrow').remove();$('#workoutHeading').textContent='Workouts';heading.querySelector('p').textContent='Your next session, shaped by what you have done.';
 heading.insertAdjacentHTML('afterend','<div class="workout-toolbar"><div class="section-tabs" role="tablist" aria-label="Workout sections"><button type="button" id="workoutPlanTab" role="tab" aria-controls="workoutPlanPanel" aria-selected="true" data-workout-section="plan">Plan</button><button type="button" id="workoutLibraryTab" role="tab" aria-controls="workoutLibraryPanel" aria-selected="false" tabindex="-1" data-workout-section="library">My workouts</button><button type="button" id="workoutHistoryTab" role="tab" aria-controls="workoutHistoryPanel" aria-selected="false" tabindex="-1" data-workout-section="history">History</button></div><button type="button" class="button" id="workoutEditSetup" aria-controls="workoutSetupPanel" aria-expanded="false">Edit setup</button><p id="workoutSetupSummary" class="muted"></p></div>');
 profileCard.id='workoutSetupPanel';profileCard.querySelector('h2').tabIndex=-1;planCard.id='workoutPlanPanel';historyCard.id='workoutHistoryPanel';
 for(const [panel,tab] of [[planCard,'workoutPlanTab'],[historyCard,'workoutHistoryTab']]){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab);}
 $('#workoutDays').closest('.workout-profile-grid').insertAdjacentHTML('beforeend','<label>Workout focus<select id="workoutFocus"><option value="full">Full body</option><option value="upper">Upper body & core</option><option value="lower">Lower body & core</option><option value="core">Core</option></select></label>');
 const saveSetup=$('#workoutProfileForm button[type=submit]');saveSetup.insertAdjacentHTML('beforebegin','<div class="workout-setup-actions"></div>');saveSetup.previousElementSibling.append(saveSetup);saveSetup.insertAdjacentHTML('afterend','<button type="button" class="button" id="workoutCancelSetup">Cancel</button>');
 $('.workout-setup-actions').insertAdjacentHTML('beforebegin','<section id="workoutExcluded" class="hidden" aria-labelledby="workoutExcludedTitle"><h3 id="workoutExcludedTitle" tabindex="-1">Excluded exercises</h3><div id="workoutExcludedList"></div></section>');
 $('#workoutHistory').insertAdjacentHTML('beforebegin','<details id="workoutTrends" class="workout-trends hidden"><summary>Exercise trends</summary><label>Exercise<select id="workoutTrendExercise"></select></label><div id="workoutTrendTable"></div></details>');
 $('#workoutStorage').remove();heading.querySelector('div').insertAdjacentHTML('beforeend','<small id="workoutStorage" class="muted"></small>');
 planCard.querySelector('h2').textContent='Your plan';planCard.querySelector('.card-heading p').textContent='Updates after each completed workout.';
 const guidance=planCard.querySelector('.workout-guidance');guidance.insertAdjacentHTML('beforebegin','<details class="workout-guidance-details"><summary>Training guidance</summary></details>');guidance.previousElementSibling.append(guidance);
 const savedProfile=()=>{const stored=read(key(),{});return !!stored?.profile&&typeof stored.profile==='object'&&!Array.isArray(stored.profile);};
 const sectionScroll=new Map();
 function showSection(next,{focus=false}={}){
  const changed=section!==next;if(changed)sectionScroll.set(section,workspace.scrollTop);section=next;
  workspace.querySelectorAll('[data-workout-section]').forEach(button=>{const selected=button.dataset.workoutSection===section;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;if(selected&&focus)button.focus();});
  const saved=savedProfile(),showSetup=section==='plan'&&(!saved||setupOpen);
  profileCard.classList.toggle('hidden',!showSetup);planCard.classList.toggle('hidden',section!=='plan'||!saved);historyCard.classList.toggle('hidden',section!=='history');$('#workoutLibraryPanel')?.classList.toggle('hidden',section!=='library');
  $('#workoutEditSetup').classList.toggle('hidden',!saved);$('#workoutEditSetup').setAttribute('aria-expanded',String(showSetup));$('#workoutCancelSetup').classList.toggle('hidden',!saved);
  if(changed)workspace.scrollTop=sectionScroll.get(section)||0;
 }
 workspace.querySelector('.section-tabs').addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const sections=['plan','library','history'],index=sections.indexOf(section);showSection(event.key==='Home'?'plan':event.key==='End'?'history':sections[(index+(event.key==='ArrowRight'?1:2))%3],{focus:true});});
 $('#workoutEditSetup').onclick=()=>{setupOpen=true;showSection('plan');profileCard.querySelector('h2').focus();};
 $('#workoutCancelSetup').onclick=()=>{profileDirty=false;setupOpen=false;renderProfile(current().profile);$('#workoutProfileStatus').textContent='';showSection('plan');$('#workoutEditSetup').focus();};

 document.body.insertAdjacentHTML('beforeend',`<dialog id="workoutDialog" class="workout-dialog" aria-labelledby="workoutDialogTitle"><form id="workoutSessionForm"><div class="dialog-heading"><div><p class="eyebrow">ACTUAL WORKOUT</p><h2 id="workoutDialogTitle">Log your sets</h2></div><button type="button" class="icon" data-close aria-label="Close workout">×</button></div><p class="muted">Reps and weights start from this workout or your last log. Adjust them, then choose effort for each completed set. Sets without effort are skipped.</p><p class="muted workout-effort-help">Effort is 1–10. A 6 means roughly 4 more reps felt possible; 7 ≈ 3, 8 ≈ 2, 9 ≈ 1, and 10 ≈ none. Stop if an exercise causes pain.</p><label class="workout-date-label">Workout date<input id="workoutDate" type="date" required></label><p id="workoutSessionNotes" class="muted hidden"></p><div id="workoutSessionExercises"></div><div class="workout-add-row"><select id="workoutAddExercise" aria-label="Choose another exercise"></select><button type="button" class="button" id="workoutAddExerciseBtn">Add exercise</button></div><details class="workout-custom"><summary>Log another movement you did</summary><div class="workout-custom-fields"><label>Movement name<input id="workoutCustomName" maxlength="80" placeholder="What did you do?"></label><label>Movement type<select id="workoutCustomPattern"><option value="squat">Knee-dominant</option><option value="hinge">Hip-dominant</option><option value="push">Push</option><option value="pull">Pull</option><option value="core">Core</option></select></label><button type="button" class="button" id="workoutAddCustomBtn">Add movement</button></div></details><p id="workoutSessionError" class="error" role="alert"></p><div class="dialog-actions"><button type="button" class="danger hidden" id="workoutDelete">Delete log</button><span class="dialog-spacer"></span><button type="button" class="button" data-close>Cancel</button><button type="submit" class="primary">Save completed sets</button></div></form></dialog>`);
 const dialog=$('#workoutDialog');
 $('#workoutDialogTitle').tabIndex=-1;
 $('#workoutSessionExercises').insertAdjacentHTML('beforebegin','<p id="workoutSessionFeedback" class="workout-session-feedback" role="status" tabindex="-1"></p>');
 $('#workoutSessionExercises').insertAdjacentHTML('beforebegin',`<div id="workoutRest" class="workout-rest" role="group" aria-label="Rest timer">
  <label for="workoutRestDuration">Rest timer</label>
  <select id="workoutRestDuration"><option value="60">1 minute</option><option value="90" selected>1:30 minutes</option><option value="120">2 minutes</option><option value="180">3 minutes</option></select>
  <span id="workoutRestTime" role="timer" aria-label="Rest time remaining">1:30</span>
  <button type="button" class="button" id="workoutRestStart">Start rest</button>
  <button type="button" class="button hidden" id="workoutRestReset">Reset</button>
  <span id="workoutRestStatus" class="sr-only" role="status"></span>
 </div>`);
 let restInterval=null,restDeadline=0,restRemaining=90;
 const restDuration=$('#workoutRestDuration'),restStart=$('#workoutRestStart'),restReset=$('#workoutRestReset');
 function updateRest(){
  const running=restInterval!==null;
  const full=restRemaining===Number(restDuration.value);
  $('#workoutRestTime').textContent=`${Math.floor(restRemaining/60)}:${String(restRemaining%60).padStart(2,'0')}`;
  restStart.textContent=running?'Pause rest':restRemaining>0&&!full?'Resume rest':'Start rest';
  restReset.classList.toggle('hidden',full&&!running);
  restDuration.disabled=running;
 }
 function stopRest(){clearInterval(restInterval);restInterval=null;}
 function resetRest(){
  stopRest();
  restRemaining=Number(restDuration.value);
  $('#workoutRestStatus').textContent='';
  updateRest();
 }
 restDuration.addEventListener('change',resetRest);
 restReset.onclick=()=>{restStart.focus();resetRest();};
 restStart.onclick=()=>{
  if(restInterval!==null){
   restRemaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));
   stopRest();
  }else{
   if(!restRemaining)restRemaining=Number(restDuration.value);
   $('#workoutRestStatus').textContent='';
   restDeadline=Date.now()+restRemaining*1000;
   restInterval=setInterval(()=>{
    restRemaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));
    if(!restRemaining){stopRest();$('#workoutRestStatus').textContent='Rest complete.';}
    updateRest();
   },250);
  }
  updateRest();
 };
 dialog.addEventListener('close',()=>{restDuration.value='90';resetRest();});
 dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>dialog.close());
 dialog.addEventListener('close',()=>{if(editorAccount!==key())return;const original=returnFocus?.element,replacement=returnFocus?.id?document.getElementById(returnFocus.id):returnFocus?.start?workspace.querySelector(`[data-workout-start="${returnFocus.start}"]`):returnFocus?.template?[...workspace.querySelectorAll('[data-template-id]')].find(card=>card.dataset.templateId===returnFocus.template)?.querySelector('[data-template-action=start]'):returnFocus?.edit?[...workspace.querySelectorAll('[data-workout-edit]')].find(button=>button.dataset.workoutEdit===returnFocus.edit):null;const target=original?.isConnected&&original.checkVisibility()?original:replacement?.checkVisibility()?replacement:$('#workoutLogToday');target?.focus({preventScroll:true});});

 function renderProfile(profile){
  $('#workoutFocus').value=profile.focus;$('#workoutDays').value=String(profile.days);$('#workoutMinutes').value=String(profile.minutes);$('#workoutNotes').value=profile.notes;
  $('#workoutEquipment').innerHTML='<legend>Equipment you can use</legend>'+EQUIPMENT.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.equipment.includes(item.id)?'checked':''} ${item.id==='bodyweight'?'disabled':''}>${item.label}</label>`).join('');
  $('#workoutAvailableDays').innerHTML='<legend>Days you can train</legend>'+weekdays.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.availableDays.includes(item.id)?'checked':''}>${item.label}</label>`).join('');
  $('#workoutLimitations').innerHTML='<legend>Movements to avoid</legend><p class="muted">Select the areas you want excluded from recommendations.</p>'+LIMITATIONS.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.limitations.includes(item.id)?'checked':''}>${item.label}</label>`).join('');
  showInferred(profile.notes,profile.limitations);
 }

 function showInferred(notes){const inferred=inferredLimitations(notes),names=inferred.map(id=>LIMITATIONS.find(x=>x.id===id)?.label.toLowerCase());$('#workoutInferred').textContent=names.length?'Notes also exclude: '+names.join(', ')+'.':String(notes).trim()?'This note does not map to a movement exclusion. Choose areas or movements to avoid before using the plan.':'';}

 function exerciseHelp(exercise){
  const setups={
 'chair-squat':'Place a sturdy chair behind you. Lower onto it with your feet planted, then stand up.',
 'band-squat':'Stand on the middle of a suitable long band and hold its ends at your shoulders. Squat down and stand back up.',
 'goblet-squat':'Hold a dumbbell upright at your chest. Sit down between your hips, then press through your feet to stand.',
 'kettlebell-squat':'Hold the kettlebell at your chest with both hands. Lower into a squat, then stand.',
 'barbell-squat':'Set up inside a rack with safety bars. Support the bar across your upper back, squat, and stand.',
 'leg-press':'Adjust the machine so your back stays supported. Place your feet on the platform, press away, and return slowly.',
 'glute-bridge':'Lie on your back with knees bent and feet on the floor. Raise your hips, pause, and lower.',
 'band-hip-hinge':'Stand on a long band and hold the ends. With soft knees, send your hips back, then stand tall.',
 'dumbbell-hip-hinge':'Hold dumbbells in front of your thighs. Send your hips backward as the weights lower close to your legs, then stand.',
 'kettlebell-deadlift':'Place a kettlebell between your feet. Bend at your hips and knees to grip it, stand up, then lower it with control.',
 'barbell-deadlift':'Set the bar over midfoot. Brace your trunk, grip the bar, push through your feet to stand, then lower close to your legs.',
 'hamstring-curl':'Adjust the seat and pads to fit your legs. Bend your knees against the pad, then straighten them slowly.',
 'wall-pushup':'Place your palms on a wall at chest height. Step back, bend your elbows toward the wall, then push away.',
 'bench-pushup':'Place your palms on a stable bench. Keep your body in one line, lower your chest, then push up.',
 'band-chest-press':'Secure a band behind you at chest height. With a staggered stance, press the handles forward and return slowly.',
 'dumbbell-floor-press':'Lie on the floor with knees bent, holding dumbbells above your chest. Lower until your upper arms gently touch the floor, then press up.',
 'dumbbell-shoulder-press':'Hold dumbbells near shoulder height. Press overhead without leaning back, then lower slowly.',
 'barbell-bench-press':'Lie on a bench inside a rack with safeties or a spotter. Lower the bar toward your chest, then press upward.',
 'chest-press-machine':'Adjust the seat so handles are near chest height. Keep your back supported, press forward, and return slowly.',
 'cable-chest-press':'Set cable handles around chest height. Face away with a staggered stance, press forward, and return slowly.',
 'prone-w-raise':'Lie face down with elbows bent into a W. Gently lift your arms a small distance, pause, and lower.',
 'band-row':'Sit tall with legs forward and a band secured around your feet. Pull the ends toward your ribs, then reach forward slowly.',
 'dumbbell-row':'Support one hand and knee on a stable bench. Pull the dumbbell toward your hip, lower it, then change sides.',
 'kettlebell-row':'Support one hand on a stable bench. Pull the kettlebell toward your hip, lower it, then change sides.',
 'barbell-row':'Hold the bar and hinge forward with soft knees. Pull toward your lower ribs, then lower without swinging your torso.',
 'seated-row-machine':'Adjust the machine and sit with your chest supported if a pad is provided. Pull handles toward your ribs and return.',
 'cable-row':'Sit with feet braced and grasp the handle. Pull toward your waist without rocking, then extend your arms slowly.',
 'dead-bug':'Lie on your back with arms upward and hips and knees bent. Slowly extend one arm and the opposite leg, return, then alternate.',
 'side-plank':'Lie on your side with your elbow below your shoulder. Raise your hips and hold, using bent knees for a shorter lever if needed. Repeat on the other side.',
 'bird-dog':'Start on hands and knees. Reach one arm forward and the opposite leg back without rotating, return, then alternate.',
 'pallof-press-band':'Secure a band at chest height and stand sideways to it. Hold at your chest, press straight forward without rotating, return, then switch sides.',
 'pallof-press-cable':'Set a cable at chest height and stand sideways. Hold the handle at your chest, press straight forward, return, then switch sides.'};
 const descriptions={squat:'Bend and straighten your knees and hips to train your legs. Keep your feet supported and move without bouncing.',hinge:'Train the back of your legs and hips. Keep the movement controlled and avoid forcing your lower back.',push:'Push resistance away from your body to train your chest, shoulders, or arms. Keep your wrists comfortable and return slowly.',pull:'Draw the resistance toward you to train your back and arms. Avoid shrugging or jerking the weight.',core:'Keep your trunk steady while you hold a position or move your limbs. Breathe throughout the movement.'};
  const video='https://www.youtube.com/results?search_query='+encodeURIComponent(exercise.name+' exercise proper form tutorial');
  return '<details class="exercise-help"><summary>How to do it / videos</summary>'+exerciseDrawing(exercise)+'<p>'+esc(setups[exercise.id]||descriptions[exercise.pattern])+'</p><p><strong>Technique:</strong> '+esc(exercise.cue)+'</p><p><strong>Equipment:</strong> '+esc(exercise.requires.map(id=>EQUIPMENT.find(item=>item.id===id)?.label).join(', '))+'</p><p>Start with a manageable resistance. Stop a set if your form breaks down or the movement hurts.</p><a href="'+esc(video)+'" target="_blank" rel="noopener noreferrer">Find '+esc(exercise.name)+' demo videos</a><br><a href="https://www.acefitness.org/resources/everyone/exercise-library/" target="_blank" rel="noopener noreferrer">ACE exercise technique library</a></details>';
 }
 function exerciseOptions(entry,profile,index=null){
  const exercise=getExercise(entry.exerciseId),id=exerciseKey(entry),name=esc(exerciseName(entry)),pattern=exercise?.pattern||entry.pattern;
  const alternatives=eligibleExercises(profile).filter(item=>item.pattern===pattern&&item.id!==id);
  const alternativeControls=alternatives.length?`<label>Alternative for ${name}<select aria-label="Alternative for ${name}">${alternatives.map(item=>`<option value="${item.id}">${esc(item.name)}</option>`).join('')}</select></label><button type="button" class="button" ${index==null?`data-prefer-exercise="${pattern}"`:`data-swap-exercise="${index}"`}>${index==null?'Use in my plan':'Replace exercise'}</button>`:'<p class="muted">No other matching movements with your equipment and limitations.</p>';
  const avoidControl=profile.excludedExercises.includes(id)?'<p class="muted">Excluded from suggestions.</p>':`<button type="button" class="text-button" ${index==null?`data-avoid-exercise="${esc(id)}"`:`data-avoid-draft="${index}"`} aria-label="Avoid ${name}">Avoid this exercise</button>`;
  return `<details class="exercise-options"><summary>Exercise options</summary>${alternativeControls}${avoidControl}</details>`;
 }

 function renderExcluded(data){
  const excluded=data.profile.excludedExercises;
  $('#workoutExcluded').classList.toggle('hidden',!excluded.length);
  const names=excluded.some(id=>id.startsWith('custom:'))?new Map([...data.sessions,...data.templates].flatMap(workout=>workout.entries.map(entry=>[exerciseKey(entry),exerciseName(entry)]))):null;
  $('#workoutExcludedList').innerHTML=excluded.map(id=>{
   const name=esc(getExercise(id)?.name||names?.get(id)||id.replace(/^custom:(reps|seconds):/,''));
   return `<div><span>${name}</span><button type="button" class="button" data-restore-exercise="${esc(id)}" aria-label="Allow ${name} again">Allow again</button></div>`;
  }).join('');
 }

 function saveExclusion(data,id){
  data.profile.excludedExercises=[...new Set([...data.profile.excludedExercises,id])];
  persist(data,'profile');
 }

 workspace.addEventListener('click',event=>{
  const avoid=event.target.closest('[data-avoid-exercise]'),restore=event.target.closest('[data-restore-exercise]');
  if(!avoid&&!restore)return;
  const data=current();
  try{
   if(avoid){
    const exercise=getExercise(avoid.dataset.avoidExercise);
    if(!exercise)return;
    saveExclusion(data,exercise.id);
    toast(`${exercise.name} excluded. Your plan has been updated.`);
    $('#workoutPlanTab').focus({preventScroll:true});
   }else{
    data.profile.excludedExercises=data.profile.excludedExercises.filter(id=>id!==restore.dataset.restoreExercise);
    persist(data,'profile');
    ($('#workoutExcludedList button')||$('#workoutFocus')).focus({preventScroll:true});
    toast('Exercise is available again when it matches your setup.');
   }
  }catch(error){toast(error.message);}
 });

 dialog.addEventListener('click',event=>{
  const button=event.target.closest('[data-avoid-draft]');
  if(!button||editorAccount!==key())return;
  readDraftFields();
  const index=Number(button.dataset.avoidDraft),entry=draft[index];
  if(!entry)return;
  const id=exerciseKey(entry),data=current(),name=exerciseName(entry),pattern=getExercise(entry.exerciseId)?.pattern||entry.pattern;
  try{saveExclusion(data,id);}catch(error){$('#workoutSessionError').textContent=error.message;return;}
  let replacement=null,replacementIndex=null;
  if(!editingId){
   const firstIndex=draft.findIndex(item=>exerciseKey(item)===id);
   const remaining=draft.filter(item=>exerciseKey(item)===id).flatMap(item=>item.sets).filter(set=>!set.effort).length;
   const existing=new Set(draft.map(exerciseKey));
   if(remaining)replacement=eligibleExercises(data.profile).find(exercise=>exercise.pattern===pattern&&!existing.has(exercise.id));
   draft=draft.flatMap(item=>{
    if(exerciseKey(item)!==id)return [item];
    const sets=item.sets.filter(set=>set.effort);
    return sets.length?[{...item,sets}]:[];
   });
   if(replacement){
    const sets=plannedSets(replacement.id,remaining,data.sessions,$('#workoutDate').value);
    replacementIndex=firstIndex;
    draft.splice(replacementIndex,0,{exerciseId:replacement.id,sets});
   }
  }
  populateExercisePicker(data.profile);
  renderDraft();
  const message=replacement?`${name} excluded. ${replacement.name} added for the remaining sets.`:`${name} excluded from future workouts.`;
  $('#workoutSessionFeedback').textContent=message;
  (dialog.querySelector(`[data-workout-entry="${replacementIndex}"] .workout-reps`)||$('#workoutSessionFeedback')).focus({preventScroll:true});
 });
 workspace.addEventListener('click',event=>{const button=event.target.closest('[data-prefer-exercise]');if(!button)return;const id=button.closest('details').querySelector('select').value,data=current();if(!eligibleExercises(data.profile).some(exercise=>exercise.id===id&&exercise.pattern===button.dataset.preferExercise))return;data.profile.preferredExercises[button.dataset.preferExercise]=id;try{persist(data,'profile');toast('Exercise choice saved for future workouts.');$('#workoutPlanTab').focus({preventScroll:true});}catch(error){toast(error.message);}});
 dialog.addEventListener('click',event=>{
  const button=event.target.closest('[data-swap-exercise]');
  if(!button||editorAccount!==key())return;
  readDraftFields();
  const index=Number(button.dataset.swapExercise),entry=draft[index],id=button.closest('details').querySelector('select').value;
  if(!entry)return;
  const data=current(),pattern=getExercise(entry.exerciseId)?.pattern||entry.pattern;
  const exercise=eligibleExercises(data.profile).find(item=>item.id===id&&item.pattern===pattern);
  if(!exercise||entry.sets.some(set=>set.effort)&&!confirm('Replace this exercise and clear its entered sets?'))return;
  draft[index]={exerciseId:id,sets:plannedSets(id,entry.sets.length,data.sessions,$('#workoutDate').value)};
  renderDraft();
  dialog.querySelector(`[data-workout-entry="${index}"] .workout-reps`)?.focus();
 });
 function renderPlan(data){
  const today=dayKey(new Date()),schedule=recommendSchedule(data.profile,data.sessions,today),done=data.sessions.filter(s=>s.date>=addDay(today,-6)&&s.date<=today),planned=schedule.filter(day=>day.type==='planned');
  $('#workoutPlanSummary').textContent=`${new Set(done.map(s=>s.date)).size} training days · ${planned.length} coming up`;
  const missing=[...new Set(schedule.filter(day=>day.type==='planned').flatMap(day=>day.workout.missing))];
  const warning=missing.length?`<p class="workout-alert">Your equipment or movement exclusions leave out ${esc(missing.map(x=>patterns[x]).join(', '))}. Adjust your setup if appropriate, or ask a qualified professional for alternatives.</p>`:'';
  const unmapped=data.profile.notes.trim()&&!inferredLimitations(data.profile.notes).length?'<p class="workout-alert">Your injury note is saved, but it did not map to an exercise filter. Select the movements or areas to avoid before following this plan.</p>':'';
  const limitations=effectiveLimitations(data.profile);
  const filterNote=limitations.length?`<p class="workout-filter-note">Filtered out movements involving: ${esc(limitations.map(id=>LIMITATIONS.find(x=>x.id===id)?.label.toLowerCase()).join(', '))}.</p>`:'';
  const next=planned[0],exerciseList=workout=>`<ul>${workout.exercises.map(item=>`<li><span>${esc(item.exercise.name)}</span><small>${item.sets} × ${esc(item.reps)} · target effort ${item.targetEffort}/10${item.reason?' · '+esc(item.reason):''}</small>${exerciseHelp(item.exercise)}${exerciseOptions({exerciseId:item.exercise.id},data.profile)}</li>`).join('')}</ul>`,startButton=day=>`<button type="button" class="primary" data-workout-start="${day.date}">${day.date===today?'Log this workout':'Use this workout today'}</button>`;
  const featured=next?`<section class="workout-next workout-day workout-day-planned"><div class="workout-day-head"><div><p class="eyebrow">NEXT WORKOUT</p><h3>${esc(dateLabel(next.date,today))}</h3></div><span class="workout-day-type">About ${data.profile.minutes} min</span></div>${next.workout.light?'<p class="workout-easy-note">Recent sets felt hard, so this plan starts lighter.</p>':''}${startButton(next)}${exerciseList(next.workout)}</section>`:'<p class="workout-filter-note">No strength sessions are planned in the next seven days. Review your schedule below or edit your setup.</p>';
  const expanded=new Set([...$('#workoutPlan').querySelectorAll('details[open][data-workout-day]')].map(item=>item.dataset.workoutDay));
  $('#workoutPlan').innerHTML=(filterNote||unmapped||warning?`<div class="workout-plan-notices">${filterNote}${unmapped}${warning}</div>`:'')+featured+'<div class="workout-week"><h3>Next seven days</h3>'+schedule.map(day=>{
   const name=esc(dateLabel(day.date,today));
   if(day.type==='done')return `<section class="workout-day workout-day-done"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">Completed</span></div>${day.sessions.map(s=>`<p>${esc(setSummary(s))}</p><button type="button" class="text-button" data-workout-edit="${esc(s.id)}">Review log</button>`).join('')}</section>`;
   if(day.type==='planned')return day.date===next?.date?`<section class="workout-day workout-day-planned workout-day-next"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">Up next</span></div><p>${day.workout.exercises.length} exercises · See workout above</p></section>`:`<details class="workout-day workout-day-planned" data-workout-day="${day.date}" ${expanded.has(day.date)?'open':''}><summary><strong>${name}</strong><span class="workout-day-type">Strength · ${day.workout.exercises.length} exercises</span></summary>${day.workout.light?'<p class="workout-easy-note">Recent sets felt hard, so this plan starts lighter.</p>':''}${exerciseList(day.workout)}${startButton(day)}</details>`;
   if(day.type==='limited')return `<section class="workout-day"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">Plan unavailable</span></div><p>${esc(day.reason)}</p></section>`;
   return `<section class="workout-day workout-day-rest"><div class="workout-day-head"><strong>${name}</strong><span class="workout-day-type">${day.type==='unavailable'?'Not available':'Recovery'}</span></div><p>${esc(day.reason||'Outside the days you selected.')}</p></section>`;
  }).join('')+'</div>';
 }

 function renderTrends(sessions){
  const select=$('#workoutTrendExercise'),selected=select.value;
  const entries=new Map(sessions.flatMap(session=>session.entries.map(entry=>[exerciseKey(entry),entry])));
  $('#workoutTrends').classList.toggle('hidden',!entries.size);
  select.innerHTML=[...entries].map(([key,entry])=>`<option value="${esc(key)}">${esc(exerciseName(entry))}${entry.measure==='seconds'?' (timed)':''}</option>`).join('');
  if(entries.has(selected))select.value=selected;
  const entry=entries.get(select.value),target=$('#workoutTrendTable');
  if(!entry){target.replaceChildren();return;}
  const history=exerciseHistory(sessions,select.value),today=dayKey(new Date());
  const trainingDays=history.filter(day=>day.date>=addDay(today,-29)&&day.date<=today).length;
  const timed=(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds';
  target.innerHTML=`<p class="muted">${trainingDays} training ${trainingDays===1?'day':'days'} in the past 30 days</p>
   <div class="workout-history-table"><table aria-label="Recent exercise trends"><thead><tr><th scope="col">Date</th><th scope="col">Sets</th><th scope="col">${timed?'Longest hold':'Most reps'}</th><th scope="col">Highest weight</th><th scope="col">Avg. effort</th></tr></thead><tbody>
   ${history.slice(0,8).map(day=>`<tr><th scope="row">${esc(fullDate(day.date))}</th><td>${day.count}</td><td>${day.reps}${timed?' sec':''}</td><td>${day.load?`${day.load} lb`:'—'}</td><td>${day.effort.toFixed(1)}/10</td></tr>`).join('')}
   </tbody></table></div>`;
 }
 $('#workoutTrendExercise').onchange=()=>renderTrends(current().sessions);

 function renderHistory(sessions){
  renderTrends(sessions);
  $('#workoutHistory').innerHTML=sessions.length?sessions.slice(0,historyLimit).map(session=>`<div class="workout-history-row"><div><strong>${esc(fullDate(session.date))}</strong><small>${esc(session.entries.map(entry=>entry.exerciseId==='custom'?entry.name:getExercise(entry.exerciseId)?.name).filter(Boolean).join(' · '))}</small><small>${esc(setSummary(session))}</small></div><button type="button" class="button" data-workout-edit="${esc(session.id)}">Edit</button></div>`).join('')+(sessions.length>historyLimit?'<button type="button" class="button" data-workout-more>Show earlier workouts</button>':''):'<p class="muted">No completed workouts yet. Log your first set to make the schedule respond to what you actually did.</p>';
 }

 function render(){const data=current(),accountChanged=profileAccount!==key();if(accountChanged){templateLibrary?.reset();sectionScroll.clear();workspace.scrollTop=0;profileDirty=false;historyLimit=12;setupOpen=false;section='plan';$('#workoutProfileStatus').textContent='';$('#workoutTrends').open=false;$('#workoutTrendExercise').value='';if(editorAccount&&editorAccount!==key())dialog.close();}$('#workoutStorage').textContent=state.shared?(state.homeSyncError?'Account sync needs attention':state.homePending?'Saved · waiting to sync':'Synced to your account'):'Saved on this device';if(accountChanged||!profileDirty)renderProfile(data.profile);renderExcluded(data);profileAccount=key();$('#workoutSetupSummary').textContent=savedProfile()?`${data.profile.days} days/week · ${data.profile.minutes} minutes · ${data.profile.equipment.length===1?'Bodyweight':data.profile.equipment.length+' equipment options'}`:'Choose your equipment and available days to begin.';renderPlan(data);renderHistory(data.sessions);templateLibrary?.render();showSection(section);}

 function readDraftFields(){
  for(const entryEl of dialog.querySelectorAll('[data-workout-entry]')){
   const entry=draft[Number(entryEl.dataset.workoutEntry)];if(!entry)continue;
   entry.sets=[...entryEl.querySelectorAll('[data-workout-set]')].map(row=>({reps:row.querySelector('.workout-reps').value,effort:row.querySelector('.workout-effort').value,load:row.querySelector('.workout-load').value}));
  }
 }

 function effortOptions(value=''){return '<option value="">Effort</option>'+Array.from({length:10},(_,i)=>{const n=i+1;return `<option value="${n}" ${String(value)===String(n)?'selected':''}>${n}/10 · ${effortLabel(n)}</option>`;}).join('');}

 function renderDraft(){
  const data=current();
  $('#workoutSessionExercises').innerHTML=draft.map((entry,index)=>{
   const exercise=getExercise(entry.exerciseId),name=exercise?.name||entry.name,cue=exercise?.cue||'Record the movement you completed.',timed=(exercise?.measure||entry.measure)==='seconds',measure=timed?'Seconds':'Reps';
   const id=exerciseKey(entry);
   const previous=data.sessions.find(session=>session.id!==editingId&&session.date<=$('#workoutDate').value&&session.entries.some(row=>exerciseKey(row)===id));
   const previousEntry=previous?.entries.find(row=>exerciseKey(row)===id);
   const prior=previousEntry?`<p class="workout-previous">Last logged ${esc(fullDate(previous.date))}: ${esc(previousEntry.sets.map(set=>`${set.reps} ${timed?'sec':'reps'}${set.load?' at '+set.load+' lb':''} · effort ${set.effort}/10`).join('; '))}</p>`:'';
   const progression=entry.progressionReason?`<p class="workout-progression-note">${esc(entry.progressionReason)}</p>`:'';
   return `<section class="workout-entry" data-workout-entry="${index}"><div class="workout-entry-head"><div><strong>${esc(name)}</strong><small>${esc(patterns[exercise?.pattern||entry.pattern]||'Movement')} · ${esc(cue)}</small></div><button type="button" class="icon" data-remove-exercise="${index}" aria-label="Remove ${esc(name)}">×</button></div>${exercise?exerciseHelp(exercise):''}${exerciseOptions(entry,data.profile,index)}${prior}${progression}<div class="workout-set-list">${entry.sets.map((set,setIndex)=>`<div class="workout-set" data-workout-set="${setIndex}"><span>Set ${setIndex+1}</span><label><span class="sr-only">${measure} for ${esc(name)} set ${setIndex+1}</span><input class="workout-reps" type="number" min="1" max="${timed?3600:200}" step="1" inputmode="numeric" placeholder="${measure}" value="${esc(String(set.reps??''))}"></label><label><span class="sr-only">Effort for ${esc(name)} set ${setIndex+1}</span><select class="workout-effort">${effortOptions(set.effort)}</select></label><label><span class="sr-only">Weight in pounds for ${esc(name)} set ${setIndex+1}</span><input class="workout-load" type="number" min="0" max="10000" step="any" inputmode="decimal" placeholder="lb optional" value="${esc(String(set.load??''))}"></label><button type="button" class="icon" data-remove-set="${index}:${setIndex}" aria-label="Remove set ${setIndex+1}">×</button></div>`).join('')}</div><button type="button" class="text-button" data-add-set="${index}">+ Add set</button></section>`;
  }).join('')||'<p class="muted workout-empty-draft">Add an exercise you completed, then enter each set.</p>';
 }
 $('#workoutDate').addEventListener('change',()=>{readDraftFields();renderDraft();});

 function populateExercisePicker(profile){
  const available=eligibleExercises(profile);
  $('#workoutAddExercise').innerHTML='<option value="">Choose an exercise…</option>'+available.map(e=>`<option value="${e.id}">${esc(e.name)} · ${esc(patterns[e.pattern])}</option>`).join('');
 }

 function openSession(date,session=null,fromPlan=false,template=null){
  const data=current(),plan=fromPlan?recommendWorkout(data.profile,data.sessions,date):null;
  const active=document.activeElement;returnFocus={element:active,id:active?.id,start:active?.dataset.workoutStart,edit:active?.dataset.workoutEdit,template:active?.closest("[data-template-id]")?.dataset.templateId};
  editingId=session?.id||null;editingOriginal=session;editorAccount=key();
  if(template){
   draft=template.entries.map(entry=>({...entry,sets:plannedSets(entry.exerciseId,entry.sets.length,data.sessions,date,entry.sets,{name:entry.name,measure:entry.measure})}));
  }else if(session){
   draft=session.entries.map(entry=>({...entry,sets:entry.sets.map(set=>({...set}))}));
  }else{
   draft=plan?.exercises.map(item=>({exerciseId:item.exercise.id,sets:plannedSets(item.exercise.id,item.sets,data.sessions,date,null,{progression:item.progression}),progressionReason:item.progression?.reason}))||[];
  }
  $('#workoutDialogTitle').textContent=template?template.name:session?'Edit completed workout':fromPlan?'Log this workout':'Log a workout';
  const today=dayKey(new Date());$('#workoutDate').max=today;$('#workoutDate').value=date>today?today:date;$('#workoutSessionError').textContent='';$('#workoutDelete').classList.toggle('hidden',!session);
  populateExercisePicker(data.profile);
  $('#workoutSessionFeedback').textContent='';
  $('#workoutRest').classList.toggle('hidden',!!session);
  $('#workoutCustomName').value='';$('#workoutCustomPattern').value='squat';$('#workoutSessionNotes').textContent=template?.notes||'';$('#workoutSessionNotes').classList.toggle('hidden',!template?.notes);
  renderDraft();dialog.showModal();
 }

 function readProfile(){
  const availableDays=[...$('#workoutAvailableDays').querySelectorAll('input:checked')].map(input=>Number(input.value));
  if(!availableDays.length)throw Error('Choose at least one day you can train.');
  return normalizeProfile({...current().profile,focus:$('#workoutFocus').value,days:Number($('#workoutDays').value),minutes:Number($('#workoutMinutes').value),equipment:[...$('#workoutEquipment').querySelectorAll('input:checked')].map(input=>input.value),availableDays,limitations:[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value),notes:$('#workoutNotes').value.trim()});
 }

 $('#workoutProfileForm').onsubmit=event=>{
  event.preventDefault();try{const data=current();if(profileDirty&&!settingsEqual(data.profile,profileBefore))throw Error('Your workout setup changed on another device. Cancel and reopen setup to review it.');data.profile=readProfile();persist(data,'profile');profileDirty=false;setupOpen=false;render();$('#workoutProfileStatus').textContent='Setup saved. The next 7 days have been recalculated.';$('#workoutEditSetup').focus();toast('Setup saved. Your plan is ready.');}catch(error){$('#workoutProfileStatus').textContent=error.message;}
 };
 const markProfileDirty=()=>{if(!profileDirty)profileBefore=current().profile;profileDirty=true;$('#workoutProfileStatus').textContent='Unsaved setup changes';};
 $('#workoutProfileForm').addEventListener('input',markProfileDirty);
 $('#workoutProfileForm').addEventListener('change',markProfileDirty);
 $('#workoutNotes').addEventListener('input',()=>showInferred($('#workoutNotes').value,[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value)));
 $('#workoutLimitations').addEventListener('change',()=>showInferred($('#workoutNotes').value,[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value)));
 $('#workoutLogToday').onclick=()=>openSession(dayKey(new Date()));
 workspace.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.workoutSection)showSection(button.dataset.workoutSection);if(button.hasAttribute('data-workout-more')){historyLimit+=12;renderHistory(current().sessions);}if(button.dataset.workoutStart)openSession(button.dataset.workoutStart,null,true);if(button.dataset.workoutEdit){const session=current().sessions.find(item=>item.id===button.dataset.workoutEdit);if(session)openSession(session.date,session);}});
 $('#workoutAddExerciseBtn').onclick=()=>{const id=$('#workoutAddExercise').value;if(!id)return;readDraftFields();draft.push({exerciseId:id,sets:plannedSets(id,2,current().sessions,$('#workoutDate').value)});$('#workoutAddExercise').value='';renderDraft();};
 $('#workoutAddCustomBtn').onclick=()=>{const name=$('#workoutCustomName').value.trim();if(!name){$('#workoutSessionError').textContent='Name the movement you completed.';return;}readDraftFields();draft.push({exerciseId:'custom',name,pattern:$('#workoutCustomPattern').value,sets:[{reps:'',effort:'',load:''}]});$('#workoutCustomName').value='';$('#workoutSessionError').textContent='';renderDraft();};
 dialog.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.addSet!==undefined){readDraftFields();const entry=draft[Number(button.dataset.addSet)];if(entry){const last=entry.sets.at(-1);entry.sets.push({reps:last?.reps??8,load:last?.load??'',effort:''});}renderDraft();}if(button.dataset.removeSet){readDraftFields();const [entry,set]=button.dataset.removeSet.split(':').map(Number);draft[entry]?.sets.splice(set,1);renderDraft();}if(button.dataset.removeExercise!==undefined){readDraftFields();draft.splice(Number(button.dataset.removeExercise),1);renderDraft();}});
 $('#workoutSessionForm').onsubmit=event=>{
  event.preventDefault();readDraftFields();const entries=[],date=$('#workoutDate').value;let error='';
  if(editorAccount!==key())error='Your account changed. Reopen this workout.';
  else if(!isDateKey(date)||date>dayKey(new Date()))error='Completed workouts need a valid date today or earlier.';
  for(const entry of draft){if(error)break;const sets=[],timed=(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds';for(const row of entry.sets){if(!String(row.effort).trim())continue;const reps=Number(row.reps),effort=Number(row.effort),load=row.load===''?0:Number(row.load);if(!row.reps||!row.effort||!Number.isInteger(reps)||reps<1||reps>(timed?3600:200)||!Number.isInteger(effort)||effort<1||effort>10||!Number.isFinite(load)||load<0||load>10000){error=`For each completed set, enter ${timed?'1–3,600 seconds':'1–200 reps'} and effort from 1–10. Weight is optional.`;break;}sets.push({reps,effort,load,...(timed?{unit:'seconds'}:{})});}if(error)break;if(sets.length)entries.push({...entry,sets});}
  if(!error&&!entries.length)error='Log at least one completed set before saving.';
  if(error){$('#workoutSessionError').textContent=error;return;}
  try{const data=current(),id=editingId||crypto.randomUUID();checkSessionOriginal(data);data.sessions=data.sessions.filter(session=>session.id!==editingId);data.sessions.push({id,date,recordedAt:new Date().toISOString(),entries});persist(data,'sessions');dialog.close();toast(editingId?'Workout updated':'Workout logged. Your schedule has changed.');}catch(error){$('#workoutSessionError').textContent=error.message;}
 };
 function checkSessionOriginal(data){
  if(editingId&&!settingsEqual(data.sessions.find(session=>session.id===editingId),editingOriginal)){
   throw Error('This workout log changed. Close and reopen it to review the latest version.');
  }
 }
 $('#workoutDelete').onclick=()=>{if(!editingId||editorAccount!==key()||!confirm('Delete this workout log?'))return;try{const data=current();checkSessionOriginal(data);data.sessions=data.sessions.filter(session=>session.id!==editingId);persist(data,'sessions');dialog.close();toast('Workout log deleted. Your schedule has changed.');}catch(error){$('#workoutSessionError').textContent=error.message;}};

 function openNext(){render();showSection('plan');if(!savedProfile()){profileCard.querySelector('h2').focus();return;}const data=current(),today=dayKey(new Date()),next=recommendSchedule(data.profile,data.sessions,today).find(day=>day.type==='planned');openSession(next?.date||today,null,!!next);}
 function quickAddActions(){
  const account=key();
  return current().templates.map(({id,name,entries})=>({
   type:'workout',title:name,detail:entries.length+(entries.length===1?' exercise':' exercises'),
   select:()=>{
    if(account!==key())throw Error('Your account changed. Open Quick Add again.');
    templateLibrary.start(id);
   }
  }));
 }
 templateLibrary=installWorkoutTemplates({workspace,getData:current,saveData:data=>persist(data,'templates'),startWorkout:template=>openSession(dayKey(new Date()),null,false,template),toast});
 $('#workoutLibraryPanel').setAttribute('role','tabpanel');$('#workoutLibraryPanel').setAttribute('aria-labelledby','workoutLibraryTab');
 return {render,openNext,quickAddActions,selectView:view=>showSection(['history','library'].includes(view)?view:'plan')};
}
