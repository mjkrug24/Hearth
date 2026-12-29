import {test,expect} from '@playwright/test';
import {openApp,openList} from './navigation.js';

// No main screen may scroll sideways, from small phones to the start of the wide layout. The check
// names whatever sticks out past the right edge, outside any element that scrolls on its own.
const day='2026-09-15';
const id=()=>crypto.randomUUID();
const home={
 tasks:[{id:id(),kind:'tasks',name:'Water the plants',due:day,done:false}],
 groceries:[{id:id(),kind:'groceries',name:'Milk',amount:2,unit:'cup',done:false}],
 pantry:[{id:id(),kind:'pantry',name:'Brown rice',amount:2,unit:'cup',expires:'2026-09-20'}],
};
async function overflow(page){
 return page.evaluate(()=>{
  const width=document.documentElement.clientWidth,out=[];
  if(document.documentElement.scrollWidth<=width+1)return [];
  for(const el of document.querySelectorAll('body *')){
   const box=el.getBoundingClientRect();
   if(box.width<1||box.height<1||box.right<=width+1)continue;
   let parent=el.parentElement,contained=false;
   while(parent&&parent!==document.body){if(/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)&&parent.getBoundingClientRect().right<=width+1){contained=true;break;}parent=parent.parentElement;}
   if(!contained)out.push((el.id?'#'+el.id:el.tagName.toLowerCase()+[...el.classList].map(name=>'.'+name).join(''))+' ends at '+Math.round(box.right)+'px');
  }
  return out.length?out.slice(0,5):['page is '+document.documentElement.scrollWidth+'px wide'];
 });
}
for(const width of [320,360,700,900])test(`main screens fit ${width}px without scrolling sideways`,async({page})=>{
 test.setTimeout(90000);
 await page.setViewportSize({width,height:800});
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(home=>{localStorage.setItem('hearth-guest','1');if(!localStorage.getItem('seeded')){localStorage.setItem('hearth-home',JSON.stringify(home));localStorage.setItem('seeded','yes');}},home);
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await expect(page.locator('#homeStatus')).toHaveText('Saved on this device');
 const problems=[];
 const check=async where=>{const found=await overflow(page);if(found.length)problems.push(where+': '+found.join(', '));};
 await check('Home');
 for(const view of ['month','week','day','schedule']){await openApp(page,'calendar');await page.selectOption('#viewSelect',view);await check('Calendar '+view);}
 await openList(page,'tasks');await check('Tasks');
 for(const view of ['today','week','recipes']){await openApp(page,'meals');await page.locator(`[data-meal-view=${view}]`).click();await check('Meals '+view);}
 await openList(page,'shopping');
 for(const list of ['list','pantry']){await page.locator('#shoppingTab-'+list).click();await check('Shopping '+list);}
 await openApp(page,'workouts');
 for(const section of ['plan','library','history']){await page.locator(`[data-workout-section=${section}]`).click();await check('Workouts '+section);}
 await page.locator('#mediaBtn, [data-app=media]').filter({visible:true}).first().click();await check('Media');
 expect(problems,problems.join('\n')).toEqual([]);
});
