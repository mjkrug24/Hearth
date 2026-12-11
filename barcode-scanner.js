const retailFormats=['ean_13','ean_8','upc_a','upc_e','itf','code_128'];
const productCode=value=>/^(?:\d{8}|\d{12,14})$/.test(value||'')?value:null;

export function frameCanvas(source,canvas,maximum,{x=.5,y=.5,width=1,height=1}={}){
 const originalWidth=source.videoWidth||source.naturalWidth||source.width;
 const originalHeight=source.videoHeight||source.naturalHeight||source.height;
 const croppedWidth=Math.max(1,Math.round(originalWidth*width));
 const croppedHeight=Math.max(1,Math.round(originalHeight*height));
 const left=Math.round(originalWidth*x-croppedWidth/2),top=Math.round(originalHeight*y-croppedHeight/2);
 const scale=Math.min(1,maximum/Math.max(croppedWidth,croppedHeight));
 const targetWidth=Math.max(1,Math.round(croppedWidth*scale)),targetHeight=Math.max(1,Math.round(croppedHeight*scale));
 if(canvas.width!==targetWidth||canvas.height!==targetHeight){canvas.width=targetWidth;canvas.height=targetHeight;}
 const context=canvas.getContext('2d',{willReadFrequently:true});
 context.fillStyle='#fff';context.fillRect(0,0,targetWidth,targetHeight);
 context.drawImage(source,left,top,croppedWidth,croppedHeight,0,0,targetWidth,targetHeight);
 return canvas;
}

export function createBarcodeReader(loadZXing){
 let detector,decoder;
 try{if(globalThis.BarcodeDetector)detector=new BarcodeDetector({formats:retailFormats});}catch{}

 async function read(canvas,rotate=false){
  if(detector){
   try{
    const result=(await detector.detect(canvas)).map(code=>productCode(code.rawValue)).find(Boolean);
    if(result)return result;
   }catch{}
  }
  decoder??=await zxingDecoder(loadZXing);
  const code=decoder(canvas);
  if(code||!rotate)return code;
  const turned=document.createElement('canvas');turned.width=canvas.height;turned.height=canvas.width;
  const context=turned.getContext('2d');
  context.translate(turned.width,0);context.rotate(Math.PI/2);context.drawImage(canvas,0,0);
  return decoder(turned);
 }
 return read;
}

async function zxingDecoder(loadZXing){
 const zxing=await loadZXing();
 const formats=retailFormats.map(format=>zxing.BarcodeFormat[format.toUpperCase()]);
 const hints=new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS,formats],[zxing.DecodeHintType.TRY_HARDER,true]]);
 const reader=new zxing.MultiFormatReader();
 return canvas=>{
  const {width,height}=canvas,pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
  const gray=new Uint8ClampedArray(width*height);
  for(let i=0;i<gray.length;i++){
   const offset=i*4;
   gray[i]=(pixels[offset]+2*pixels[offset+1]+pixels[offset+2])/4;
  }
  const source=new zxing.RGBLuminanceSource(gray,width,height);
  try{return productCode(reader.decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(source)),hints).getText());}
  catch{return null;}
 };
}

export async function readBarcodePhoto(image,read,signal){
 const canvas=document.createElement('canvas');
 const regions=[{}, {width:.62,height:.62}, {width:.36,height:.36},
  ...[.3,.7].flatMap(x=>[.3,.7].map(y=>({x,y,width:.58,height:.58})))];
 for(const region of regions){
  if(signal.aborted)throw signal.reason;
  const code=await read(frameCanvas(image,canvas,2300,region),true);
  if(code)return code;
 }
 throw Error('Could not read the bars. Try a sharp photo with the whole barcode close to the camera, or enter the digits.');
}

export async function readBarcodeVideo(video,read,signal,isCurrent){
 const canvas=document.createElement('canvas'),deadline=performance.now()+30000;
 while(!signal.aborted&&isCurrent()&&performance.now()<deadline){
  if(video.videoWidth&&video.videoHeight){
   const code=await read(frameCanvas(video,canvas,1250,{width:.9,height:.5}));
   if(code)return code;
  }
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 if(signal.aborted)throw signal.reason;
 if(!isCurrent())return null;
 throw Error('No barcode read yet. Try again with the bars closer and in focus, use a barcode photo, or enter the digits.');
}
