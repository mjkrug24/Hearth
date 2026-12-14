import {test,expect} from '@playwright/test';

const today='2026-12-16';
const timed=(title,time,end)=>({id:crypto.randomUUID(),title,date:today,endDate:today,time,end});
const recipe=(name,minutes)=>({id:crypto.randomUUID(),kind:'recipes',name,minutes,servings:2,custom:true,ingredients:['rice'],
 portions:[{name:'rice',unit:'cup',amount:1}],steps:['Cook the rice.']});

async function setup(page,{events=[],recipes=[],connected=false}={}){
 await page.clock.install({time:new Date(today+'T20:00:00Z')});
 await page.addInitScript(({events,recipes})=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-events',JSON.stringify(events));
  localStorage.setItem('hearth-home',JSON.stringify({recipes}));
  localStorage.setItem('hearth-workouts-device',JSON.stringify({profile:{equipment:['dumbbells'],days:3,minutes:35},sessions:[]}));
 },{events,recipes});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:connected,connected}}));
 await page.route('**/api/household',route=>route.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');
}

test('Dinner draft accounts for events after opting in to calendar availability',async({page})=>{
 const recipes=[recipe('Fast rice dinner',15),recipe('Slow rice dinner',35)];
 await setup(page,{events:[timed('Busy evening','17:20','20:00')],recipes});
 await page.locator('[data-app=meals]').click();
 await page.locator('#draftTodayMeals').click();
 const dinner=page.locator(`[data-draft-key="${today}:dinner"]`);
 await expect(dinner.locator('option',{hasText:'Slow rice dinner'})).toHaveCount(1);
 await page.getByLabel('Plan dinner around my calendar').check();
 await expect(page.locator('#mealDraftCalendarStatus')).toContainText('calendar openings');
 await expect(dinner.locator('option',{hasText:'Slow rice dinner'})).toHaveCount(0);
 await expect(dinner.locator('option',{hasText:'Fast rice dinner'})).toHaveCount(1);
 await expect(page.locator('.meal-draft-row').filter({has:dinner})).toContainText('20 min free to cook');
 await expect(page.locator('[data-draft-key="2026-12-17:dinner"] option',{hasText:'Slow rice dinner'})).toHaveCount(1);
 await page.getByLabel('Plan dinner around my calendar').uncheck();
 await expect(dinner.locator('option',{hasText:'Slow rice dinner'})).toHaveCount(1);
});

test('Dinner planning checks connected calendar dates and keeps manual suggestions on failure',async({page})=>{
 const start='2026-12-16T06:00:00.000Z',end='2026-12-19T06:00:00.000Z';
 const recipeName='Slow rice dinner';
 let fail=false,checked=false;
 await page.route('**/api/google/events?*',route=>{
  const query=new URL(route.request().url()).searchParams;
  const isPlan=query.get('from')===start&&query.get('to')===end;
  if(isPlan)checked=true;
  if(isPlan&&fail)return route.fulfill({status:503,json:{error:'Calendar is unavailable'}});
  const calendar={id:'mine',name:'Personal',primary:true,accessRole:'owner'};
  const event={...timed('Busy evening','17:20','20:00'),googleCalendarId:'mine',googleEventId:'busy'};
  return route.fulfill({json:{calendars:[calendar],events:isPlan?[event]:[]}});
 });
 await setup(page,{recipes:[recipe(recipeName,35)],connected:true});
 await page.getByRole('button',{name:'Calendar',exact:true}).click();
 await expect(page.locator('#syncStatus')).toContainText('Synced');
 await page.locator('[data-app=meals]').click();
 await page.locator('#draftTodayMeals').click();
 const dinner=page.locator(`[data-draft-key="${today}:dinner"]`);
 await page.getByLabel('Plan dinner around my calendar').check();
 await expect(page.locator('#mealDraftCalendarStatus')).toContainText('calendar openings');
 await expect(dinner.locator('option',{hasText:recipeName})).toHaveCount(0);
 expect(checked).toBe(true);
 fail=true;
 await page.locator('#refreshMealDraft').click();
 await expect(page.locator('#mealDraftCalendarStatus')).toContainText('Suggestions use your chosen cooking time.');
 await expect(dinner.locator('option',{hasText:recipeName})).toHaveCount(1);
});

test('A free workout time prefills a new calendar event and saves only after review',async({page})=>{
 const existing=timed('Afternoon call','14:00','15:03');
 await setup(page,{events:[existing]});
 await page.locator('[data-app=workouts]').click();
 const find=page.locator('.workout-next').getByRole('button',{name:'Find calendar time'});
 await find.click();
 const editor=page.locator('#eventDialog');
 await expect(editor).toBeVisible();
 await expect(page.locator('#eventTitle')).toHaveValue('Workout');
 await expect(page.locator('#eventTime')).toHaveValue('15:05');
 await expect(page.locator('#eventEnd')).toHaveValue('15:40');
 const events=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-events')));
 expect(await events()).toHaveLength(1);
 await page.keyboard.press('Escape');
 await expect(editor).toBeHidden();
 await expect(find).toBeFocused();
 expect(await events()).toHaveLength(1);
 await find.click();
 await page.locator('#saveEventBtn').click();
 await expect(editor).toBeHidden();
 await expect.poll(async()=>(await events()).find(event=>event.title==='Workout')).toMatchObject({date:today,endDate:today,time:'15:05',end:'15:40'});
});
