import {prepareTimerAlert,timerAlert} from './timer-alert.js';
import {escapeHTML as esc} from './calendar-model.js';
export function installCookingMode(){
 const $=s=>document.querySelector(s);let wake=null,deadline=0,timer=null,finish=null;
 async function requestWake(){if(!$('#cookingWake').checked||document.hidden)return;try{wake=await navigator.wakeLock.request('screen');$('#wakeStatus').textContent='Screen will stay awake while Hearth is visible.';wake.addEventListener('release',()=>{wake=null;$('#wakeStatus').textContent='Screen lock released.';});}catch{$('#cookingWake').checked=false;$('#wakeStatus').textContent='Keeping the screen awake is unavailable on this device.';}}
 $('#cookingWake').onchange=()=>{$('#cookingWake').checked?requestWake():wake?.release();};
 document.addEventListener('visibilitychange',()=>{if($('#cookingDialog').open)requestWake();});
 const tick=()=>{const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));$('#timerDisplay').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');if(!seconds&&deadline){deadline=0;clearInterval(timer);$('#timerStatus').textContent='Timer finished.';timerAlert();}};
 $('#startTimer').onclick=()=>{const minutes=Number($('#timerMinutes').value);if(!Number.isFinite(minutes)||minutes<1||minutes>240)return;prepareTimerAlert();deadline=Date.now()+minutes*60000;clearInterval(timer);timer=setInterval(tick,250);$('#timerStatus').textContent='Timer running';tick();};
 $('#stopTimer').onclick=()=>{deadline=0;clearInterval(timer);tick();$('#timerStatus').textContent='';};
 $('#cookingDialog').addEventListener('close',()=>{wake?.release();$('#cookingWake').checked=false;$('#stopTimer').click();});
 $('#cookingSteps').onchange=()=>{$('#cookingProgress').textContent=$('#cookingSteps').querySelectorAll('input:checked').length+' of '+$('#cookingSteps').children.length+' steps complete';};
 $('#finishCooking').onclick=()=>{$('#cookingDialog').close();finish?.();};
 return {open(recipe,servings,onFinish){finish=onFinish;$('#cookingTitle').textContent=recipe.name;$('#cookingScale').textContent=servings+' servings. Ingredient amounts are scaled; method describes the original '+recipe.servings+' servings.';$('#cookingIngredients').innerHTML=recipe.portions.map(p=>`<label class="cooking-check"><input type="checkbox"><span>${Math.round(p.amount*servings/recipe.servings*100)/100} ${esc(p.unit)} ${esc(p.name)}</span></label>`).join('');$('#cookingSteps').innerHTML=recipe.steps.map((step,i)=>`<label class="cooking-check"><input type="checkbox"><span><strong>Step ${i+1}</strong>${esc(step)}</span></label>`).join('');$('#cookingSteps').onchange();$('#finishCooking').textContent=onFinish?'Review pantry usage':'Finish cooking';$('#wakeStatus').textContent='';$('#cookingDialog').showModal();}};
}
