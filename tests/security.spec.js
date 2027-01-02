import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {liveCameras,sampleHouse,signedIn} from './security-fixture.js';

async function open(page,baseURL,house=sampleHouse()){
 await signedIn(page,baseURL,{security:house.answer});await page.goto('/');
 await page.getByRole('button',{name:'Security',exact:true}).click();
 return house;
}
test('Arm with one press, disarm with the PIN',async({page,baseURL})=>{
 const house=await open(page,baseURL),state=page.locator('#securityStateTitle');
 await expect(state).toHaveText('Disarmed');
 await page.getByRole('button',{name:'Arm Away'}).click();await expect(state).toHaveText('Arming…');
 await expect(page.getByRole('button',{name:'Arm Night'})).toHaveCount(0);
 house.alarms[0].state='armed';await expect(state).toHaveText('Away is armed');
 await page.getByRole('button',{name:'Disarm'}).click();const pin=page.locator('#securityPin');
 for(const key of '1111')await pin.getByRole('button',{name:key,exact:true}).click();
 await pin.getByRole('button',{name:'Disarm'}).click();
 await expect(pin.locator('#securityPinError')).toHaveText('That PIN isn’t right.');await expect(page.locator('#securityPinInput')).toHaveValue('');await expect(state).toHaveText('Away is armed');
 for(const key of '4827')await pin.getByRole('button',{name:key,exact:true}).click();
 await pin.getByRole('button',{name:'Delete last digit'}).click();await pin.getByRole('button',{name:'6',exact:true}).click();await pin.getByRole('button',{name:'Disarm'}).click();
 await expect(pin).toBeHidden();await expect(state).toHaveText('Disarmed');
 expect(house.sent).toEqual([{action:'arm',alarm:0},{action:'disarm',pin:'1111'},{action:'disarm',pin:'4826'}]);
});
test('A lost connection never reads as disarmed',async({page,baseURL})=>{
 const house=await open(page,baseURL),state=page.locator('#securityStateTitle');await expect(state).toHaveText('Disarmed');
 house.fail='Hearth can’t reach Home Assistant. Use the UniFi Protect app.';
 await expect(state).toHaveText('Can’t read the alarm',{timeout:9000});await expect(page.locator('#securityMessage')).toContainText('UniFi Protect app');
 await expect(page.getByRole('button',{name:/^Arm/})).toHaveCount(0);await expect(page.getByRole('button',{name:'Disarm'})).toBeVisible();
 house.fail=null;house.alarms[1].state='triggered';await expect(state).toHaveText('Alarm going off',{timeout:9000});
});
test('Cameras show pictures, open larger, and stop on leaving the page',async({page,baseURL})=>{
 const house=sampleHouse();house.dark.add(2);await open(page,baseURL,house);
 const tiles=page.locator('.security-camera');await expect(tiles).toHaveCount(3);await expect(tiles.nth(0).locator('img')).toBeVisible();await expect(tiles.nth(2)).toContainText('No picture');
 await tiles.nth(1).click();const large=page.locator('#securityCamera');await expect(large).toContainText('Living Room');await expect(large.locator('#securityCameraNote')).toContainText('Updated');
 await large.getByRole('button',{name:'Close camera'}).click();
 await page.locator('[data-app=home]').click();await expect(tiles).toHaveCount(0);
 const seen=house.pictures;await page.waitForTimeout(11000);expect(house.pictures).toBe(seen);
});
test('Cameras play live, a camera without live video keeps its pictures, and one that stops goes back to them',async({page,baseURL})=>{
 const house=sampleHouse();liveCameras(page,house,{dark:[2]});await open(page,baseURL,house);
 const tiles=page.locator('.security-camera');
 for(const n of [0,1]){await expect(tiles.nth(n).locator('small')).toHaveText('Live',{timeout:15000});await expect(tiles.nth(n).locator('video')).toBeVisible();}
 const time=()=>tiles.nth(0).locator('video').evaluate(video=>video.currentTime),before=await time();await expect.poll(time).toBeGreaterThan(before+1);
 await expect(tiles.nth(2).locator('img')).toBeVisible();await expect(tiles.nth(2).locator('video')).toHaveCount(0);await expect(tiles.nth(2).locator('small')).toContainText(':');
 // Opened larger, the same video plays on.
 await tiles.nth(0).click();const large=page.locator('#securityCameraVideo');await expect(large).toBeVisible();await expect.poll(()=>large.evaluate(video=>video.videoWidth)).toBeGreaterThan(0);
 await expect(page.locator('#securityCameraNote')).toHaveText('Live');await page.getByRole('button',{name:'Close camera'}).click();
 await page.evaluate(()=>window.houses[1].stop());
 await expect(tiles.nth(1).locator('small')).toContainText(':',{timeout:30000});await expect(tiles.nth(1).locator('video')).toHaveCount(0);await expect(tiles.nth(1).locator('img')).toBeVisible();
 await expect(tiles.nth(0).locator('small')).toHaveText('Live');expect(house.offers.sort()).toEqual([0,1,2]);
 await page.locator('[data-app=home]').click();await expect(page.locator('#securityWorkspace video')).toHaveCount(0);
});
test('Pictures rest after ten minutes without a touch; the alarm keeps updating',async({page,baseURL})=>{
 await page.clock.install({time:new Date('2026-09-15T14:00:00Z')});
 const house=await open(page,baseURL),resume=page.locator('#securityResume');await expect(page.locator('.security-camera img').first()).toBeVisible();
 await page.clock.runFor(11*60e3);await expect(resume).toBeVisible();const seen=house.pictures;
 house.alarms[0].state='armed';await page.clock.runFor(30000);expect(house.pictures).toBe(seen);await expect(page.locator('#securityStateTitle')).toHaveText('Away is armed');
 await resume.click();await expect(resume).toBeHidden();await expect.poll(()=>house.pictures).toBeGreaterThan(seen);
});
test('Without an account or a connection it only explains',async({page,baseURL})=>{
 await signedIn(page,baseURL,{security:route=>route.fulfill({json:{status:'setup'}})});await page.goto('/');
 await page.getByRole('button',{name:'Security',exact:true}).click();await expect(page.locator('#securityMessage')).toContainText('isn’t connected yet');await expect(page.locator('#securityAlarm')).toBeHidden();
 await page.evaluate(()=>{localStorage.clear();localStorage.setItem('fixture','1');localStorage.setItem('hearth-guest','1');});await page.reload();
 await page.getByRole('button',{name:'Security',exact:true}).click();await expect(page.locator('#securityMessage')).toHaveText('Sign in to see Security.');
});
test('Nothing in the header overlaps on a phone',async({page,baseURL})=>{
 await open(page,baseURL);
 for(const width of [320,390,480,520,600,768]){
  await page.setViewportSize({width,height:844});
  const covered=await page.evaluate(()=>{
   const brand=document.querySelector('.brand'),range=document.createRange();range.selectNodeContents(brand);
   const items=[Math.max(brand.querySelector('img').getBoundingClientRect().right,range.getBoundingClientRect().right),...[...document.querySelectorAll('.topbar>button')].filter(e=>e.checkVisibility()&&!e.classList.contains('menu-placeholder')).flatMap(e=>{const r=e.getBoundingClientRect();return [r.left,r.right];})];
   return items.some((value,at)=>at&&value<items[at-1]-1);
  });
  expect(covered,String(width)).toBe(false);
 }
 await expect(page.getByRole('link',{name:'Hearth',exact:true})).toBeVisible();
});
test('Fits every screen and passes accessibility checks',async({page,baseURL})=>{
 test.slow();
 const house=await open(page,baseURL);await expect(page.locator('.security-camera img').last()).toBeVisible();
 for(const state of ['disarmed','armed','triggered','unknown']){
  house.alarms[0].state=state;await expect(page.locator('#securityAlarm')).toHaveAttribute('data-tone',{disarmed:'off',armed:'on',triggered:'alert',unknown:'unknown'}[state],{timeout:9000});
  for(const width of [320,768,1920])for(const theme of ['light','dark']){
   await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.topbar button,.topbar a')].filter(e=>e.checkVisibility()).every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})),`${width} ${theme}`).toBe(true);
   const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
   expect(violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id+' '+v.nodes.map(n=>n.target).join(', ')),`${state} ${width} ${theme}`).toEqual([]);
  }
 }
});

test.describe('On a wide screen',()=>{
 test.use({hasTouch:true,isMobile:true});
 test('Cameras of any shape show their whole picture, without bars, in the space there is',async({page,baseURL})=>{
  const house=sampleHouse(),shapes=[[1280,960],[1280,720],[1280,720]];
  const answer=house.answer;house.answer=route=>{
   const camera=new URL(route.request().url()).searchParams.get('camera');if(camera==null)return answer(route);
   const [width,height]=shapes[camera];return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#9fb4bd"/><circle cx="50%" cy="50%" r="${height/2}" fill="#6d7355"/></svg>`});
  };
  await open(page,baseURL,house);
  for(const [width,height] of [[1407,840],[1280,672],[1920,1080]]){
   await page.setViewportSize({width,height});await expect(page.locator('.security-camera img:visible')).toHaveCount(3);
   await expect.poll(()=>page.locator('#securityCameras').evaluate(el=>el.style.getPropertyValue('--ratio-0'))).toBe('1.3333');
   const area=await page.locator('#securityCameras').boundingBox(),tiles=await Promise.all([0,1,2].map(n=>page.locator('.security-camera').nth(n).boundingBox()));
   for(const [n,[w,h]] of shapes.entries())expect(Math.abs(tiles[n].width/tiles[n].height-w/h),`${width} camera ${n}`).toBeLessThan(.02);
   expect(Math.abs(tiles[2].y+tiles[2].height-tiles[0].y-tiles[0].height)).toBeLessThan(2);
   const across=tiles[1].x+tiles[1].width-tiles[0].x;
   expect(across).toBeLessThanOrEqual(area.width+1);expect(tiles[0].height).toBeLessThanOrEqual(area.height+1);
   expect(area.width-across<2||area.height-tiles[0].height<2).toBe(true);
   expect(await page.locator('#securityWorkspace').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
   if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/fill-${width}.png`});
  }
 });
});
