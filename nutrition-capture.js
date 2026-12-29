import {nutritionFromCameraText,nutritionFromLabelText} from './nutrition-label.js';
import {cameraGuide,createBarcodeReader,frameCanvas,readBarcodeVideo} from './barcode-scanner.js';

const libraries=new Map();
const labelImageLimit=2600;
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

async function lookupBarcode(code,signal){
 let response;
 try{response=await fetch('/api/food-lookup?barcode='+code,{signal,cache:'no-store'});}
 catch(error){if(signal.aborted)throw error;return {barcode:code,warnings:['Barcode read. Add the package details to remember them for next time.']};}
 const result=await response.json().catch(()=>({}));
 if(response.status===400)throw Error('Try scanning the retail barcode again, or take a label photo.');
 if(!response.ok)return {barcode:code,warnings:['Barcode read. '+(result.error||'Add the package details to remember them for next time.')]};
 return {...result,barcode:code};
}

async function withLabelWorker(signal,work){
 if(signal.aborted)throw signal.reason;
 const library=await loadLibrary('Tesseract','/vendor/food/tesseract.min.js');
 if(signal.aborted)throw signal.reason;
 const base=location.origin+'/vendor/food';
 const worker=await library.createWorker('eng',1,{workerPath:base+'/worker.min.js',corePath:base,langPath:base,workerBlobURL:false});
 if(signal.aborted){await worker.terminate();throw signal.reason;}
 let stop;
 const cancelled=new Promise((_,reject)=>{stop=()=>reject(signal.reason);});
 signal.addEventListener('abort',stop,{once:true});
 try{return await Promise.race([work(worker),cancelled]);}
 finally{signal.removeEventListener('abort',stop);await worker.terminate();}
}

function recognizeLabel(canvas,signal){
 return withLabelWorker(signal,async worker=>nutritionFromLabelText((await worker.recognize(canvas)).data.text));
}

const wait=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));

async function findLiveLabel(video,signal,current){
 // Give the fast barcode reader time to finish before loading the OCR engine.
 await wait(1000);
 if(signal.aborted||!current())throw Error('Camera closed.');
 const canvas=document.createElement('canvas');
 return withLabelWorker(signal,async worker=>{
  while(!signal.aborted&&current()){
   if(video.videoWidth&&video.videoHeight){
    const {data}=await worker.recognize(frameCanvas(video,canvas,1600,cameraGuide));
    const result=nutritionFromCameraText(data.text);
    if(result)return {label:result};
   }
   await wait(1000);
  }
  throw Error('Camera closed.');
 });
}

async function scanFoodVideo(video,readBarcode,signal,current){
 const scan=new AbortController(),stop=()=>scan.abort();
 signal.addEventListener('abort',stop,{once:true});
 let timer;
 const timeout=()=>Error('Could not read yet. Move the barcode or full nutrition label closer, or upload a label photo.');
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(timeout()),30000);});
 const barcode=async()=>{
  const code=await readBarcodeVideo(video,readBarcode,scan.signal,current);
  if(!code)throw Error('Camera closed.');
  return {code};
 };
 try{return await Promise.race([Promise.any([barcode(),findLiveLabel(video,scan.signal,current)]).catch(()=>{throw timeout();}),deadline]);}
 finally{clearTimeout(timer);signal.removeEventListener('abort',stop);scan.abort();}
}

export function installNutritionCapture(host,{onResult,findProduct=()=>null,isCurrent=()=>true}){
 host.innerHTML=`<div class="nutrition-capture-actions">
  <button class="button" type="button" data-barcode-camera>Use camera</button>
  <label class="button nutrition-photo">Upload label photo<input type="file" accept="image/*" aria-label="Upload label photo" data-label-photo></label>
  <input hidden type="file" accept="image/*" capture="environment" data-label-camera>
 </div><div class="barcode-camera" data-barcode-view hidden>
  <div class="barcode-camera-frame">
   <video muted autoplay playsinline aria-label="Nutrition camera preview"></video>
   <div class="barcode-camera-guide" style="--guide-width:${cameraGuide.width*100}%;--guide-height:${cameraGuide.height*100}%" aria-hidden="true"></div>
  </div>
  <button type="button" class="primary" data-capture-label hidden>Capture label</button>
  <button type="button" class="button" data-barcode-stop>Stop camera</button>
 </div><p class="muted nutrition-capture-status" role="status" data-nutrition-status></p>`;
 const labelInputs=host.querySelectorAll('[data-label-camera],[data-label-photo]');
 const output=host.querySelector('[data-nutrition-status]');
 const camera=host.querySelector('[data-barcode-camera]'),view=host.querySelector('[data-barcode-view]');
 const frame=view.querySelector('.barcode-camera-frame'),video=frame.querySelector('video'),stopButton=view.querySelector('[data-barcode-stop]');
 const captureButton=view.querySelector('[data-capture-label]');
 const readBarcode=createBarcodeReader(()=>loadLibrary('ZXing','/vendor/food/zxing.min.js'));
 let active=null;

 function fitCameraFrame(){
  if(video.srcObject&&video.videoWidth&&video.videoHeight){
   frame.style.setProperty('--camera-ratio',video.videoWidth/video.videoHeight);
   captureButton.hidden=video.readyState<HTMLMediaElement.HAVE_CURRENT_DATA;
  }
 }
 video.addEventListener('loadedmetadata',fitCameraFrame);
 video.addEventListener('loadeddata',fitCameraFrame);
 video.addEventListener('resize',fitCameraFrame);

 function abort(clearStatus=false){
  if(clearStatus&&active)output.textContent='';
  active?.abort();active=null;
 }

 function reset(){
  abort();
  for(const input of labelInputs)input.value='';
  output.textContent='';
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
   output.textContent=[result.name?result.name.replace(/[.!]?$/,'.'):'',result.nutrition?'Review the values below.':'',...(result.warnings||[])].filter(Boolean).join(' ');
  }catch(error){if(current())output.textContent=error.message||'Could not read nutrition. Enter the values below.';}
  finally{if(active===request)active=null;}
 }

 function productFor(code,signal){
  const remembered=findProduct(code);
  if(remembered)return {...remembered,barcode:code,warnings:['Details from your saved package.']};
  output.textContent='Barcode read. Looking up the product…';
  return lookupBarcode(code,signal);
 }

 // For a barcode typed by hand.
 function lookup(value){
  const code=String(value).replace(/[\s-]/g,'');
  stopActiveCamera?.();
  if(!/^(?:\d{8}|\d{12,14})$/.test(code)){output.textContent='Enter all the digits printed below the barcode.';return;}
  run('Looking up the product…',signal=>productFor(code,signal));
 }

 async function scanCamera(signal,current){
  let stream=null;
  const stop=()=>{if(active?.signal===signal){abort();output.textContent='Camera stopped.';}};
  const stopIfHidden=()=>{if(document.hidden&&stream)stop();};
  function cleanup(){
   for(const track of stream?.getTracks()||[])track.stop();
   stream=null;
   if(stopActiveCamera!==stop)return;
   const returnFocus=view.contains(document.activeElement);
   stopActiveCamera=null;
   video.srcObject=null;
   frame.style.removeProperty('--camera-ratio');
   captureButton.hidden=true;
   view.hidden=true;
   if(returnFocus)camera.focus({preventScroll:true});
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
   catch{throw Error('Could not open the camera. Allow camera access to scan, or use a label photo.');}
   if(!current())return null;
   if(document.hidden){output.textContent='Tap Use camera to start again.';return null;}
   const track=stream.getVideoTracks()[0];
   const capabilities=track?.getCapabilities?.();
   if(capabilities?.focusMode?.includes('continuous'))track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
   video.srcObject=stream;
   try{await video.play();}
   catch{throw Error('Could not start the scanner preview. Try again or use a label photo.');}
   if(!current())return null;
   fitCameraFrame();
   output.textContent='Fit the whole barcode or Nutrition Facts label inside the guide. Hold steady.';
   return await scanFoodVideo(video,readBarcode,signal,current);
  }finally{
   signal.removeEventListener('abort',cleanup);
   document.removeEventListener('visibilitychange',stopIfHidden);
   window.removeEventListener('pagehide',stop);
   cleanup();
  }
 }

 camera.onclick=()=>{
  if(!navigator.mediaDevices?.getUserMedia){
   output.textContent='Take a clear photo of the full Nutrition Facts label.';
   host.querySelector('[data-label-camera]').click();
   return;
  }
  stopActiveCamera?.();
  run('Opening the camera…',async(signal,current)=>{
   const match=await scanCamera(signal,current);
   if(!match||!current())return;
   return match.label||productFor(match.code,signal);
  });
 };
 captureButton.onclick=()=>{
  if(captureButton.hidden||!isCurrent())return;
  const canvas=frameCanvas(video,document.createElement('canvas'),labelImageLimit,cameraGuide);
  run('Reading the nutrition label…',signal=>recognizeLabel(canvas,signal));
 };
 stopButton.onclick=()=>{abort();output.textContent='Camera stopped.';};
 for(const input of labelInputs){
  input.onclick=()=>{stopActiveCamera?.();};
  input.onchange=()=>{
   const file=input.files[0];input.value='';
   if(file)run('Reading the nutrition label…',async signal=>{
    const image=await loadPhoto(file);
    return recognizeLabel(frameCanvas(image,document.createElement('canvas'),labelImageLimit),signal);
   });
  };
 }
 return {reset,stop:()=>abort(true),lookup,scan:()=>camera.click()};
}
