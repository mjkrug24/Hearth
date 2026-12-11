import {nutritionFromLabelText} from './nutrition-label.js';
import {createBarcodeReader,frameCanvas,readBarcodePhoto,readBarcodeVideo} from './barcode-scanner.js';

const libraries=new Map();
let stopActiveCamera=null;
function loadLibrary(name,path){
 if(globalThis[name])return Promise.resolve(globalThis[name]);
 if(!libraries.has(name))libraries.set(name,new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=path;
  script.onload=()=>globalThis[name]?resolve(globalThis[name]):reject(Error('Could not load image reading.'));
  script.onerror=()=>{script.remove();reject(Error('Could not load image reading. Check your connection and try again.'));};
  document.head.append(script);
 }).catch(error=>{libraries.delete(name);throw error;}));
 return libraries.get(name);
}

async function loadPhoto(file){
 if(file.size>25_000_000)throw Error('Choose a picture under 25 MB.');
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;
  await image.decode().catch(()=>{throw Error('Could not open this photo. Try a JPEG or PNG.');});
  return image;
 }finally{URL.revokeObjectURL(url);}
}

async function lookupBarcode(value,signal){
 const code=String(value).replace(/[\s-]/g,'');
 if(!/^(?:\d{8}|\d{12,14})$/.test(code))throw Error('Enter the digits printed below the barcode.');
 let response;
 try{response=await fetch('/api/food-lookup?barcode='+code,{signal,cache:'no-store'});}
 catch(error){if(signal.aborted)throw error;throw Error('Barcode lookup needs an internet connection. You can still enter the label values.');}
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||'Could not look up this barcode.');
 return result;
}

async function recognizeLabel(file,signal){
 const image=await loadPhoto(file),canvas=frameCanvas(image,document.createElement('canvas'),2600);
 const library=await loadLibrary('Tesseract','/vendor/food/tesseract.min.js');
 if(signal.aborted)throw signal.reason;
 const base=location.origin+'/vendor/food';
 const worker=await library.createWorker('eng',1,{workerPath:base+'/worker.min.js',corePath:base,langPath:base,workerBlobURL:false});
 if(signal.aborted){await worker.terminate();throw signal.reason;}
 let stop;
 const cancelled=new Promise((_,reject)=>{stop=()=>reject(signal.reason);});
 signal.addEventListener('abort',stop,{once:true});
 try{
  const {data}=await Promise.race([worker.recognize(canvas),cancelled]);
  return nutritionFromLabelText(data.text);
 }finally{signal.removeEventListener('abort',stop);await worker.terminate();}
}

export function installNutritionCapture(host,{onResult,isCurrent=()=>true}){
 host.innerHTML=`<div class="nutrition-capture-actions">
  <label class="button nutrition-photo">Photo of nutrition label<input class="sr-only" type="file" accept="image/*" data-label-photo></label>
  <button class="button" type="button" data-barcode-camera>Scan barcode</button>
  <label class="button nutrition-photo barcode-photo">Use a barcode photo<input type="file" accept="image/*" aria-label="Use a barcode photo" data-barcode-photo></label>
 </div><div class="barcode-camera" data-barcode-view hidden>
  <div class="barcode-camera-frame"><video muted autoplay playsinline aria-label="Barcode camera preview"></video><div class="barcode-camera-guide" aria-hidden="true"></div></div>
  <button type="button" class="button" data-barcode-stop>Stop camera</button>
 </div><p class="muted nutrition-capture-status" role="status" data-nutrition-status></p>
 <div class="nutrition-barcode">
  <label>Barcode digits<input type="text" inputmode="numeric" maxlength="20" autocomplete="off" data-barcode-digits></label>
  <button type="button" class="button" data-barcode-search>Look up</button>
 </div>`;
 const label=host.querySelector('[data-label-photo]'),barcode=host.querySelector('[data-barcode-photo]');
 const digits=host.querySelector('[data-barcode-digits]'),search=host.querySelector('[data-barcode-search]');
 const output=host.querySelector('[data-nutrition-status]');
 const camera=host.querySelector('[data-barcode-camera]'),view=host.querySelector('[data-barcode-view]');
 const video=view.querySelector('video'),stopButton=view.querySelector('[data-barcode-stop]');
 const readBarcode=createBarcodeReader(()=>loadLibrary('ZXing','/vendor/food/zxing.min.js'));
 let active=null;

 function abort(clearStatus=false){
  if(clearStatus&&active)output.textContent='';
  active?.abort();active=null;
 }

 function reset(){
  abort();
  label.value=barcode.value=digits.value=output.textContent='';
 }

 async function run(message,task){
  active?.abort();
  const request=new AbortController();active=request;
  const current=()=>active===request&&isCurrent();
  output.textContent=message;
  try{
   const result=await task(request.signal,current);
   if(!result||!current())return;
   onResult(result);
   output.textContent=[result.name||'',result.nutrition?'Review the values below.':'',...(result.warnings||[])].filter(Boolean).join(' ');
  }catch(error){if(current())output.textContent=error.message||'Could not read nutrition. Enter the values below.';}
  finally{if(active===request)active=null;}
 }

 function lookUpScan(value,signal){
  if(signal.aborted)throw signal.reason;
  digits.value=value;
  output.textContent='Read '+value+'. Looking up the product…';
  return lookupBarcode(value,signal);
 }

 async function scanCamera(signal,current){
  let stream=null;
  const stop=()=>{if(active?.signal===signal){abort();output.textContent='Camera stopped.';}};
  const stopIfHidden=()=>{if(document.hidden&&stream)stop();};
  function cleanup(){
   for(const track of stream?.getTracks()||[])track.stop();
   if(stopActiveCamera!==stop)return;
   stopActiveCamera=null;
   video.srcObject=null;
   view.hidden=true;
   if(view.contains(document.activeElement))camera.focus({preventScroll:true});
  }
  stopActiveCamera=stop;
  signal.addEventListener('abort',cleanup,{once:true});
  document.addEventListener('visibilitychange',stopIfHidden);
  window.addEventListener('pagehide',stop);
  view.hidden=false;
  stopButton.focus({preventScroll:true});
  view.scrollIntoView({block:'nearest'});
  try{
   try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920}}});}
   catch{throw Error('Could not open the camera. Check camera permission, or use a barcode photo or the digits below.');}
   if(!current())return null;
   if(document.hidden){output.textContent='Tap Scan barcode to start the camera again.';return null;}
   const track=stream.getVideoTracks()[0];
   const capabilities=track?.getCapabilities?.();
   if(capabilities?.focusMode?.includes('continuous'))track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
   video.srcObject=stream;
   try{await video.play();}
   catch{throw Error('The camera preview could not start. Try a barcode photo or enter the digits below.');}
   if(!current())return null;
   output.textContent='Center all the bars in the frame and hold steady until they look sharp.';
   return await readBarcodeVideo(video,readBarcode,signal,current);
  }finally{
   signal.removeEventListener('abort',cleanup);
   document.removeEventListener('visibilitychange',stopIfHidden);
   window.removeEventListener('pagehide',stop);
   cleanup();
  }
 }

 camera.onclick=()=>{
  if(!navigator.mediaDevices?.getUserMedia){
   output.textContent='Live camera is unavailable here. Choose a barcode photo or enter the digits.';
   barcode.click();return;
  }
  stopActiveCamera?.();
  run('Opening the camera…',async(signal,current)=>{
   const code=await scanCamera(signal,current);
   if(code&&current())return lookUpScan(code,signal);
  });
 };
 stopButton.onclick=()=>{abort();output.textContent='Camera stopped.';};
 barcode.onclick=label.onclick=()=>{stopActiveCamera?.();};

 label.onchange=()=>{
  const file=label.files[0];label.value='';
  if(file)run('Reading the nutrition label…',signal=>recognizeLabel(file,signal));
 };
 barcode.onchange=()=>{
  const file=barcode.files[0];barcode.value='';
  if(file)run('Reading the barcode photo…',async signal=>lookUpScan(await readBarcodePhoto(await loadPhoto(file),readBarcode,signal),signal));
 };
 search.onclick=()=>run('Looking up the barcode…',signal=>lookupBarcode(digits.value,signal));
 digits.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();search.click();}});
 return {reset,stop:()=>abort(true)};
}
