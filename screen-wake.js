// Keeps the screen on while a dialog is open and its box is ticked. The browser drops the lock
// whenever the page is hidden, so it is asked for again when the page is visible.
export function installScreenWake({dialog,checkbox,status}){
 let wake=null;
 const say=text=>{status.textContent=text;};
 async function request(){
  if(!checkbox.checked||document.hidden||!dialog.open||wake)return;
  try{
   wake=await navigator.wakeLock.request('screen');
   say('Screen will stay awake while Hearth is visible.');
   wake.addEventListener('release',()=>{wake=null;if(checkbox.checked&&dialog.open)say('Screen lock released.');});
  }catch{checkbox.checked=false;say('Keeping the screen awake is unavailable on this device.');}
 }
 checkbox.addEventListener('change',()=>{if(checkbox.checked)request();else{wake?.release();say('');}});
 document.addEventListener('visibilitychange',()=>{if(dialog.open)request();});
 dialog.addEventListener('close',()=>{wake?.release();wake=null;checkbox.checked=false;say('');});
}
