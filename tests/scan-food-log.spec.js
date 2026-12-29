import {test,expect} from '@playwright/test';

test.use({serviceWorkers:'block',viewport:{width:390,height:844}});
const code='036000291452';
const granola={name:'Honey granola',serving:{amount:55,unit:'g'},nutrition:{amount:55,unit:'g',source:'reference',reference:'Open Food Facts '+code,macros:{calories:220,protein:5.5,carbs:33,fat:11}},servingConversion:null,warnings:[]};

async function setup(page,{lookup,camera=true}={}){
 await page.addInitScript(({code,camera})=>{
  if(!localStorage.getItem('hearth-guest')){localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({legacyRecipeMigrationComplete:true}));}
  window.BarcodeDetector=class{async detect(){return window.showCode?[{rawValue:code}]:[];}};
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
   if(!camera)throw new DOMException('No camera','NotFoundError');
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
   const context=canvas.getContext('2d'),timer=setInterval(()=>{context.fillStyle='#fff';context.fillRect(0,0,640,480);},60);
   const stream=canvas.captureStream(15),track=stream.getVideoTracks()[0],stop=track.stop.bind(track);
   track.stop=()=>{clearInterval(timer);stop();};window.cameraTrack=track;return stream;
  }}});
 },{code,camera});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 let lookups=0;
 await page.route(url=>url.pathname==='/api/food-lookup',route=>{lookups++;return lookup?lookup(route):route.fulfill({json:granola});});
 await page.goto('/');
 return {dialog:page.locator('#scanFoodDialog'),lookups:()=>lookups};
}
const openScanner=async page=>{await page.locator('#quickAddBtn').click();await page.getByRole('button',{name:'Scan food you ate'}).click();};
const logs=page=>page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key=>key.startsWith('hearth-macro-logs-')))||'[]'));

test('Quick Add scans a barcode, logs the portion, and remembers the package for next time',async({page})=>{
 const {dialog,lookups}=await setup(page);
 await openScanner(page);
 await expect(page.locator('#quickDialog')).toBeHidden();await expect(dialog.locator('[data-barcode-view]')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.cameraTrack?.readyState)).toBe('live');
 await page.evaluate(()=>{window.showCode=true;});
 await expect(dialog.getByLabel('Food',{exact:true})).toHaveValue('Honey granola',{timeout:15000});
 await expect.poll(()=>page.evaluate(()=>window.cameraTrack.readyState)).toBe('ended');
 await expect(dialog.locator('#scanFoodTotal')).toContainText('220 kcal');
 await expect(dialog.getByLabel('Amount eaten')).toBeFocused();
 await dialog.getByLabel('Amount eaten').fill('1.5');await expect(dialog.locator('#scanFoodTotal')).toContainText('330 kcal');
 // The next scan starts at once and needs no lookup.
 await dialog.getByRole('button',{name:'Log and scan another'}).click();
 await expect(dialog.getByLabel('Food',{exact:true})).toHaveValue('Honey granola',{timeout:15000});
 expect(lookups()).toBe(1);
 await dialog.getByLabel('Measured in').selectOption('g');await dialog.getByLabel('Amount eaten').fill('110');
 await page.keyboard.press('Enter');
 await expect(dialog).toBeHidden();await expect(page.locator('#quickAddBtn')).toBeFocused();
 expect((await logs(page)).map(entry=>[entry.name,entry.macros.calories])).toEqual([['Honey granola (1.5 servings)',330],['Honey granola (110 g)',440]]);
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 expect(await logs(page)).toHaveLength(1);
});

test('A typed barcode with no match can be filled in from the package',async({page})=>{
 const {dialog}=await setup(page,{camera:false,lookup:route=>route.fulfill({status:404,json:{error:'This barcode was not found.'}})});
 await openScanner(page);
 await expect(dialog.locator('[data-nutrition-status]')).toContainText('Could not open the camera');
 await dialog.getByLabel('Or type the barcode number').fill('12');await dialog.getByRole('button',{name:'Look up'}).click();
 await expect(dialog.locator('[data-nutrition-status]')).toContainText('all the digits');
 await dialog.getByLabel('Or type the barcode number').fill('0 36000-29145 2');await dialog.getByRole('button',{name:'Look up'}).click();
 await expect(dialog.locator('[data-nutrition-status]')).toContainText('not found');
 await dialog.getByLabel('Food',{exact:true}).fill('Corner store bar');
 await dialog.getByRole('button',{name:'Log eaten'}).click();
 await expect(dialog.getByRole('alert')).toContainText('protein, carbs, and fat');
 for(const [label,value] of [['Protein (g)','10'],['Carbs (g)','20'],['Fat (g)','5']])await dialog.getByLabel(label).fill(value);
 await expect(dialog.locator('#scanFoodTotal')).toContainText('165 kcal');
 await dialog.getByRole('button',{name:'Log eaten'}).click();await expect(dialog).toBeHidden();
 expect((await logs(page))[0].name).toBe('Corner store bar (1 serving)');
 // Known from now on, even though the database still has no match.
 await openScanner(page);await dialog.getByLabel('Or type the barcode number').fill(code);await dialog.getByRole('button',{name:'Look up'}).click();
 await expect(dialog.getByLabel('Food',{exact:true})).toHaveValue('Corner store bar');await expect(dialog.locator('#scanFoodTotal')).toContainText('165 kcal');
});

test('Closing the scanner turns the camera off',async({page})=>{
 const {dialog}=await setup(page);await openScanner(page);
 await expect.poll(()=>page.evaluate(()=>window.cameraTrack?.readyState)).toBe('live');
 await dialog.getByRole('button',{name:'Close food scanner'}).click();
 await expect.poll(()=>page.evaluate(()=>window.cameraTrack.readyState)).toBe('ended');
});
