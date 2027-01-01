import {prepareTimerAlert,timerAlert} from './timer-alert.js';
import {escapeHTML as esc,parseDay} from './calendar-model.js';
import {installScreenWake} from './screen-wake.js';
import {ingredientLine} from './household-model.js';
import {clockText,durationText,stepTimes} from './step-times.js';

// A step's text with each time in it ready to tap.
function stepHTML(step,number){
 let html='',from=0;
 for(const {start,end,text,seconds} of stepTimes(step)){
  html+=esc(step.slice(from,start))+`<button type="button" class="step-time" data-step-time="${seconds}" data-step="${number}" title="Start a ${durationText(seconds)} timer">${esc(text)}</button>`;from=end;
 }
 return html+esc(step.slice(from));
}
export function installCookingMode(){
 const $=s=>document.querySelector(s);let deadline=0,timer=null,finish=null,asked=null;
 // While a timer runs it stays pinned at the top of the dialog, so a later step can still see the countdown.
 const running=on=>$('#cookingDialog .cooking-timer').classList.toggle('running',on);
 installScreenWake({dialog:$('#cookingDialog'),checkbox:$('#cookingWake'),status:$('#wakeStatus')});
 const mark=button=>{for(const time of document.querySelectorAll('#cookingSteps .step-time'))time.classList.toggle('on',time===button);};
 const left=()=>Math.max(0,Math.ceil((deadline-Date.now())/1000));
 const tick=()=>{const seconds=deadline?left():0;$('#timerDisplay').textContent=clockText(seconds);if(!seconds&&deadline){deadline=0;clearInterval(timer);$('#timerStatus').textContent='Timer finished.';running(false);mark(null);timerAlert();}};
 function start(seconds,status='Timer running',button=null){prepareTimerAlert();asked=null;deadline=Date.now()+seconds*1000;clearInterval(timer);timer=setInterval(tick,250);$('#timerStatus').textContent=status;running(true);mark(button);tick();}
 $('#startTimer').onclick=()=>{const minutes=Number($('#timerMinutes').value);if(!Number.isFinite(minutes)||minutes<1||minutes>1440)return;start(Math.round(minutes*60));};
 $('#stopTimer').onclick=()=>{deadline=0;asked=null;clearInterval(timer);tick();$('#timerStatus').textContent='';running(false);mark(null);};
 // A time in a step sets the timer. There is one timer, so taking over from a running one takes a second tap.
 $('#cookingSteps').onclick=event=>{
  const button=event.target.closest('.step-time');if(!button)return;event.preventDefault();
  const seconds=Number(button.dataset.stepTime),name=durationText(seconds);
  if(deadline&&asked!==button){asked=button;$('#timerStatus').textContent=`${clockText(left())} still to go. Tap ${button.textContent} again to start ${name} instead.`;return;}
  if(seconds>=60)$('#timerMinutes').value=String(Math.round(seconds/60));
  start(seconds,`Step ${button.dataset.step}: ${name}`,button);
 };
 $('#cookingDialog').addEventListener('close',()=>{$('#stopTimer').click();});
 $('#cookingSteps').onchange=()=>{$('#cookingProgress').textContent=$('#cookingSteps').querySelectorAll('input:checked').length+' of '+$('#cookingSteps').children.length+' steps complete';};
 $('#finishCooking').onclick=()=>{$('#cookingDialog').close();finish?.();};
 // Meal prep: how to split the batch once it's cooked.
 const servingText=count=>count+' '+(count===1?'serving':'servings');
 const dayName=(day,options={weekday:'short',month:'short',day:'numeric'})=>parseDay(day).toLocaleDateString(undefined,options);
 function renderPortions(plan){
  const section=$('#cookingPortions');section.hidden=!plan;if(!plan)return;
  const frozen=plan.portions.filter(row=>row.freeze).length,count=plan.portions.length;
  section.innerHTML='<h3>Portioning</h3><p>'+(plan.keep>0?esc(`Keep ${servingText(plan.keep)} for ${dayName(plan.cookDay,{weekday:'long'})} ${plan.cookSlot}, then pack `):'Pack ')+esc(`${count} ${count===1?'container':'containers'}.${frozen?` Freeze ${frozen===count?(count===1?'it':'them all'):frozen===1?'the last one':`the last ${frozen}`}.`:''}`)+'</p>'+
   '<ul>'+plan.portions.map(row=>`<li><span><strong>${esc(dayName(row.due))}</strong> ${esc(row.slot)} · ${esc(servingText(row.servings))}</span><span class="cooking-portion-store${row.freeze?' freezer':''}">${row.freeze?'Freezer':'Fridge'}</span></li>`).join('')+'</ul>';
 }
 return {open(recipe,servings,onFinish,portions=null){finish=onFinish;renderPortions(portions);$('#cookingTitle').textContent=recipe.name;// The scaling note only matters when the servings differ from the recipe's.
  const count=n=>n+' '+(Number(n)===1?'serving':'servings');
  $('#cookingScale').textContent=Number(servings)===Number(recipe.servings)?count(servings)+'.':count(servings)+'. Ingredient amounts are scaled; the method describes the original '+count(recipe.servings)+'.';$('#cookingIngredients').innerHTML=recipe.portions.map(p=>`<label class="cooking-check"><input type="checkbox"><span>${esc(ingredientLine(p.amount*servings/recipe.servings,p.unit,p.name))}</span></label>`).join('');$('#cookingSteps').innerHTML=recipe.steps.map((step,i)=>`<div class="cooking-step"><label class="cooking-check"><input type="checkbox"><span><strong>Step ${i+1}</strong>${stepHTML(step,i+1)}</span></label></div>`).join('');$('#cookingSteps').onchange();$('#finishCooking').textContent=onFinish?'Review pantry usage':'Finish cooking';$('#wakeStatus').textContent='';$('#cookingDialog').showModal();}};
}
