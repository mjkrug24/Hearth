import {nutritionFromLabelText} from './nutrition-label.js';

const libraries=new Map();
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

async function photoCanvas(file){
 if(file.size>25_000_000)throw Error('Choose a picture under 25 MB.');
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;
  await image.decode().catch(()=>{throw Error('Could not open this photo. Try a JPEG or PNG.');});
  const scale=Math.min(1,2600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  return canvas;
 }finally{URL.revokeObjectURL(url);}
}

async function readBarcode(file){
 const canvas=await photoCanvas(file);
 if(globalThis.BarcodeDetector){
  try{
   const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']});
   const matches=await detector.detect(canvas);
   if(matches[0]?.rawValue)return matches[0].rawValue;
  }catch{}
 }
 const zxing=await loadLibrary('ZXing','/vendor/food/zxing.min.js');
 const formats=[zxing.BarcodeFormat.EAN_13,zxing.BarcodeFormat.EAN_8,zxing.BarcodeFormat.UPC_A,zxing.BarcodeFormat.UPC_E];
 const hints=new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS,formats],[zxing.DecodeHintType.TRY_HARDER,true]]);
 const reader=new zxing.MultiFormatReader();
 function decode(image){
  const {width,height}=image,pixels=image.getContext('2d').getImageData(0,0,width,height).data;
  const grayscale=new Uint8ClampedArray(width*height);
  for(let i=0;i<grayscale.length;i++){
   const offset=i*4;
   grayscale[i]=(pixels[offset]+2*pixels[offset+1]+pixels[offset+2])/4;
  }
  const source=new zxing.RGBLuminanceSource(grayscale,width,height);
  return reader.decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(source)),hints).getText();
 }
 try{return decode(canvas);}
 catch{
  const rotated=document.createElement('canvas');rotated.width=canvas.height;rotated.height=canvas.width;
  const ctx=rotated.getContext('2d');
  ctx.translate(rotated.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(canvas,0,0);
  try{return decode(rotated);}
  catch{throw Error('Could not read a barcode. Try a closer photo or enter the digits below.');}
 }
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
 const canvas=await photoCanvas(file),library=await loadLibrary('Tesseract','/vendor/food/tesseract.min.js');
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
  <label class="button nutrition-photo">Scan barcode<input class="sr-only" type="file" accept="image/*" capture="environment" data-barcode-photo></label>
 </div><div class="nutrition-barcode">
  <label>Barcode digits<input type="text" inputmode="numeric" maxlength="20" autocomplete="off" data-barcode-digits></label>
  <button type="button" class="button" data-barcode-search>Look up</button>
 </div><p class="muted nutrition-capture-status" role="status" data-nutrition-status></p>`;
 const label=host.querySelector('[data-label-photo]'),barcode=host.querySelector('[data-barcode-photo]');
 const digits=host.querySelector('[data-barcode-digits]'),search=host.querySelector('[data-barcode-search]');
 const output=host.querySelector('[data-nutrition-status]');
 let active=null;

 function reset(){
  active?.abort();active=null;
  label.value=barcode.value=digits.value=output.textContent='';
 }

 async function run(message,task){
  active?.abort();
  const request=new AbortController();active=request;
  const current=()=>active===request&&isCurrent();
  output.textContent=message;
  try{
   const result=await task(request.signal);
   if(!current())return;
   onResult(result);
   output.textContent=[result.name||'', 'Review the values below.',...(result.warnings||[])].filter(Boolean).join(' ');
  }catch(error){if(current())output.textContent=error.message||'Could not read nutrition. Enter the values below.';}
  finally{if(active===request)active=null;}
 }

 label.onchange=()=>{
  const file=label.files[0];label.value='';
  if(file)run('Reading the nutrition label…',signal=>recognizeLabel(file,signal));
 };
 barcode.onchange=()=>{
  const file=barcode.files[0];barcode.value='';
  if(file)run('Reading the barcode…',async signal=>{
   const value=await readBarcode(file);
   if(signal.aborted)throw signal.reason;
   digits.value=value;
   return lookupBarcode(value,signal);
  });
 };
 search.onclick=()=>run('Looking up the barcode…',signal=>lookupBarcode(digits.value,signal));
 digits.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();search.click();}});
 return {reset};
}
