import {test,expect} from '@playwright/test';

test.use({serviceWorkers:'block'});

const loaf='Wheat bread';
const barcode='036000291452';

async function setup(page,{denyPermission=false}={}){
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(({loaf,barcode,denyPermission})=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-home',JSON.stringify({groceries:[{id:'bread-camera',kind:'groceries',name:loaf,amount:1,unit:'loaf',done:true}]}));
  Object.defineProperty(window,'BarcodeDetector',{value:undefined,configurable:true});
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async constraints=>{
   window.testCamera={constraints};
   if(denyPermission)throw new DOMException('Camera permission denied','NotAllowedError');
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=400;
   const context=canvas.getContext('2d');
   const patterns=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
   const left=[...barcode.slice(0,6)].map(digit=>patterns[Number(digit)]).join('');
   const right=[...barcode.slice(6)].map(digit=>patterns[Number(digit)].replace(/[01]/g,bit=>bit==='0'?'1':'0')).join('');
   const bits='101'+left+'01010'+right+'101';
   let showingBarcode=false;
   const stream=canvas.captureStream(15),track=stream.getVideoTracks()[0],stop=track.stop.bind(track);
   const timer=setInterval(()=>{
    context.fillStyle='#fff';context.fillRect(0,0,720,400);
    if(!showingBarcode)return;
    context.fillStyle='#000';
    for(let index=0;index<bits.length;index++){
     if(bits[index]==='1')context.fillRect(170+index*4,140,4,120);
    }
   },75);
   track.stop=()=>{clearInterval(timer);stop();};
   Object.assign(window.testCamera,{track,showBarcode:()=>{showingBarcode=true;}});
   return stream;
  }}});
 },{loaf,barcode,denyPermission});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 const requested=[];
 await page.route(url=>url.pathname==='/api/food-lookup',route=>{
  requested.push(new URL(route.request().url()).searchParams.get('barcode'));
  return route.fulfill({json:{name:loaf,packageQuantity:{amount:18,unit:'slice'},warnings:[]}});
 });
 await page.goto('/');
 await page.locator('[data-app=shopping]').click();
 await page.locator('#transferPurchased').click();
 const dialog=page.locator('#previewDialog');
 await dialog.locator('.pantry-nutrition summary').first().click();
 return {dialog,requested};
}

test('Live scanner reads an actual UPC frame and releases the camera after lookup',async({page})=>{
 const {dialog,requested}=await setup(page);
 await dialog.locator('[data-barcode-camera]').click();
 const view=dialog.locator('[data-barcode-view]');
 await expect(view).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
 expect(await page.evaluate(()=>window.testCamera.constraints.audio)).toBe(false);
 await page.evaluate(()=>window.testCamera.showBarcode());
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('18',{timeout:15000});
 expect(requested).toHaveLength(1);
 expect([barcode,'0'+barcode]).toContain(requested[0]);
 await expect(dialog.locator('[data-barcode-digits]')).toHaveValue(requested[0]);
 await expect(view).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
});

test('Stopping a scan releases the camera without looking up a product',async({page})=>{
 const {dialog,requested}=await setup(page);
 await dialog.locator('[data-barcode-camera]').click();
 await expect.poll(()=>page.evaluate(()=>window.testCamera?.track?.readyState)).toBe('live');
 await dialog.locator('[data-barcode-stop]').click();
 await expect(dialog.locator('[data-barcode-view]')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.testCamera.track.readyState)).toBe('ended');
 expect(requested).toEqual([]);
});

test('Camera permission denial leaves barcode photo and manual lookup available',async({page})=>{
 const {dialog,requested}=await setup(page,{denyPermission:true});
 await dialog.locator('[data-barcode-camera]').click();
 await expect(dialog.locator('[data-nutrition-status]')).toContainText(/camera.*(?:permission|denied|blocked)|(?:permission|denied|blocked).*camera/i);
 await expect(dialog.getByText('Use a barcode photo',{exact:true})).toBeVisible();
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),dialog.getByLabel('Use a barcode photo',{exact:true}).click()]);
 expect(chooser.isMultiple()).toBe(false);
 await dialog.locator('[data-barcode-digits]').fill(barcode);
 await dialog.locator('[data-barcode-search]').click();
 await expect(dialog.getByLabel(`${loaf} quantity`)).toHaveValue('18');
 expect(requested).toEqual([barcode]);
});
