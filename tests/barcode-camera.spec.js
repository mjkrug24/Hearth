import {test,expect} from '@playwright/test';
import {openList} from './navigation.js';

test.use({serviceWorkers:'block'});

const loaf='Wheat bread';
const barcode='036000291452';

async function setup(page,{denyPermission=false,label=false,cameraSize}={}){
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(({loaf,barcode,denyPermission,label,cameraSize})=>{
  localStorage.setItem('hearth-guest','1');
  if(!localStorage.getItem('hearth-home'))localStorage.setItem('hearth-home',JSON.stringify({groceries:[{id:'bread-camera',kind:'groceries',name:loaf,amount:1,unit:'loaf',done:true}]}));
  Object.defineProperty(window,'BarcodeDetector',{value:undefined,configurable:true});
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async constraints=>{
   window.testCamera={constraints};
   if(denyPermission)throw new DOMException('Camera permission denied','NotAllowedError');
   const canvas=document.createElement('canvas');
   const resize=({width,height})=>{canvas.width=width;canvas.height=height;};
   resize(cameraSize??{width:label?1120:720,height:label?720:400});
   const context=canvas.getContext('2d');
   const patterns=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
   const left=[...barcode.slice(0,6)].map(digit=>patterns[Number(digit)]).join('');
   const right=[...barcode.slice(6)].map(digit=>patterns[Number(digit)].replace(/[01]/g,bit=>bit==='0'?'1':'0')).join('');
   const bits='101'+left+'01010'+right+'101';
   let showingContent=false;
   const stream=canvas.captureStream(15),track=stream.getVideoTracks()[0],stop=track.stop.bind(track);
   const timer=setInterval(()=>{
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    if(!showingContent)return;
    context.fillStyle='#000';
    if(label){
     context.font='36px Arial';
     const lines=['Nutrition Facts','16 servings per container','Serving size 1 slice (28 g)','Calories 70',
      ...(label==='partial'?[]:['Total Fat 1 g','Total Carbohydrate 13 g']),'Protein 3 g'];
     lines.forEach((line,index)=>context.fillText(line,130,215+index*50));
     return;
    }
    for(let index=0;index<bits.length;index++){
     if(bits[index]==='1')context.fillRect(170+index*4,140,4,120);
    }
   },75);
   track.stop=()=>{clearInterval(timer);stop();};
   Object.assign(window.testCamera,{track,resize,showContent:()=>{showingContent=true;}});
   return stream;
  }}});
 },{loaf,barcode,denyPermission,label,cameraSize});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 const requested=[];
 await page.route(url=>url.pathname==='/api/food-lookup',route=>{
  requested.push(new URL(route.request().url()).searchParams.get('barcode'));
  return route.fulfill({json:{name:loaf,packageQuantity:{amount:18,unit:'slice'},warnings:[]}});
 });
 await page.goto('/');
 await openList(page,'shopping');
 await page.locator('#transferPurchased').click();
 const dialog=page.locator('#previewDialog');
 await dialog.locator('.pantry-nutrition summary').first().click();
 return {dialog,requested};
}

test('Live scanner reads an actual UPC frame and releases the camera after lookup',async({page})=>{
 const {dialog,requested}=await setup(page);
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 const view=dialog.locator('[data-barcode-view]');
 await expect(view).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
 expect(await page.evaluate(()=>window.testCamera.constraints.audio)).toBe(false);
 await page.evaluate(()=>window.testCamera.showContent());
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('18',{timeout:15000});
 expect(requested).toHaveLength(1);
 expect([barcode,'0'+barcode]).toContain(requested[0]);
 await expect(view).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
});

test('A confirmed barcode remembers package size and nutrition for the next purchase',async({page})=>{
 const {dialog,requested}=await setup(page);
 async function scan(){
  await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
  await page.evaluate(()=>window.testCamera.showContent());
 }
 await scan();
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('18',{timeout:15000});
 await expect(dialog.getByLabel('Amount per package in pantry units')).toHaveValue('18');
 await dialog.getByLabel('Amount per package in pantry units').fill('20');
 await dialog.getByLabel(`${loaf} quantity`).fill('20');
 await dialog.getByLabel('Nutrition unit').selectOption('slice');
 for(const [key,number] of Object.entries({calories:70,protein:3,carbs:13,fat:1})){
  await dialog.locator(`[data-label-macro=${key}]`).fill(String(number));
 }
 await dialog.getByLabel(`${loaf} expiration date`).fill('2026-12-31');
 await dialog.locator('#confirmPreview').click();
 await expect(dialog).toBeHidden();
 await page.evaluate(loaf=>{
  const home=JSON.parse(localStorage.getItem('hearth-home'));
  home.groceries.push({id:'repeat-bread',kind:'groceries',name:loaf,amount:2,unit:'loaf',done:true});
  localStorage.setItem('hearth-home',JSON.stringify(home));
 },loaf);
 await page.reload();
 await openList(page,'shopping');
 await page.locator('#transferPurchased').click();
 await dialog.locator('.pantry-nutrition > summary').click();
 await scan();
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('40',{timeout:15000});
 await expect(dialog.locator('[data-label-macro=calories]')).toHaveValue('70');
 await expect(dialog.getByLabel(`${loaf} unit`)).toHaveValue('slice');
 // The last purchase's date isn't reused; fresh bread starts with a typical keep-by estimate instead.
 await expect(dialog.getByLabel(`${loaf} expiration date`)).not.toHaveValue('2026-12-31');
 await expect(dialog.getByText('Estimate · check the package')).toBeVisible();
 expect(requested).toHaveLength(1);
 await dialog.getByLabel(`${loaf} expiration date`).fill('2027-01-02');
 await dialog.locator('#confirmPreview').click();
 await expect(dialog).toBeHidden();
 const pantry=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-home')).pantry);
 expect(pantry).toEqual(expect.arrayContaining([
  expect.objectContaining({amount:20,unit:'slice',expires:'2026-12-31'}),
  expect.objectContaining({amount:40,unit:'slice',expires:'2027-01-02'})
 ]));
});

test('The same live camera reads a nutrition label and fills its values for review',async({page})=>{
 const {dialog,requested}=await setup(page,{label:true});
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 await expect(dialog.locator('[data-barcode-view]')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
 await page.evaluate(()=>window.testCamera.showContent());
 await expect(dialog.locator('[data-label-macro=calories]')).toHaveValue('70',{timeout:20000});
 await expect(dialog.locator('[data-label-macro=protein]')).toHaveValue('3');
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('16');
 await expect(dialog.locator('[data-nutrition-status]')).toContainText('Review the values');
 await expect(dialog.locator('[data-barcode-view]')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
 expect(requested).toEqual([]);
});

test('Capture label retries from the live camera and reads a still for review',async({page})=>{
 const {dialog,requested}=await setup(page,{label:'partial'});
 const camera=dialog.getByRole('button',{name:'Use camera',exact:true});
 const capture=dialog.getByRole('button',{name:'Capture label',exact:true});
 const calories=dialog.locator('[data-label-macro=calories]');
 const status=dialog.locator('[data-nutrition-status]');
 await calories.fill('40');
 await camera.click();
 await expect(capture).toBeVisible();
 await capture.click();
 await expect(camera).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
 await expect(status).toContainText('Could not read the nutrition values',{timeout:20000});
 await expect(calories).toHaveValue('40');

 await camera.click();
 await expect(capture).toBeVisible();
 await page.evaluate(async()=>{
  window.testCamera.showContent();
  const video=document.querySelector('#previewDialog [data-barcode-view] video');
  await new Promise(resolve=>video.requestVideoFrameCallback(()=>video.requestVideoFrameCallback(resolve)));
 });
 await capture.click();
 await expect(calories).toHaveValue('70',{timeout:20000});
 await expect(dialog.locator('[data-label-macro=protein]')).toHaveValue('3');
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('16');
 await expect(status).toContainText('Some nutrition values could not be read');
 await expect(dialog).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
 expect(requested).toEqual([]);
});

test('Closing the preview discards a label capture that is still reading',async({page})=>{
 const {dialog,requested}=await setup(page,{cameraSize:{width:2560,height:1440}});
 await page.evaluate(()=>{
  const capture={started:false,stopped:false};
  const response=new Promise(resolve=>{capture.finish=()=>resolve({data:{text:'Serving size 1 slice\nCalories 70'}});});
  window.testLabelCapture=capture;
  window.Tesseract={createWorker:async()=>{
   let still=false;
   return {recognize(canvas){still=canvas.width>1600;if(still)capture.started=true;return response;},
    async terminate(){if(still)capture.stopped=true;}};
  }};
 });
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 await dialog.getByRole('button',{name:'Capture label',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.testLabelCapture.started)).toBe(true);
 await page.keyboard.press('Escape');
 await expect(dialog).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.testLabelCapture.stopped)).toBe(true);
 await page.evaluate(()=>window.testLabelCapture.finish());
 await page.locator('#transferPurchased').click();
 await dialog.locator('.pantry-nutrition > summary').click();
 await expect(dialog.locator('[data-label-macro=calories]')).toHaveValue('');
 await expect(dialog.locator('[data-nutrition-status]')).toHaveText('');
 expect(requested).toEqual([]);
});

test('The scanner is a wide window however the phone is held',async({page})=>{
 const portrait={width:480,height:780},landscape={width:780,height:480};
 const {dialog}=await setup(page,{cameraSize:portrait});
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 const frame=dialog.locator('.barcode-camera-frame');

 async function checkGuide({width,height}){
  await expect.poll(()=>frame.locator('video').evaluate(video=>[video.videoWidth,video.videoHeight])).toEqual([width,height]);
  await expect.poll(()=>frame.evaluate(element=>{
   const video=element.querySelector('video').getBoundingClientRect();
   const guide=element.querySelector('.barcode-camera-guide').getBoundingClientRect();
   const dialog=element.closest('dialog').getBoundingClientRect();
   return {
    wideWindow:Math.abs(video.width/video.height-4/3)<.02,
    tallGuide:guide.height/video.height>.75,
    wideGuide:guide.width/video.width>.8,
    insideDialog:guide.left>=Math.max(video.left,dialog.left)&&guide.right<=Math.min(video.right,dialog.right)&&
     guide.top>=video.top&&guide.bottom<=video.bottom
   };
  })).toEqual({wideWindow:true,tallGuide:true,wideGuide:true,insideDialog:true});
 }

 await checkGuide(portrait);
 await expect(dialog.getByRole('button',{name:'Capture label',exact:true})).toBeVisible();
 await page.setViewportSize({width:844,height:390});
 await page.evaluate(size=>window.testCamera.resize(size),landscape);
 await checkGuide(landscape);
 await expect(dialog.getByRole('button',{name:'Capture label',exact:true})).toBeVisible();
 await dialog.locator('[data-barcode-stop]').click();
});

test('Stopping a scan releases the camera without looking up a product',async({page})=>{
 const {dialog,requested}=await setup(page);
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
 await dialog.locator('[data-barcode-stop]').click();
 await expect(dialog.locator('[data-barcode-view]')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
 expect(requested).toEqual([]);
});

test('Camera permission denial keeps nutrition label upload available',async({page})=>{
 const {dialog,requested}=await setup(page,{denyPermission:true});
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 await expect(dialog.locator('[data-nutrition-status]')).toContainText(/camera.*(?:access|permission)|could not open the camera/i);
 await expect(dialog.getByText('Upload label photo',{exact:true})).toBeVisible();
 await expect(dialog.locator('[data-barcode-view]')).toBeHidden();
 await expect(dialog.locator('[data-barcode-photo], [data-barcode-digits], [data-barcode-search]')).toHaveCount(0);
 expect(requested).toEqual([]);
});

test('A phone held upright scans what shows inside the wide guide',async({page})=>{
 const {dialog,requested}=await setup(page,{cameraSize:{width:720,height:1280}});
 // The fake camera draws its barcode near the top, outside the window, so nothing reads until it is centred.
 await dialog.getByRole('button',{name:'Use camera',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
 await page.evaluate(()=>window.testCamera.showContent());
 await page.waitForTimeout(1200);expect(requested).toHaveLength(0);
 await page.evaluate(()=>window.testCamera.resize({width:720,height:400}));
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('18',{timeout:15000});
});
