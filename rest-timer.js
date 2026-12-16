// The rest countdown in the workout dialog. onChange runs after any change the
// person makes (start, pause, reset, new duration) so the workout draft can be saved.
import {prepareTimerAlert,timerAlert} from './timer-alert.js';
const DURATIONS=[60,90,120,180],DEFAULT=90;
export function createRestTimer({onChange=()=>{}}={}){
 const $=selector=>document.querySelector(selector);
 const duration=$('#workoutRestDuration'),startButton=$('#workoutRestStart'),resetButton=$('#workoutRestReset');
 let interval=null,deadline=0,remaining=DEFAULT;
 const full=()=>Number(duration.value);
 function update(){
  const running=interval!==null,atFull=remaining===full();
  const clock=$('#workoutRestTime'),time=`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
  const action=running?'Pause rest':remaining>0&&!atFull?'Resume rest':'Start rest';
  if(clock.textContent!==time)clock.textContent=time;
  if(startButton.textContent!==action)startButton.textContent=action;
  $('#workoutRest').classList.toggle('rest-running',running);
  resetButton.classList.toggle('hidden',atFull&&!running);
  duration.disabled=running;
 }
 function stop(){clearInterval(interval);interval=null;}
 function reset(){stop();deadline=0;remaining=full();$('#workoutRestStatus').textContent='';update();}
 function tick(){
  remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
  if(!remaining){stop();$('#workoutRestStatus').textContent='Rest complete.';timerAlert();}
  update();
 }
 function run(until){stop();$('#workoutRestStatus').textContent='';deadline=until;interval=setInterval(tick,250);tick();}
 duration.addEventListener('change',()=>{reset();onChange();});
 resetButton.onclick=()=>{startButton.focus();reset();onChange();};
 startButton.onclick=()=>{
  if(interval!==null){remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));stop();deadline=0;}
  else{prepareTimerAlert();if(!remaining)remaining=full();run(Date.now()+remaining*1000);}
  update();onChange();
 };
 return {
  // Start a full rest after a logged set.
  start(){prepareTimerAlert();run(Date.now()+full()*1000);},
  // What a saved draft needs to bring the countdown back.
  snapshot(){return {duration:full(),seconds:remaining,deadline};},
  // Restore a saved countdown, or the default when rest is missing.
  restore(rest){
   duration.value=String(DURATIONS.includes(rest?.duration)?rest.duration:DEFAULT);reset();
   if(rest?.deadline>0)run(rest.deadline);
   else if(Number.isFinite(rest?.seconds)){remaining=rest.seconds;update();}
  },
 };
}
