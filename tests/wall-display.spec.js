import {test,expect} from '@playwright/test';
import {openApp} from './navigation.js';

// A 1080p touch wall display in landscape, at the page sizes Android's display scaling can give it.
test.use({hasTouch:true,isMobile:true});
const day='2026-09-15',events=['Breakfast','Dentist','Dinner'].map((title,i)=>({id:'e'+i,title,date:day,endDate:day,time:`${10+i}:00`,end:`${11+i}:00`}));
for(const [width,height] of [[1920,1080],[1280,720],[960,540]])test(`calendar works by touch at ${width}x${height}`,async({page})=>{
 await page.setViewportSize({width,height});
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(events=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-events',JSON.stringify(events));},events);
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await openApp(page,'calendar');await page.selectOption('#viewSelect','month');
 // Saturday used to run under the calendar card.
 const sidebar=await page.locator('#sidebar').boundingBox(),saturday=await page.locator('#miniGrid button').nth(6).boundingBox();
 expect(saturday.x+saturday.width).toBeLessThanOrEqual(sidebar.x+sidebar.width);
 expect(saturday.height).toBeGreaterThanOrEqual(44);
 const today=page.locator('.day-cell.today');await today.scrollIntoViewIfNeeded();
 expect((await today.locator('.event-chip').first().boundingBox()).height).toBeGreaterThanOrEqual(30);
 // The last entry, or "+N more", ends inside its day.
 const [cell,last]=await today.evaluate(el=>[el.getBoundingClientRect().bottom,Math.max(...[...el.children].map(c=>c.getBoundingClientRect().bottom))]);
 expect(last).toBeLessThanOrEqual(cell+1);
});
