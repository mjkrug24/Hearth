const retailFormats=['ean_13','ean_8','upc_a','upc_e','itf','code_128'];
const productCode=value=>/^(?:\d{8}|\d{12,14})$/.test(value||'')?value:null;
// The preview is a wide window on the middle of the picture, however the phone is held: barcodes are wide.
export const cameraWindow=4/3;
export const cameraGuide={width:.9,height:.84};
// The part of the camera's picture that shows inside the guide.
export function guideCrop({videoWidth,videoHeight}){
 const ratio=videoWidth/videoHeight/cameraWindow;
 return {width:cameraGuide.width/Math.max(1,ratio),height:cameraGuide.height*Math.min(1,ratio)};
}

export function frameCanvas(source,canvas,maximum,{width=1,height=1}={}){
 const originalWidth=source.videoWidth||source.naturalWidth||source.width;
 const originalHeight=source.videoHeight||source.naturalHeight||source.height;
 const croppedWidth=Math.max(1,Math.round(originalWidth*width));
 const croppedHeight=Math.max(1,Math.round(originalHeight*height));
 const left=Math.round((originalWidth-croppedWidth)/2),top=Math.round((originalHeight-croppedHeight)/2);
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

 async function read(canvas){
  if(detector){
   try{
    const result=(await detector.detect(canvas)).map(code=>productCode(code.rawValue)).find(Boolean);
    if(result)return result;
   }catch{}
  }
  decoder??=await zxingDecoder(loadZXing);
  return decoder(canvas);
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

export async function readBarcodeVideo(video,read,signal,isCurrent){
 const canvas=document.createElement('canvas');
 while(!signal.aborted&&isCurrent()){
  if(video.videoWidth&&video.videoHeight){
   const code=await read(frameCanvas(video,canvas,1250,guideCrop(video)));
   if(code)return code;
  }
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 if(signal.aborted)throw signal.reason;
 return null;
}
