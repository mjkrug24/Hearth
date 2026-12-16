import {test,expect} from '@playwright/test';

const lift=(...sets)=>({exerciseId:'dumbbell-floor-press',sets});
const hold=(reps,effort)=>({exerciseId:'custom',name:'Suitcase hold',pattern:'core',measure:'seconds',sets:[{reps,effort,load:0}]});
const set=(reps,load,effort)=>({reps,load,effort});

test('Progress compares actual sets, counts unique training days, and filters the workout log',async({page})=>{
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:new Date('2026-12-15T18:00:00Z')});
 const sessions=[
  {id:'latest',date:'2026-12-14',recordedAt:'2',entries:[lift(set(8,45,7),set(15,30,6),{reps:5,load:25,completed:true}),hold(45,6),{exerciseId:'wall-pushup',sets:[{reps:12,completed:true}]}]},
  {id:'same-day',date:'2026-12-14',recordedAt:'1',entries:[hold(32,5)]},
  {id:'previous',date:'2026-12-08',entries:[lift(set(12,35,6))]},
  {id:'older',date:'2026-11-10',entries:[hold(60,7)]},
  {id:'future',date:'2026-12-16',entries:[lift(set(20,90,8))]},
 ];
 await page.addInitScript(sessions=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-workouts-device',JSON.stringify({profile:{equipment:['dumbbells']},sessions}));
 },sessions);
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.goto('/');
 await page.locator('[data-app=workouts]').click();
 await page.locator('#workoutHistoryTab').click();
 expect(errors).toEqual([]);

 const highlights=page.locator('#workoutTrendHighlights');
 await expect(page.locator('.workout-frequency-total')).toContainText('2 training days');
 await expect(page.locator('.workout-frequency-chart .workout-frequency-value')).toHaveText(['0','0','1','1']);
 await expect(highlights.locator('dd')).toHaveText(['45 lb × 8 reps','35 lb × 12 reps','45 lb × 8 reps']);
 const trend=page.locator('#workoutTrendChart');
 await expect(trend.locator('figcaption')).toContainText('Last 2 training daysHeaviest weight, lb');
 await expect(trend.locator('.column-chart-value')).toHaveText('45');
 await expect(trend.getByRole('img')).toHaveCount(2);
 await trend.getByRole('img',{name:/Monday, Dec 14: 45 lb, 3 sets/}).focus();
 await expect(trend.locator('.column-chart-tip')).toContainText('45 lb');
 await page.locator('#workoutTrends summary').click();
 await expect(page.locator('#workoutTrendTable tbody tr').first()).toContainText('6.5/10');
 await page.locator('#workoutTrendExercise').selectOption('wall-pushup');
 await expect(highlights.locator('dd')).toHaveText(['12 reps','—','12 reps']);
 await expect(trend.locator('figure')).toHaveCount(0);
 await expect(page.locator('#workoutTrendTable tbody tr td').last()).toHaveText('—');
 await page.locator('#workoutTrendExercise').selectOption('custom:seconds:suitcase hold');
 await expect(highlights.locator('dd')).toHaveText(['45 sec','60 sec','60 sec']);
 await expect(highlights).toContainText('Longest hold');
 await expect(trend.locator('figcaption')).toContainText('Longest hold, seconds');

 const search=page.getByRole('searchbox',{name:'Find a workout'});
 await search.fill('suitcase');
 await expect(search).toBeFocused();
 await expect(page.locator('.workout-history-session')).toHaveCount(3);
 await page.getByLabel('Date range').selectOption('30');
 await expect(page.locator('.workout-history-session')).toHaveCount(2);
 const latest=page.locator('.workout-history-session').filter({has:page.locator('[data-workout-history-details="latest"]')});
 await latest.locator('summary').click();
 await expect(latest).toContainText('45 lb × 8 reps');
 await expect(latest.getByRole('button',{name:'Repeat workout'})).toBeVisible();
 await expect(latest.getByRole('button',{name:'Save as routine'})).toBeVisible();
 for(const width of [320,390,820,1440]){
  await page.setViewportSize({width,height:844});
  expect(await page.locator('#workoutWorkspace').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 }
});
