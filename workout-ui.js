import {escapeHTML as esc,isDateKey} from './calendar-model.js';
import {nextWorkoutTime} from './calendar-availability.js';
import {EQUIPMENT,LIMITATIONS,getExercise,dayKey,addDay,normalizeProfile,normalizeSessions,inferredLimitations,effectiveLimitations,eligibleExercises,recommendSchedule,recommendWorkout,recommendShortWorkout,plannedSets,exerciseKey,exerciseName,isCompletedWorkoutSet} from './workout-model.js';
import {exerciseDrawing} from './exercise-drawings.js';
import {normalizeTemplates,templateIssues} from './workout-templates-model.js';
import {settingsEqual} from './settings-merge.js';
import {installWorkoutTemplates} from './workout-templates.js';
import {workoutBoard,workoutFocusNames} from './workout-board.js';
import {installWorkoutProgress} from './workout-progress.js';

const $=selector=>document.querySelector(selector);
const weekdays=[{id:1,label:'Mon'},{id:2,label:'Tue'},{id:3,label:'Wed'},{id:4,label:'Thu'},{id:5,label:'Fri'},{id:6,label:'Sat'},{id:0,label:'Sun'}];
const patterns={squat:'Knee-dominant',hinge:'Hip-dominant',push:'Push',pull:'Pull',core:'Core'};
const effortLabel=effort=>effort>=9?'Very hard':effort>=7?'Hard':effort>=5?'Moderate':'Easy';

export function installWorkouts(ctx){
 const {state,read,write,toast,planningEvents,openEvent,focusReference,availableFocus}=ctx;
 const canSchedule=typeof planningEvents==='function'&&typeof openEvent==='function';
 const workspace=$('#workoutWorkspace');
 if(!workspace)return {render:()=>{},quickAddActions:()=>[]};
 const key=()=>`hearth-workouts-${state.homeAccount||'device'}`;
 const draftKey=()=>`hearth-workout-draft-${state.homeAccount||'device'}`;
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
 let availabilityRequest=null,shortWorkoutDate=null,sessionFocus=null,previewDay=null,planMarkup=null,planAccount=null;
 let activeDraft=null,storedDraft=null,focusedSet=null;
 const heading=workspace.querySelector('.workout-heading'),profileCard=workspace.querySelector('.workout-profile-card'),planCard=workspace.querySelector('.workout-plan-card'),historyCard=workspace.querySelector('.workout-history-card');
 heading.insertAdjacentHTML('afterend','<div class="workout-toolbar"><div class="section-tabs" role="tablist" aria-label="Workout sections"><button type="button" id="workoutPlanTab" role="tab" aria-controls="workoutPlanPanel" aria-selected="true" data-workout-section="plan">Today</button><button type="button" id="workoutLibraryTab" role="tab" aria-controls="workoutLibraryPanel" aria-selected="false" tabindex="-1" data-workout-section="library">Routines</button><button type="button" id="workoutHistoryTab" role="tab" aria-controls="workoutHistoryPanel" aria-selected="false" tabindex="-1" data-workout-section="history">Progress</button></div><button type="button" class="button" id="workoutEditSetup" aria-controls="workoutSetupPanel" aria-expanded="false">Edit setup</button></div>');
 profileCard.id='workoutSetupPanel';profileCard.querySelector('h2').tabIndex=-1;planCard.id='workoutPlanPanel';historyCard.id='workoutHistoryPanel';
 for(const [panel,tab] of [[planCard,'workoutPlanTab'],[historyCard,'workoutHistoryTab']]){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab);}
 $('#workoutDays').closest('.workout-profile-grid').insertAdjacentHTML('beforeend','<label>Workout focus<select id="workoutFocus"><option value="full">Full body</option><option value="upper">Upper body & core</option><option value="lower">Lower body & core</option><option value="core">Core</option></select></label>');
 const saveSetup=$('#workoutProfileForm button[type=submit]');saveSetup.insertAdjacentHTML('beforebegin','<div class="workout-setup-actions"></div>');saveSetup.previousElementSibling.append(saveSetup);saveSetup.insertAdjacentHTML('afterend','<button type="button" class="button" id="workoutCancelSetup">Cancel</button>');
 $('.workout-setup-actions').insertAdjacentHTML('beforebegin','<section id="workoutExcluded" class="hidden" aria-labelledby="workoutExcludedTitle"><h3 id="workoutExcludedTitle" tabindex="-1">Excluded exercises</h3><div id="workoutExcludedList"></div></section>');
 const progress=installWorkoutProgress({history:$('#workoutHistory'),getScope:key,focusReference,availableFocus});
 $('#workoutStorage').remove();heading.querySelector('div').insertAdjacentHTML('beforeend','<small id="workoutStorage" class="muted"></small>');
 const guidance=planCard.querySelector('.workout-guidance');guidance.insertAdjacentHTML('beforebegin','<details class="workout-guidance-details"><summary>Training guidance</summary></details>');guidance.previousElementSibling.append(guidance);
 const savedProfile=()=>{const stored=read(key(),{});return !!stored?.profile&&typeof stored.profile==='object'&&!Array.isArray(stored.profile);};
 $('.workout-toolbar').insertAdjacentHTML('afterend',`<section class="card workout-resume hidden" id="workoutResumeCard" aria-labelledby="workoutResumeTitle">
  <div><h2 id="workoutResumeTitle">Workout in progress</h2><p class="muted" id="workoutResumeSummary"></p></div>
  <button type="button" class="primary" id="workoutResume">Resume workout</button>
 </section>`);
 const sectionScroll=new Map();
 function showSection(next,{focus=false}={}){
  const changed=section!==next;if(changed)sectionScroll.set(section,workspace.scrollTop);section=next;
  workspace.querySelectorAll('[data-workout-section]').forEach(button=>{const selected=button.dataset.workoutSection===section;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;if(selected&&focus)button.focus();});
  const saved=savedProfile(),showSetup=section==='plan'&&(!saved||setupOpen);
  profileCard.classList.toggle('hidden',!showSetup);planCard.classList.toggle('hidden',section!=='plan'||!saved||showSetup);historyCard.classList.toggle('hidden',section!=='history');$('#workoutLibraryPanel')?.classList.toggle('hidden',section!=='library');
  $('#workoutEditSetup').classList.toggle('hidden',!saved);$('#workoutEditSetup').setAttribute('aria-expanded',String(showSetup));$('#workoutCancelSetup').classList.toggle('hidden',!saved);
  if(changed)workspace.scrollTop=sectionScroll.get(section)||0;
 }
 workspace.querySelector('.section-tabs').addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const sections=['plan','library','history'],index=sections.indexOf(section);showSection(event.key==='Home'?'plan':event.key==='End'?'history':sections[(index+(event.key==='ArrowRight'?1:2))%3],{focus:true});});
 $('#workoutEditSetup').onclick=()=>{setupOpen=true;showSection('plan');profileCard.querySelector('h2').focus();};
 $('#workoutCancelSetup').onclick=()=>{profileDirty=false;setupOpen=false;renderProfile(current().profile);$('#workoutProfileStatus').textContent='';showSection('plan');$('#workoutEditSetup').focus();};

 document.body.insertAdjacentHTML('beforeend',`<dialog id="workoutDialog" class="workout-dialog" aria-labelledby="workoutDialogTitle">
  <form id="workoutSessionForm" novalidate>
   <header class="workout-session-header">
    <div class="dialog-heading"><h2 id="workoutDialogTitle" tabindex="-1">Log workout</h2><button type="button" class="icon" data-close aria-label="Close workout">×</button></div>
    <div id="workoutMode" class="workout-mode hidden">
     <div class="workout-session-meter"><p id="workoutSetProgress" role="status" tabindex="-1"></p><progress id="workoutSetMeter" max="1" value="0" aria-label="Sets logged"></progress></div>
     <button type="button" class="button" id="workoutToggleMode">Log one set at a time</button>
    </div>
   </header>
   <div class="workout-session-body">
    <label class="workout-date-label">Workout date<input id="workoutDate" type="date" required></label>
    <p id="workoutSessionNotes" class="muted hidden"></p>
    <div id="workoutRest" class="workout-rest" role="group" aria-label="Rest timer">
     <div class="workout-rest-clock"><label for="workoutRestDuration">Rest</label><span id="workoutRestTime" role="timer" aria-label="Rest time remaining">1:30</span></div>
     <select id="workoutRestDuration" aria-label="Rest duration"><option value="60">1 min</option><option value="90" selected>1 min 30 s</option><option value="120">2 min</option><option value="180">3 min</option></select>
     <button type="button" class="button" id="workoutRestStart">Start rest</button>
     <button type="button" class="text-button hidden" id="workoutRestReset">Reset</button>
     <span id="workoutRestStatus" class="sr-only" role="status"></span>
    </div>
    <p id="workoutSessionFeedback" class="workout-session-feedback" role="status" tabindex="-1"></p>
    <div id="workoutSessionExercises"></div>
    <div id="workoutRateSet" class="workout-rate-set hidden">
     <div class="workout-set-actions"><button type="button" class="primary" id="workoutLogUnrated">Log set</button><button type="button" class="text-button" id="workoutSkipSet">Skip set</button></div>
     <fieldset><legend>Or log with effort</legend><div class="workout-effort-buttons">
      ${Array.from({length:10},(_,i)=>`<button type="button" class="button" data-rate-set="${i+1}" aria-label="Rate effort ${i+1} of 10">${i+1}</button>`).join('')}
     </div><div class="workout-effort-scale"><span>Easy</span><span>Maximum effort</span></div></fieldset>
     <p id="workoutNextSet" class="workout-next-set muted"></p>
    </div>
    <div class="workout-session-finished hidden" id="workoutSessionFinished"></div>
    <div class="workout-add-row"><select id="workoutAddExercise" aria-label="Choose another exercise"></select><button type="button" class="button" id="workoutAddExerciseBtn">Add exercise</button></div>
    <details class="workout-custom"><summary>Custom exercise</summary><div class="workout-custom-fields">
     <label>Movement name<input id="workoutCustomName" maxlength="80"></label>
     <label>Movement type<select id="workoutCustomPattern"><option value="squat">Knee-dominant</option><option value="hinge">Hip-dominant</option><option value="push">Push</option><option value="pull">Pull</option><option value="core">Core</option></select></label>
     <label>Measure<select id="workoutCustomMeasure"><option value="reps">Reps</option><option value="seconds">Seconds</option></select></label>
     <button type="button" class="button" id="workoutAddCustomBtn">Add movement</button>
    </div></details>
    <details class="workout-effort-help"><summary>How to rate effort</summary><p class="muted">An effort of 7 means you could do about three more reps. 10 means none. Stop if you lose form or feel pain.</p></details>
   </div>
   <footer class="workout-session-footer">
    <p id="workoutSessionError" class="error" role="alert"></p>
    <div class="dialog-actions"><button type="button" class="danger hidden" id="workoutDelete">Delete log</button><button type="button" class="text-button danger hidden" id="workoutDiscard">Discard draft</button><span class="dialog-spacer"></span><button type="button" class="button" data-close>Cancel</button><button type="submit" class="primary">Save completed sets</button></div>
   </footer>
  </form>
 </dialog>`);
 const dialog=$('#workoutDialog');
 const pauseButton=dialog.querySelector('.dialog-actions [data-close]');
 let restInterval=null,restDeadline=0,restRemaining=90;
 const restDuration=$('#workoutRestDuration'),restStart=$('#workoutRestStart'),restReset=$('#workoutRestReset');
 function updateRest(){
  const running=restInterval!==null;
  const full=restRemaining===Number(restDuration.value);
  const clock=$('#workoutRestTime'),time=`${Math.floor(restRemaining/60)}:${String(restRemaining%60).padStart(2,'0')}`;
  const action=running?'Pause rest':restRemaining>0&&!full?'Resume rest':'Start rest';
  if(clock.textContent!==time)clock.textContent=time;
  if(restStart.textContent!==action)restStart.textContent=action;
  $('#workoutRest').classList.toggle('rest-running',running);
  restReset.classList.toggle('hidden',full&&!running);
  restDuration.disabled=running;
 }
 function stopRest(){clearInterval(restInterval);restInterval=null;}
 function resetRest(){
  stopRest();
  restDeadline=0;
  restRemaining=Number(restDuration.value);
  $('#workoutRestStatus').textContent='';
  updateRest();
 }
 function updateRestClock(){
  restRemaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));
  if(!restRemaining){stopRest();$('#workoutRestStatus').textContent='Rest complete.';}
  updateRest();
 }
 function runRest(deadline){
  stopRest();
  $('#workoutRestStatus').textContent='';
  restDeadline=deadline;
  restInterval=setInterval(updateRestClock,250);
  updateRestClock();
 }
 restDuration.addEventListener('change',()=>{resetRest();saveDraft();});
 restReset.onclick=()=>{restStart.focus();resetRest();saveDraft();};
 restStart.onclick=()=>{
  if(restInterval!==null){
   restRemaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));
   stopRest();
   restDeadline=0;
  }else{
   if(!restRemaining)restRemaining=Number(restDuration.value);
   runRest(Date.now()+restRemaining*1000);
  }
  updateRest();
  saveDraft();
 };
 dialog.addEventListener('close',()=>{if(!dialog.open){restDuration.value='90';resetRest();activeDraft=null;storedDraft=null;}});
 dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>dialog.close());
 dialog.addEventListener('close',()=>{if(editorAccount!==key())return;const original=returnFocus?.element,replacement=returnFocus?.id?document.getElementById(returnFocus.id):returnFocus?.start?workspace.querySelector(`[data-workout-start="${returnFocus.start}"]`):returnFocus?.template?[...workspace.querySelectorAll('[data-template-id]')].find(card=>card.dataset.templateId===returnFocus.template)?.querySelector('[data-template-action=start]'):returnFocus?.edit?[...workspace.querySelectorAll('[data-workout-edit]')].find(button=>button.dataset.workoutEdit===returnFocus.edit):null;const target=original?.isConnected&&original.checkVisibility()?original:replacement?.checkVisibility()?replacement:$('#workoutLogToday');target?.focus({preventScroll:true});});

 function renderProfile(profile){
  $('#workoutFocus').value=profile.focus;$('#workoutDays').value=String(profile.days);$('#workoutMinutes').value=String(profile.minutes);$('#workoutNotes').value=profile.notes;
  $('#workoutEquipment').innerHTML='<legend>Equipment you can use</legend>'+EQUIPMENT.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.equipment.includes(item.id)?'checked':''} ${item.id==='bodyweight'?'disabled':''}>${item.label}</label>`).join('');
  $('#workoutAvailableDays').innerHTML='<legend>Days you can train</legend>'+weekdays.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.availableDays.includes(item.id)?'checked':''}>${item.label}</label>`).join('');
  $('#workoutLimitations').innerHTML='<legend>Movements to avoid</legend>'+LIMITATIONS.map(item=>`<label class="check"><input type="checkbox" value="${item.id}" ${profile.limitations.includes(item.id)?'checked':''}>${item.label}</label>`).join('');
  showInferred(profile.notes,profile.limitations);
 }

 function showInferred(notes){const inferred=inferredLimitations(notes),names=inferred.map(id=>LIMITATIONS.find(x=>x.id===id)?.label.toLowerCase());$('#workoutInferred').textContent=names.length?'Notes also exclude: '+names.join(', ')+'.':String(notes).trim()?'This note does not map to a movement exclusion. Choose areas or movements to avoid before using the plan.':'';}

 function exerciseHelp(exercise,planKey=''){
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
  const helpKey=planKey?` data-workout-help="${esc(planKey)}"`:'',videoKey=planKey?` data-workout-video="${esc(planKey)}"`:'',libraryKey=planKey?` data-workout-reference="${esc(planKey)}"`:'';
  return `<details class="exercise-help"><summary${helpKey}>How to do it / videos</summary>`+exerciseDrawing(exercise)+'<p>'+esc(setups[exercise.id]||descriptions[exercise.pattern])+'</p><p><strong>Technique:</strong> '+esc(exercise.cue)+'</p><p><strong>Equipment:</strong> '+esc(exercise.requires.map(id=>EQUIPMENT.find(item=>item.id===id)?.label).join(', '))+'</p><a href="'+esc(video)+'" target="_blank" rel="noopener noreferrer"'+videoKey+'>Find '+esc(exercise.name)+' demo videos</a><br><a href="https://www.acefitness.org/resources/everyone/exercise-library/" target="_blank" rel="noopener noreferrer"'+libraryKey+'>ACE exercise technique library</a></details>';
 }
 function exerciseOptions(entry,profile,index=null,planKey=''){
  const exercise=getExercise(entry.exerciseId),id=exerciseKey(entry),name=esc(exerciseName(entry)),pattern=exercise?.pattern||entry.pattern;
  const alternatives=eligibleExercises(profile).filter(item=>item.pattern===pattern&&item.id!==id);
  const keyAttribute=action=>planKey?` data-workout-${action}="${esc(planKey)}"`:'';
  const alternativeControls=alternatives.length?`<label>Alternative for ${name}<select${keyAttribute('alternative')} aria-label="Alternative for ${name}">${alternatives.map(item=>`<option value="${item.id}">${esc(item.name)}</option>`).join('')}</select></label><button type="button" class="button" ${index==null?`data-prefer-exercise="${pattern}"`:`data-swap-exercise="${index}"`}${keyAttribute('apply')}>${index==null?'Use in my plan':'Replace exercise'}</button>`:'<p class="muted">No other matching movements with your equipment and limitations.</p>';
  const avoidControl=profile.excludedExercises.includes(id)?'<p class="muted">Excluded from suggestions.</p>':`<button type="button" class="text-button" ${index==null?`data-avoid-exercise="${esc(id)}"`:`data-avoid-draft="${index}"`}${keyAttribute('avoid')} aria-label="Avoid ${name}">Avoid this exercise</button>`;
  return `<details class="exercise-options"><summary${keyAttribute('options')}>Exercise options</summary>${alternativeControls}${avoidControl}</details>`;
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
   const remaining=draft.filter(item=>exerciseKey(item)===id).flatMap(item=>item.sets).filter(set=>!isCompletedWorkoutSet(set)&&!set.skipped).length;
   const existing=new Set(draft.map(exerciseKey));
   if(remaining)replacement=eligibleExercises(data.profile).find(exercise=>exercise.pattern===pattern&&!existing.has(exercise.id));
   draft=draft.flatMap(item=>{
    if(exerciseKey(item)!==id)return [item];
    const sets=item.sets.filter(isCompletedWorkoutSet);
    return sets.length?[{...item,sets}]:[];
   });
   if(replacement){
    const sets=plannedSets(replacement.id,remaining,data.sessions,$('#workoutDate').value);
    replacementIndex=firstIndex;
    draft.splice(replacementIndex,0,{exerciseId:replacement.id,sets});
   }
  }
  populateExercisePicker(data.profile);
  updateDraft();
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
  if(!exercise||entry.sets.some(isCompletedWorkoutSet)&&!confirm('Replace this exercise and clear its entered sets?'))return;
  draft[index]={exerciseId:id,sets:plannedSets(id,entry.sets.length,data.sessions,$('#workoutDate').value)};
  updateDraft();
  dialog.querySelector(`[data-workout-entry="${index}"] .workout-reps`)?.focus();
 });
 function workoutVariant(data,date,workout){
  const focus=sessionFocus?.date===date?sessionFocus.focus:data.profile.focus;
  const profile={...data.profile,focus},full=focus===data.profile.focus?workout:recommendWorkout(profile,data.sessions,date);
  const shorter=recommendShortWorkout(profile,data.sessions,date,full);
  return shortWorkoutDate===date&&shorter?{...shorter,focus,short:true,shorter}:{minutes:profile.minutes,workout:full,focus,short:false,shorter};
 }

 function plannedWorkout(data,date,now=new Date()){
  const day=recommendSchedule(data.profile,data.sessions,dayKey(now)).find(day=>day.date===date&&day.type==='planned');
  return day?workoutVariant(data,date,day.workout):null;
 }

 function updateScheduleButtons(){
  for(const button of $('#workoutPlan').querySelectorAll('[data-workout-schedule]')){
   const pending=availabilityRequest?.account===key()&&availabilityRequest.date===button.dataset.workoutSchedule;
   const label=pending?'Checking calendar…':'Find calendar time';
   if(button.textContent!==label)button.textContent=label;
   if(pending)button.setAttribute('aria-disabled','true');
   else button.removeAttribute('aria-disabled');
  }
 }

 function updatePlanMarkup(markup){
  const account=key(),plan=$('#workoutPlan'),sameAccount=planAccount===account;
  if(sameAccount&&planMarkup===markup)return;
  const active=sameAccount&&plan.contains(document.activeElement)?focusReference(document.activeElement):null;
  const open=sameAccount?[...plan.querySelectorAll('details[open] > summary')].map(focusReference):[];
  const selections=sameAccount?[...plan.querySelectorAll('[data-workout-alternative]')].map(select=>({key:select.dataset.workoutAlternative,value:select.value})):[];
  const scroll=workspace.scrollTop;
  plan.innerHTML=markup;planMarkup=markup;planAccount=account;
  for(const reference of open){
   if(reference?.selector){
    const summary=plan.querySelector(reference.selector);
    if(summary)summary.parentElement.open=true;
   }
  }
  for(const {key,value} of selections){
   const select=plan.querySelector(`[data-workout-alternative="${CSS.escape(key)}"]`);
   if(select&&[...select.options].some(option=>option.value===value))select.value=value;
  }
  if(active)(availableFocus(active,plan)||$('#workoutPlanTab'))?.focus({preventScroll:true});
  workspace.scrollTop=scroll;
  updateScheduleButtons();
 }

 function renderPlan(data){
  const today=dayKey(new Date()),schedule=recommendSchedule(data.profile,data.sessions,today);
  const planned=schedule.filter(day=>day.type==='planned'),next=planned[0];
  const completed=data.sessions.filter(session=>session.date>=addDay(today,-6)&&session.date<=today);
  const trainingDays=new Set(completed.map(session=>session.date)).size;
  const summary=`${trainingDays} training days · ${planned.length} coming up`;
  if($('#workoutPlanSummary').textContent!==summary)$('#workoutPlanSummary').textContent=summary;
  const focusOptions=next?Object.keys(workoutFocusNames).filter(focus=>recommendWorkout({...data.profile,focus},[],next.date).exercises.length):[];
  if(sessionFocus?.date!==next?.date||sessionFocus&&!focusOptions.includes(sessionFocus.focus))sessionFocus=null;
  if(shortWorkoutDate!==next?.date)shortWorkoutDate=null;
  const variant=next?workoutVariant(data,next.date,next.workout):null;
  if(!variant?.shorter)shortWorkoutDate=null;
  const missing=variant?.workout.missing||[];
  const warning=missing.length?`<p class="workout-alert">No matching ${esc(missing.map(pattern=>patterns[pattern].toLowerCase()).join(', '))} exercises with your equipment and movement limits.</p>`:'';
  const unmapped=data.profile.notes.trim()&&!inferredLimitations(data.profile.notes).length?'<p class="workout-alert">Your injury note did not match a movement filter. Choose movements to avoid in Edit setup.</p>':'';
  const limitations=effectiveLimitations(data.profile).map(id=>LIMITATIONS.find(item=>item.id===id)?.label).filter(Boolean);
  const filters=limitations.length?`<details class="workout-limits-summary"><summary data-workout-limit-summary>Movement filters</summary><p class="muted">Filtered out movements involving ${esc(limitations.join(', ').toLowerCase())}.</p></details>`:'';
  const lastEntries=new Map();
  for(const session of data.sessions)for(const entry of session.entries){
   if(!lastEntries.has(entry.exerciseId))lastEntries.set(entry.exerciseId,entry);
  }
  const renderExercises=(workout,date)=>`<ul class="workout-movements">${workout.exercises.map(({exercise,sets,reps,targetEffort,reason})=>{
   const planKey=date+':'+exercise.id,previous=lastEntries.get(exercise.id)?.sets.at(-1);
   const last=previous?`Last set ${previous.reps} ${exercise.measure==='seconds'?'sec':'reps'}${previous.load>0?' · '+previous.load+' lb':''}`:'';
   return `<li><div class="workout-movement-name"><strong>${esc(exercise.name)}</strong><small>${sets} × ${esc(reps)} · effort ${esc(targetEffort)}/10</small>${last?`<small>${esc(last)}</small>`:''}${reason?`<small class="workout-movement-reason">${esc(reason)}</small>`:''}</div>
    <div class="workout-movement-actions">${exerciseHelp(exercise,planKey)}${exerciseOptions({exerciseId:exercise.id},data.profile,null,planKey)}</div></li>`;
  }).join('')}</ul>`;
  const selected=schedule.find(day=>day.date===previewDay)||schedule[0];
  const recovery=schedule.find(day=>day.extendedRecovery&&(!next||day.date<next.date));
  updatePlanMarkup(workoutBoard({today,schedule,selected,next,variant,focusOptions,shorter:variant?.shorter,canSchedule,trainingDays,target:data.profile.days,
   recent:data.sessions[0],templates:data.templates,notices:unmapped+warning+filters,recovery:recovery?.reason,renderExercises}));
 }

 async function scheduleWorkout(button){
  const date=button.dataset.workoutSchedule,account=key();
  if(!canSchedule||!isDateKey(date)||$('dialog[open]')||button.getAttribute('aria-disabled')==='true')return;
  const selected=plannedWorkout(current(),date);
  if(!selected)return toast('The workout plan changed. Choose a workout from the current plan.');
  const request={date,account,minutes:selected.minutes,short:selected.short,focus:selected.focus};
  availabilityRequest=request;
  const stillPlanning=()=>availabilityRequest===request&&account===key()&&state.app==='workouts'&&section==='plan'&&!$('dialog[open]');
  updateScheduleButtons();
  try{
   const events=await planningEvents(date,addDay(date,1));
   if(!stillPlanning())return;
   const now=new Date(),option=plannedWorkout(current(),date,now);
   if(!option||option.minutes!==request.minutes||option.short!==request.short||option.focus!==request.focus){
    return toast('The workout plan changed. Choose a workout from the current plan.');
   }
   const slot=nextWorkoutTime(events,date,request.minutes,now);
   if(!slot)return toast('No free time for this workout between 6 am and 9 pm. Try another day.');
   $('#workoutPlan').querySelector(`[data-workout-schedule="${CSS.escape(date)}"]`)?.focus({preventScroll:true});
   openEvent(null,date,slot.time,{title:'Workout',end:slot.end,endDate:date});
  }catch{if(stillPlanning())toast('Could not check calendar availability. Try again.');}
  finally{
   if(availabilityRequest===request){availabilityRequest=null;updateScheduleButtons();}
  }
 }

 function renderHistory(sessions){progress.render(sessions,historyLimit);}

 function render(){
  const data=current(),accountChanged=profileAccount!==key();
  if(accountChanged){
   templateLibrary?.reset();sectionScroll.clear();workspace.scrollTop=0;
   profileDirty=false;historyLimit=12;setupOpen=false;section='plan';
   shortWorkoutDate=null;sessionFocus=null;previewDay=null;availabilityRequest=null;
   $('#workoutProfileStatus').textContent='';$('#workoutTrends').open=false;$('#workoutTrendExercise').value='';
   if(editorAccount&&editorAccount!==key())dialog.close();
  }
  const status=state.shared?(state.homeSyncError?'Account sync needs attention':state.homePending?'Saved · waiting to sync':'Synced to your account'):'Saved on this device';
  if($('#workoutStorage').textContent!==status)$('#workoutStorage').textContent=status;
  if(accountChanged||!profileDirty)renderProfile(data.profile);
  renderExcluded(data);profileAccount=key();
  renderResume();renderPlan(data);renderHistory(data.sessions);templateLibrary?.render();showSection(section);
 }

 function loadDraft(){
  const saved=read(draftKey(),null);
  if(!saved?.id||!Array.isArray(saved.entries)||!saved.entries.every(entry=>entry?.exerciseId&&Array.isArray(entry.sets)&&entry.sets.every(set=>set&&typeof set==='object')))return null;
  return saved;
 }

 function renderResume(){
  const saved=loadDraft();
  $('#workoutResumeCard').classList.toggle('hidden',!saved?.entries.some(entry=>entry.sets.length));
  if(!saved)return;
  const count=saved.entries.flatMap(entry=>entry.sets).filter(isCompletedWorkoutSet).length;
  $('#workoutResumeSummary').textContent=`${saved.title} · ${count} ${count===1?'set':'sets'} logged`;
 }
 window.addEventListener('storage',event=>{if(event.key===draftKey())renderResume();});
 $('#workoutResume').onclick=()=>{const saved=loadDraft();if(saved)showSession(saved,null,saved);};

 function checkDraft(){
  if(editorAccount!==key())throw Error('Your account changed. Reopen this workout.');
  if(activeDraft&&storedDraft?.revision!==loadDraft()?.revision)throw Error('This workout changed in another tab. Close and resume the latest draft.');
 }

 function saveDraft(touched=false){
  if(!activeDraft||editorAccount!==key())return;
  if(touched)activeDraft.touched=true;
  try{
   checkDraft();
   if(!draft.some(entry=>entry.sets.length)){clearDraft();return;}
   const saved={...activeDraft,date:$('#workoutDate').value,entries:draft,revision:crypto.randomUUID(),
    rest:{duration:Number(restDuration.value),seconds:restRemaining,deadline:restDeadline}};
   if(write(draftKey(),saved)===false)throw Error('Could not save this workout draft on this device.');
   storedDraft=saved;
   renderResume();
  }catch(error){$('#workoutSessionError').textContent=error.message;}
 }

 function clearDraft(){
  if(storedDraft&&write(draftKey(),null)===false)throw Error('Could not remove this workout draft from this device.');
  storedDraft=null;
  renderResume();
 }

 function readDraftFields(){
  for(const entryEl of dialog.querySelectorAll('[data-workout-entry]')){
   const entry=draft[Number(entryEl.dataset.workoutEntry)];if(!entry)continue;
   entry.sets=[...entryEl.querySelectorAll('[data-workout-set]')].map((row,index)=>{
    const effort=row.querySelector('.workout-effort').value,previous=entry.sets[index];
    const set={reps:row.querySelector('.workout-reps').value,effort,load:row.querySelector('.workout-load').value};
    if(!effort&&isCompletedWorkoutSet(previous))set.completed=true;
    if(!effort&&previous?.skipped)set.skipped=true;
    return set;
   });
  }
 }

 function renderActiveSet(){
  const sets=draft.flatMap((entry,entryIndex)=>entry.sets.map((set,setIndex)=>({entry,entryIndex,set,setIndex})));
  const focused=!!activeDraft?.focused&&sets.length>0;
  const [nextSet,followingSet]=sets.filter(({set})=>!isCompletedWorkoutSet(set)&&!set.skipped);
  focusedSet=focused?nextSet:null;
  dialog.classList.toggle('workout-focused',focused);
  $('#workoutMode').classList.toggle('hidden',!sets.length);
  const toggle=$('#workoutToggleMode');
  toggle.classList.toggle('hidden',!activeDraft);toggle.textContent=focused?'Show all sets':'Log one set at a time';
  $('#workoutDate').disabled=focused;
  $('#workoutRest').classList.toggle('hidden',!activeDraft||!sets.length);
  $('#workoutRateSet').classList.toggle('hidden',!focusedSet);
  $('#workoutDiscard').classList.toggle('hidden',!activeDraft||!sets.length);
  pauseButton.textContent=activeDraft&&sets.length?'Save for later':'Cancel';
  const count=sets.filter(({set})=>isCompletedWorkoutSet(set)).length;
  const progress=focusedSet?`${count} of ${sets.length} sets logged · Set ${focusedSet.setIndex+1} of ${focusedSet.entry.sets.length}`:
   `${count} of ${sets.length} sets logged`;
  const status=$('#workoutSetProgress');
  if(status.textContent!==progress)status.textContent=progress;
  const meter=$('#workoutSetMeter');meter.max=sets.length||1;meter.value=count;
  const finished=$('#workoutSessionFinished');
  finished.classList.toggle('hidden',!focused||!!focusedSet);
  if(focused&&!focusedSet)finished.innerHTML=count?`<h3>Ready to finish</h3><p>${count} ${count===1?'set':'sets'} ready to save.</p>`:'<h3>No sets logged</h3><p>Open all sets to mark any you completed.</p>';
  $('#workoutNextSet').textContent=focusedSet&&followingSet?`Next · ${exerciseName(followingSet.entry)} · Set ${followingSet.setIndex+1}`:'';
  for(const entry of $('#workoutSessionExercises').querySelectorAll('[data-workout-entry]')){
   const index=Number(entry.dataset.workoutEntry),visible=index===focusedSet?.entryIndex;
   entry.classList.toggle('hidden',focused&&!visible);
   for(const row of entry.querySelectorAll('[data-workout-set]')){
    const setIndex=Number(row.dataset.workoutSet),hidden=focused&&(!visible||setIndex!==focusedSet?.setIndex);
    row.classList.toggle('hidden',hidden);
    for(const input of row.querySelectorAll('input,select'))input.disabled=hidden;
    updateSetStatus(row,draft[index],setIndex);
   }
  }
 }

 function updateSetStatus(row,entry,index){
  const set=entry.sets[index],logged=isCompletedWorkoutSet(set),label=row.querySelector('.workout-set-state');
  row.classList.toggle('workout-set-logged',logged);
  label.textContent=logged?'Logged':set.skipped?'Skipped':'';
  const toggle=row.querySelector('[data-toggle-set]');
  toggle.textContent=logged?'Undo':'Log set';
  toggle.setAttribute('aria-label',`${logged?'Undo log for':'Log'} set ${index+1} of ${exerciseName(entry)}`);
 }

 function completedSet(row,timed){
  const reps=Number(row.reps),load=Number(row.load),hasEffort=row.effort!=null&&String(row.effort).trim()!=='';
  if(!Number.isInteger(reps)||reps<1||reps>(timed?3600:200)||!isCompletedWorkoutSet(row)||!Number.isFinite(load)||load<0||load>10000){
   throw Error(`Enter ${timed?'1–3,600 seconds':'1–200 reps'} and check weight and effort. Weight and effort are optional.`);
  }
  return {reps,load,...(hasEffort?{effort:Number(row.effort)}:{completed:true}),...(timed?{unit:'seconds'}:{})};
 }

 $('#workoutToggleMode').onclick=()=>{
  if(!activeDraft)return;
  readDraftFields();activeDraft.focused=!activeDraft.focused;
  renderActiveSet();saveDraft();
 };
 function advanceSet(effort,skipped){
  if(!focusedSet)return;
  checkDraft();
  readDraftFields();
  const {entry,setIndex}=focusedSet,set=entry.sets[setIndex];
  if(!skipped){
   const timed=(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds';
   entry.sets[setIndex]=completedSet({...set,effort,completed:true},timed);
   runRest(Date.now()+Number(restDuration.value)*1000);
  }else set.skipped=true;
  $('#workoutSessionError').textContent='';
  renderDraft();saveDraft(true);
  dialog.scrollTop=0;
  $('#workoutSetProgress').focus({preventScroll:true});
 }

 $('#workoutRateSet').onclick=event=>{
  const button=event.target.closest('[data-rate-set],#workoutLogUnrated,#workoutSkipSet');
  if(!button)return;
  try{advanceSet(button.dataset.rateSet,button.id==='workoutSkipSet');}catch(error){$('#workoutSessionError').textContent=error.message;}
 };
 dialog.addEventListener('keydown',event=>{
  if(!focusedSet||event.key!=='Enter'||!event.target.matches('.workout-reps,.workout-load'))return;
  event.preventDefault();
  $('#workoutLogUnrated').focus();
 });

 function effortOptions(value=''){
  const recorded=Number(value),fraction=recorded>1&&recorded<10&&!Number.isInteger(recorded);
  const options=Array.from({length:10},(_,index)=>index+1);
  if(fraction)options.splice(Math.floor(recorded),0,recorded);
  return '<option value="">—</option>'+options.map(effort=>`<option value="${effort}" ${recorded===effort?'selected':''}>${effort}/10 · ${effortLabel(effort)}</option>`).join('');
 }

 function renderSet(set,{name,timed,index,setIndex,prior,exactPrior}){
  const measure=timed?'Seconds':'Reps',number=setIndex+1;
  const previousSet=prior?`${prior.reps} ${timed?'sec':'reps'}${prior.load?' at '+prior.load+' lb':''}${prior.effort?' · '+prior.effort+'/10 effort':''}`:'';
  const priorId=`workout-previous-${index}-${setIndex}`;
  return `<div class="workout-set" data-workout-set="${setIndex}">
   <span class="workout-set-number">Set ${number}<small class="workout-set-state"></small></span>
   <p id="${priorId}" class="workout-set-previous ${previousSet?setIndex===0?'workout-previous':'':'workout-set-previous-empty'}">${previousSet?`<span>${exactPrior?'Previous set':'Last logged set'}</span>${esc(previousSet)}`:'No previous set'}</p>
   <label class="workout-reps-field"><span>${measure}</span><input class="workout-reps" type="number" min="1" max="${timed?3600:200}" step="1" inputmode="numeric" aria-label="${measure} for ${esc(name)} set ${number}" aria-describedby="${priorId}" value="${esc(set.reps??'')}"></label>
   <label class="workout-load-field"><span>Weight (lb)</span><input class="workout-load" type="number" min="0" max="10000" step="any" inputmode="decimal" aria-label="Weight in pounds for ${esc(name)} set ${number}" value="${esc(set.load??'')}"></label>
   <label class="workout-effort-field"><span>Effort</span><select class="workout-effort" aria-label="Effort for ${esc(name)} set ${number}">${effortOptions(set.effort)}</select></label>
   <div class="workout-set-tools"><button type="button" class="button" data-toggle-set="${index}:${setIndex}">Log set</button><button type="button" class="icon" data-remove-set="${index}:${setIndex}" aria-label="Remove set ${number}">×</button></div>
  </div>`;
 }

 function renderDraft(){
  const data=current();
  $('#workoutSessionExercises').innerHTML=draft.map((entry,index)=>{
   const exercise=getExercise(entry.exerciseId),name=exerciseName(entry),timed=(exercise?.measure||entry.measure)==='seconds';
   const pattern=patterns[exercise?.pattern||entry.pattern]||'Movement',id=exerciseKey(entry);
   const previous=data.sessions.filter(session=>session.id!==editingId&&session.date<=$('#workoutDate').value).flatMap(session=>session.entries).find(row=>exerciseKey(row)===id);
   const progression=entry.progressionReason?`<p class="workout-progression-note">${esc(entry.progressionReason)}</p>`:'';
   const rows=entry.sets.map((set,setIndex)=>renderSet(set,{name,timed,index,setIndex,prior:previous?.sets[setIndex]||previous?.sets.at(-1),exactPrior:!!previous?.sets[setIndex]})).join('');
   return `<section class="workout-entry" data-workout-entry="${index}">
    <div class="workout-entry-head"><div><small>${esc(pattern)}</small><strong>${esc(name)}</strong></div><button type="button" class="icon" data-remove-exercise="${index}" aria-label="Remove ${esc(name)}">×</button></div>
    ${progression}<div class="workout-set-list">${rows}</div>
    <div class="workout-entry-options">${exercise?exerciseHelp(exercise):''}${exerciseOptions(entry,data.profile,index)}<button type="button" class="text-button" data-add-set="${index}">+ Add set</button></div>
   </section>`;
  }).join('')||'<p class="muted workout-empty-draft">Choose an exercise to start logging sets.</p>';
  renderActiveSet();
 }
 function updateDraft(){renderDraft();saveDraft(true);}
 $('#workoutDate').addEventListener('change',()=>{readDraftFields();updateDraft();});
 dialog.addEventListener('input',event=>{
  const input=event.target;
  if(!input.matches('.workout-reps,.workout-load,.workout-effort,#workoutDate'))return;
  const rating=input.matches('.workout-effort');
  const entry=rating?draft[Number(input.closest('[data-workout-entry]').dataset.workoutEntry)]:null;
  const wasLogged=rating&&isCompletedWorkoutSet(entry?.sets[Number(input.closest('[data-workout-set]').dataset.workoutSet)]);
  readDraftFields();
  if(rating){
   if(input.value&&!wasLogged&&activeDraft)runRest(Date.now()+Number(restDuration.value)*1000);
   renderActiveSet();
  }
  saveDraft(true);
 });

 function populateExercisePicker(profile){
  const available=eligibleExercises(profile);
  $('#workoutAddExercise').innerHTML='<option value="">Choose an exercise…</option>'+available.map(e=>`<option value="${e.id}">${esc(e.name)} · ${esc(patterns[e.pattern])}</option>`).join('');
 }

 function openSession(date,session=null,fromPlan=false,template=null){
  const data=current(),variant=fromPlan?workoutVariant(data,date,recommendWorkout(data.profile,data.sessions,date)):null;
  const previous=loadDraft(),source=template?`template:${template.id}`:fromPlan?`plan:${date}${variant.short?':short':''}`:'manual';
  if(!session&&previous&&(previous.source===source||previous.touched)){
   showSession(previous,null,previous);
   if(previous.source!==source)toast('Resumed your unfinished workout. Finish or discard it to start another.');
   return;
  }
  const entries=template?template.entries.map(entry=>({...entry,sets:plannedSets(entry.exerciseId,entry.sets.length,data.sessions,date,entry.sets,{name:entry.name,measure:entry.measure})})):
   session?session.entries:variant?.workout.exercises.map(item=>({exerciseId:item.exercise.id,sets:plannedSets(item.exercise.id,item.sets,data.sessions,date,null,{progression:item.progression}),progressionReason:item.progression?.reason}))||[];
  const title=template?template.name:session?'Edit completed workout':variant?.short?'Log short workout':fromPlan?'Log this workout':'Log a workout';
  const today=dayKey(new Date());
  showSession({id:crypto.randomUUID(),source,title,date:date>today?today:date,entries,notes:template?.notes||'',focused:entries.length>0&&matchMedia('(max-width: 700px)').matches},session,previous);
 }

 function showSession(record,session,previous){
  const active=document.activeElement;returnFocus={element:active,id:active?.id,start:active?.dataset.workoutStart,edit:active?.dataset.workoutEdit,template:active?.closest("[data-template-id]")?.dataset.templateId};
  editingId=session?.id||null;editingOriginal=session;editorAccount=key();
  activeDraft=session?null:{id:record.id,source:record.source,title:record.title,notes:record.notes,focused:record.focused,touched:record.touched};
  storedDraft=session?null:previous;
  draft=structuredClone(record.entries);
  $('#workoutDialogTitle').textContent=record.title;
  $('#workoutDate').max=dayKey(new Date());$('#workoutDate').value=record.date;$('#workoutSessionError').textContent='';$('#workoutDelete').classList.toggle('hidden',!session);
  populateExercisePicker(current().profile);
  $('#workoutSessionFeedback').textContent='';
  $('#workoutCustomName').value='';$('#workoutCustomPattern').value='squat';$('#workoutCustomMeasure').value='reps';$('#workoutSessionNotes').textContent=record.notes;$('#workoutSessionNotes').classList.toggle('hidden',!record.notes);
  restDuration.value=[60,90,120,180].includes(record.rest?.duration)?String(record.rest.duration):'90';
  resetRest();
  if(record.rest?.deadline>0)runRest(record.rest.deadline);
  else if(Number.isFinite(record.rest?.seconds)){restRemaining=record.rest.seconds;updateRest();}
  renderDraft();dialog.showModal();dialog.scrollTop=0;saveDraft();
 }

 function readProfile(){
  const availableDays=[...$('#workoutAvailableDays').querySelectorAll('input:checked')].map(input=>Number(input.value));
  if(!availableDays.length)throw Error('Choose at least one day you can train.');
  return normalizeProfile({...current().profile,focus:$('#workoutFocus').value,days:Number($('#workoutDays').value),minutes:Number($('#workoutMinutes').value),equipment:[...$('#workoutEquipment').querySelectorAll('input:checked')].map(input=>input.value),availableDays,limitations:[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value),notes:$('#workoutNotes').value.trim()});
 }

 $('#workoutProfileForm').onsubmit=event=>{
  event.preventDefault();try{const data=current();if(profileDirty&&!settingsEqual(data.profile,profileBefore))throw Error('Your workout setup changed on another device. Cancel and reopen setup to review it.');data.profile=readProfile();persist(data,'profile');profileDirty=false;setupOpen=false;render();$('#workoutProfileStatus').textContent='';$('#workoutEditSetup').focus();toast('Setup saved.');}catch(error){$('#workoutProfileStatus').textContent=error.message;}
 };
 const markProfileDirty=()=>{if(!profileDirty)profileBefore=current().profile;profileDirty=true;$('#workoutProfileStatus').textContent='Unsaved setup changes';};
 $('#workoutProfileForm').addEventListener('input',markProfileDirty);
 $('#workoutProfileForm').addEventListener('change',markProfileDirty);
 $('#workoutNotes').addEventListener('input',()=>showInferred($('#workoutNotes').value,[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value)));
 $('#workoutLimitations').addEventListener('change',()=>showInferred($('#workoutNotes').value,[...$('#workoutLimitations').querySelectorAll('input:checked')].map(input=>input.value)));
 $('#workoutLogToday').onclick=()=>openSession(dayKey(new Date()));
 function reuseWorkout(id,saveAsRoutine){
  const data=current(),session=data.sessions.find(item=>item.id===id);
  if(!session)return toast('This workout is no longer in your log.');
  const date=new Date(`${session.date}T12:00:00`).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  const entries=session.entries.map(entry=>({...entry,sets:entry.sets.map(({reps,load})=>({reps,load:load??''}))}));
  const template={id:`history-${session.id}`,name:`${date} workout`,entries};
  if(saveAsRoutine){templateLibrary.create({name:template.name,entries});return;}
  const [issue]=templateIssues(template,data.profile);
  if(issue)return toast(issue);
  openSession(dayKey(new Date()),null,false,template);
 }
 workspace.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  const action=button.dataset;
  if(action.workoutSection||action.workoutJump){const next=action.workoutSection||action.workoutJump;showSection(next,{focus:!!action.workoutJump});return;}
  if(button.hasAttribute('data-workout-more')){historyLimit+=12;renderHistory(current().sessions);return;}
  if(action.workoutStart){openSession(action.workoutStart,null,true);return;}
  if(action.workoutPreviewDay){previewDay=action.workoutPreviewDay;renderPlan(current());return;}
  if(action.workoutShort){
   const date=action.workoutShort;shortWorkoutDate=shortWorkoutDate===date?null:date;
   if(availabilityRequest?.date===date)availabilityRequest=null;
   renderPlan(current());return;
  }
  if(action.workoutSchedule){scheduleWorkout(button);return;}
  if(action.workoutRepeat||action.workoutSaveRoutine){reuseWorkout(action.workoutRepeat||action.workoutSaveRoutine,!!action.workoutSaveRoutine);return;}
  if(button.hasAttribute('data-workout-new-routine')){templateLibrary.create();return;}
  if(action.workoutStartRoutine){try{templateLibrary.start(action.workoutStartRoutine);}catch(error){toast(error.message);}return;}
  if(action.workoutEdit){const session=current().sessions.find(item=>item.id===action.workoutEdit);if(session)openSession(session.date,session);}
 });
 $('#workoutPlan').addEventListener('change',event=>{
  const date=event.target.dataset.workoutFocusOnce,focus=event.target.value;
  if(!date||!Object.hasOwn(workoutFocusNames,focus))return;
  const data=current();sessionFocus=focus===data.profile.focus?null:{date,focus};
  if(availabilityRequest?.date===date)availabilityRequest=null;
  renderPlan(data);
 });
 $('#workoutAddExerciseBtn').onclick=()=>{const id=$('#workoutAddExercise').value;if(!id)return;readDraftFields();draft.push({exerciseId:id,sets:plannedSets(id,2,current().sessions,$('#workoutDate').value)});$('#workoutAddExercise').value='';updateDraft();};
 $('#workoutAddCustomBtn').onclick=()=>{
  const name=$('#workoutCustomName').value.trim();
  if(!name){$('#workoutSessionError').textContent='Name the movement you completed.';return;}
  readDraftFields();
  draft.push({exerciseId:'custom',name,pattern:$('#workoutCustomPattern').value,measure:$('#workoutCustomMeasure').value,sets:[{reps:'',effort:'',load:''}]});
  $('#workoutCustomName').value='';$('#workoutSessionError').textContent='';updateDraft();
 };
 function toggleLoggedSet(button){
  checkDraft();readDraftFields();
  const [index,setIndex]=button.dataset.toggleSet.split(':').map(Number),entry=draft[index],set=entry?.sets[setIndex];
  if(!set)return;
  if(isCompletedWorkoutSet(set)){
   set.effort='';delete set.completed;
   button.closest('[data-workout-set]').querySelector('.workout-effort').value='';
  }else{
   const timed=(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds';
   entry.sets[setIndex]=completedSet({...set,completed:true},timed);
   if(activeDraft)runRest(Date.now()+Number(restDuration.value)*1000);
  }
  $('#workoutSessionError').textContent='';
  renderActiveSet();saveDraft(true);
 }
 dialog.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  if(button.dataset.toggleSet){
   try{toggleLoggedSet(button);}catch(error){$('#workoutSessionError').textContent=error.message;}
   return;
  }
  if(button.dataset.addSet!==undefined){
   readDraftFields();const entry=draft[Number(button.dataset.addSet)];
   if(entry){const last=entry.sets.at(-1);entry.sets.push({reps:last?.reps??8,load:last?.load??'',effort:''});}
   updateDraft();
  }
  if(button.dataset.removeSet){readDraftFields();const [entry,set]=button.dataset.removeSet.split(':').map(Number);draft[entry]?.sets.splice(set,1);updateDraft();}
  if(button.dataset.removeExercise!==undefined){readDraftFields();draft.splice(Number(button.dataset.removeExercise),1);updateDraft();}
 });
 $('#workoutSessionForm').onsubmit=event=>{
  event.preventDefault();readDraftFields();
  try{
   checkDraft();
   const date=$('#workoutDate').value;
   if(!isDateKey(date)||date>dayKey(new Date()))throw Error('Completed workouts need a valid date today or earlier.');
   const entries=draft.flatMap(entry=>{
    const timed=(getExercise(entry.exerciseId)?.measure||entry.measure)==='seconds';
    const sets=entry.sets.filter(isCompletedWorkoutSet).map(row=>completedSet(row,timed));
    return sets.length?[{...entry,sets}]:[];
   });
   if(!entries.length)throw Error('Log at least one completed set before saving.');
   const data=current(),id=editingId||activeDraft.id;
   checkSessionOriginal(data);
   data.sessions=data.sessions.filter(session=>session.id!==id);
   data.sessions.push({id,date,recordedAt:new Date().toISOString(),entries});
   persist(data,'sessions');clearDraft();dialog.close();
   toast(editingId?'Workout updated.':'Workout logged.');
  }catch(error){
   if(activeDraft?.focused){activeDraft.focused=false;renderActiveSet();}
   $('#workoutSessionError').textContent=error.message;
  }
 };
 $('#workoutDiscard').onclick=()=>{
  try{
   checkDraft();
   if(!confirm('Discard this unfinished workout?'))return;
   clearDraft();dialog.close();toast('Workout draft discarded.');
  }catch(error){$('#workoutSessionError').textContent=error.message;}
 };
 function checkSessionOriginal(data){
  if(editingId&&!settingsEqual(data.sessions.find(session=>session.id===editingId),editingOriginal)){
   throw Error('This workout log changed. Close and reopen it to review the latest version.');
  }
 }
 $('#workoutDelete').onclick=()=>{if(!editingId||editorAccount!==key()||!confirm('Delete this workout log?'))return;try{const data=current();checkSessionOriginal(data);data.sessions=data.sessions.filter(session=>session.id!==editingId);persist(data,'sessions');dialog.close();toast('Workout log deleted.');}catch(error){$('#workoutSessionError').textContent=error.message;}};

 function openNext(){render();showSection('plan');if(loadDraft()){$('#workoutResume').click();return;}if(!savedProfile()){profileCard.querySelector('h2').focus();return;}const data=current(),today=dayKey(new Date()),next=recommendSchedule(data.profile,data.sessions,today).find(day=>day.type==='planned');openSession(next?.date||today,null,!!next);}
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
