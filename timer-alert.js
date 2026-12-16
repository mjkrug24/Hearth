// A short, soft two-note chime and a vibration when a timer ends. Browsers only allow sound after
// the person interacts with the page, so prepareTimerAlert() runs on the click that starts a timer.
let context=null;

export function prepareTimerAlert(){
 try{
  const Context=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Context)return;
  context||=new Context();
  if(context.state==='suspended')context.resume().catch(()=>{/* stays silent; the vibration and text still show */});
 }catch{context=null;}
}

export function timerAlert(){
 try{navigator.vibrate?.([200,100,200]);}catch{/* vibration is optional */}
 if(!context)return;
 try{
  const now=context.currentTime;
  for(const [offset,frequency] of [[0,880],[0.22,1175]]){
   const tone=context.createOscillator(),gain=context.createGain();
   tone.type='sine';tone.frequency.value=frequency;
   gain.gain.setValueAtTime(0.0001,now+offset);
   gain.gain.exponentialRampToValueAtTime(0.25,now+offset+0.02);
   gain.gain.exponentialRampToValueAtTime(0.0001,now+offset+0.5);
   tone.connect(gain).connect(context.destination);
   tone.start(now+offset);tone.stop(now+offset+0.55);
  }
 }catch{/* sound is optional */}
}
