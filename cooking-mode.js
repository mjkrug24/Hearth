import {prepareTimerAlert,timerAlert} from './timer-alert.js';
import {escapeHTML as esc,parseDay} from './calendar-model.js';
import {installScreenWake} from './screen-wake.js';
import {ingredientLine} from './household-model.js';
export function installCookingMode(){
 const $=s=>document.querySelector(s);let deadline=0,timer=null,finish=null;
 installScreenWake({dialog:$('#cookingDialog'),checkbox:$('#cookingWake'),status:$('#wakeStatus')});
 const tick=()=>{const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));$('#timerDisplay').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');if(!seconds&&deadline){deadline=0;clearInterval(timer);$('#timerStatus').textContent='Timer finished.';timerAlert();}};
 $('#startTimer').onclick=()=>{const minutes=Number($('#timerMinutes').value);if(!Number.isFinite(minutes)||minutes<1||minutes>240)return;prepareTimerAlert();deadline=Date.now()+minutes*60000;clearInterval(timer);timer=setInterval(tick,250);$('#timerStatus').textContent='Timer running';tick();};
 $('#stopTimer').onclick=()=>{deadline=0;clearInterval(timer);tick();$('#timerStatus').textContent='';};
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
 return {open(recipe,servings,onFinish,portions=null){finish=onFinish;renderPortions(portions);$('#cookingTitle').textContent=recipe.name;$('#cookingScale').textContent=servings+' servings. Ingredient amounts are scaled; method describes the original '+recipe.servings+' servings.';$('#cookingIngredients').innerHTML=recipe.portions.map(p=>`<label class="cooking-check"><input type="checkbox"><span>${esc(ingredientLine(p.amount*servings/recipe.servings,p.unit,p.name))}</span></label>`).join('');$('#cookingSteps').innerHTML=recipe.steps.map((step,i)=>`<label class="cooking-check"><input type="checkbox"><span><strong>Step ${i+1}</strong>${esc(step)}</span></label>`).join('');$('#cookingSteps').onchange();$('#finishCooking').textContent=onFinish?'Review pantry usage':'Finish cooking';$('#wakeStatus').textContent='';$('#cookingDialog').showModal();}};
}
