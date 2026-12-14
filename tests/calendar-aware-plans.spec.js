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

test('Shorten today fits a smaller calendar gap and logs only rated sets from the short workout',async({page})=>{
 await setup(page,{events:[timed('Call','14:00','15:00'),timed('Dinner and errands','15:20','21:00')]});
 await page.locator('[data-app=workouts]').click();
 const next=page.locator('.workout-next');
 await expect(next).toContainText('About 35 min');
 await next.getByRole('button',{name:'Shorten today'}).click();
 await expect(next).toContainText('About 20 min');
 await expect(next.getByRole('button',{name:'Use full workout'})).toBeFocused();
 await next.getByRole('button',{name:'Find calendar time'}).click();
 await expect(page.locator('#eventDialog')).toBeVisible();
 await expect(page.locator('#eventTime')).toHaveValue('15:00');
 await expect(page.locator('#eventEnd')).toHaveValue('15:20');
 await page.keyboard.press('Escape');
 await next.getByRole('button',{name:'Log this workout'}).click();
 await expect(page.locator('#workoutDialogTitle')).toHaveText('Log short workout');
 await expect(page.locator('#workoutSessionExercises [data-workout-entry]')).toHaveCount(3);
 await expect(page.locator('#workoutSessionExercises .workout-effort').first()).toHaveValue('');
 await page.locator('#workoutSessionExercises .workout-effort').first().selectOption('7');
 await page.getByRole('button',{name:'Save completed sets'}).click();
 await expect(page.locator('#workoutDialog')).toBeHidden();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-workouts-device')));
 expect(saved.profile.minutes).toBe(35);
 expect(saved.sessions[0].entries).toHaveLength(1);
 expect(saved.sessions[0].entries[0].sets).toHaveLength(1);
 await expect(next).toContainText('About 35 min');
});

test('Workout refresh keeps exercise details and focus while a calendar check is pending',async({page})=>{
 const calendar={id:'mine',name:'Personal',primary:true,accessRole:'owner'};
 const busy={...timed('Call','14:00','15:03'),googleCalendarId:'mine',googleEventId:'call'};
 let notes='',checks=0,finishCheck;
 const checkGate=new Promise(resolve=>{finishCheck=resolve;});
 await page.addInitScript(()=>localStorage.setItem('hearth-pb-auth',JSON.stringify({token:'test-token',record:{id:'owner',email:'owner@example.com'}})));
 await page.route('**/api/realtime*',route=>route.abort());
 await page.route('**/api/hearth/settings',route=>route.fulfill({json:{}}));
 await page.route('**/api/hearth/snapshot',route=>route.fulfill({json:{
  household:{id:'shared-home',name:'Home',owner:'owner'},members:[{id:'owner',email:'owner@example.com'}],items:[],events:[],
  settings:{workouts:{profile:{equipment:['dumbbells'],days:3,minutes:35,notes},sessions:[]}}
 }}));
 await page.route('**/api/google/events?*',async route=>{
  const params=new URL(route.request().url()).searchParams;
  if(params.get('from')==='2026-12-16T06:00:00.000Z'&&params.get('to')==='2026-12-17T06:00:00.000Z'){
   checks++;await checkGate;
  }
  return route.fulfill({json:{calendars:[calendar],events:[busy]}});
 });
 await setup(page,{connected:true});
 await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 await page.locator('[data-app=workouts]').click();
 const next=page.locator('.workout-next'),help=next.locator('.exercise-help').first();
 await help.locator('summary').click();
 await next.getByRole('button',{name:'Find calendar time'}).click();
 const checking=next.getByRole('button',{name:'Checking calendar…'});
 await expect(checking).toBeFocused();
 await expect(checking).toHaveAttribute('aria-disabled','true');
 notes='Please review this note.';
 await page.clock.fastForward(16000);
 await expect(page.locator('#workoutPlan')).toContainText('did not map to an exercise filter');
 await expect(help).toHaveAttribute('open','');
 await expect(checking).toBeFocused();
 await expect(checking).toHaveAttribute('aria-disabled','true');
 await page.keyboard.press('Enter');
 expect(checks).toBe(1);
 finishCheck();
 await expect(page.locator('#eventDialog')).toBeVisible();
 await expect(page.locator('#eventTime')).toHaveValue('15:05');
 await page.keyboard.press('Escape');
 await expect(next.getByRole('button',{name:'Find calendar time'})).toBeFocused();
});
