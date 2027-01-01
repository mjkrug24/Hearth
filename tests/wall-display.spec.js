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

// What a 21" 1080p Android wall display leaves the page between its status and navigation bars.
test('a wall display shows whole weeks, one-row filters and short forms',async({page})=>{
 await page.setViewportSize({width:1280,height:672});
 await page.clock.install({time:new Date('2026-12-30T18:00:00Z')});
 await page.addInitScript(()=>{
  const event=(title,date,hour)=>({id:title+date,title,date,endDate:date,time:hour+':00',end:hour+':30'});
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-events',JSON.stringify(['2026-12-01','2026-12-30'].flatMap(date=>['Work','Lunch','Dentist','Dinner'].map((title,index)=>event(title,date,String(10+index))))));
 });
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await openApp(page,'calendar');await page.selectOption('#viewSelect','month');
 const content=await page.locator('#calendarContent').boundingBox();
 for(const day of ['2026-12-01','2026-12-30']){
  const cell=page.locator(`.day-cell[data-new-day="${day}"]`),box=await cell.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(content.y);expect(box.y+box.height).toBeLessThanOrEqual(content.y+content.height+1);
  await expect(cell.locator('.event-chip:visible')).toHaveCount(2);await expect(cell.locator('.more-events')).toHaveText('+2 more');
  const number=await cell.locator('.day-num').boundingBox(),more=await cell.locator('.more-events').boundingBox();
  expect(number.x+number.width).toBeLessThanOrEqual(more.x+1);
  expect(await cell.evaluate(el=>getComputedStyle(el).overflowY)).toBe('hidden');
 }
 await page.locator('.day-cell[data-new-day="2026-12-30"] .more-events').click();await expect(page.locator('#viewSelect')).toHaveValue('day');
 await openApp(page,'tasks');
 const [first,second]=await Promise.all([0,1].map(index=>page.locator('#taskForm>details').nth(index).boundingBox()));expect(first.y).toBe(second.y);
 await openApp(page,'meals');await page.click('#mealTab-recipes');
 const rows=await page.locator('#recipesPanel .recipe-filters :is(input,select)').evaluateAll(parts=>parts.map(part=>{const box=part.getBoundingClientRect();return box.y+box.height/2;}));
 expect(Math.max(...rows)-Math.min(...rows)).toBeLessThan(4);
 await openApp(page,'shopping');const amount=page.locator('#groceryForm [name=amount]');
 await expect(amount).toBeHidden();await page.fill('#groceryForm [name=name]','Rice');await expect(amount).toBeVisible();
 await page.fill('#pantryForm [name=name]','Rice');await expect(page.locator('#pantryForm [name=amount]')).toBeVisible();
});

test('a recipe opens with its button, ingredients and first steps in view',async({page})=>{
 await page.setViewportSize({width:1280,height:672});await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await openApp(page,'meals');await page.click('#mealTab-recipes');await page.locator('#recipeList [data-recipe]').first().click();
 const dialog=page.locator('#recipeDialog');await expect(dialog).toBeVisible();await page.waitForTimeout(400);
 const inView=async locator=>{const box=await locator.boundingBox(),edge=await dialog.boundingBox();return box.y>=edge.y&&box.y+box.height<=edge.y+edge.height+1;};
 expect(await inView(page.locator('#planRecipe'))).toBe(true);
 for(const item of await dialog.locator('.recipe-columns section').first().locator('li').all())expect(await inView(item)).toBe(true);
 expect(await inView(dialog.locator('.recipe-columns ol>li').nth(1))).toBe(true);
 // The photo is large, under the title on the left, and there is only one.
 const photo=await page.locator('#recipePhoto').boundingBox(),details=await page.locator('#recipeDetails').boundingBox();
 expect(photo.width).toBeGreaterThan(350);expect(photo.height).toBeGreaterThan(290);expect(photo.x+photo.width).toBeLessThan(details.x);await expect(page.locator('.recipe-hero')).toBeHidden();
 if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/recipe-screen.png'});
 // The tabs share the title's row without touching it or the close button.
 const [title,tabs,close]=await Promise.all(['#recipeTitle','#recipeIntent','#recipeDialog .dialog-heading [data-close]'].map(s=>page.locator(s).boundingBox()));
 expect(title.x+title.width).toBeLessThanOrEqual(tabs.x);expect(tabs.x+tabs.width).toBeLessThanOrEqual(close.x);
 // With meal prep open the form is longer than the screen; its button stays at the bottom.
 await page.locator('#recipePrep>summary').click();await page.waitForTimeout(200);expect(await inView(page.locator('#planRecipe'))).toBe(true);
 if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/r-prep.png'});
 await page.locator('#recipeIntent').getByText('Cook',{exact:true}).click();if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/r-cook.png'});
 await page.locator('#recipeIntent').getByText('Log eaten',{exact:true}).click();await page.locator('#logRecipeBtn').scrollIntoViewIfNeeded();expect(await inView(page.locator('#logRecipeBtn'))).toBe(true);
});
