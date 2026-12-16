import {test,expect} from '@playwright/test';

test('The food log shows the last 7 days of calories with a tooltip and a table view',async({page})=>{
 const logs=[['2026-09-10',2100,105],['2026-09-15',1250,62]].map(([date,calories,protein],index)=>({id:'l'+index,date,name:'Meals',macros:{protein,carbs:100,fat:40,calories}}));
 await page.clock.install({time:new Date('2026-09-15T18:00:00Z')});
 await page.addInitScript(logs=>{
  localStorage.setItem('hearth-guest','1');
  localStorage.setItem('hearth-macro-targets-device',JSON.stringify({protein:130,carbs:200,fat:65}));
  localStorage.setItem('hearth-macro-logs-device',JSON.stringify(logs));
 },logs);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 const chart=page.locator('#macroWeek .column-chart');
 await expect(chart).toContainText('Last 7 days');
 await expect(chart.locator('figcaption span')).toHaveText('Average 1,675 kcal · 84 g protein over 2 logged days');
 await expect(chart.locator('.column-chart-target')).toContainText('Target 1,905');
 await expect(chart.locator('.column-chart-value')).toHaveText('1,250');
 const tip=chart.locator('.column-chart-tip');
 await expect(tip).toBeHidden();
 await chart.getByRole('img',{name:'Thursday, Sep 10: 2,100 kcal, 105 g protein'}).hover();
 await expect(tip).toBeVisible();
 await expect(tip).toContainText('2,100 kcal');
 await chart.getByRole('img',{name:/Tuesday, Sep 15/}).focus();
 await expect(tip).toContainText('1,250 kcal');
 await chart.getByText('Show as table').click();
 await expect(chart.locator('tbody tr')).toHaveCount(7);
 await expect(chart.locator('tbody tr').nth(1)).toContainText('2,100');
});

test('An empty day offers to copy the day before’s food, once',async({page})=>{
 const logs=[
  {id:'a',date:'2026-09-14',name:'Overnight oats',servings:1,macros:{protein:20,carbs:60,fat:10},createdAt:'2026-09-14T08:00:00.000Z'},
  {id:'b',date:'2026-09-14',name:'Chicken chili',servings:1,mealId:'meal-1',macros:{protein:40,carbs:35,fat:12},createdAt:'2026-09-14T12:00:00.000Z'},
 ];
 await page.clock.install({time:new Date('2026-09-15T18:00:00Z')});
 await page.addInitScript(logs=>{
  localStorage.setItem('hearth-guest','1');
  if(!localStorage.getItem('logs-seeded')){localStorage.setItem('logs-seeded','1');localStorage.setItem('hearth-macro-logs-device',JSON.stringify(logs));}
 },logs);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=meals]').first().click();
 const list=page.locator('#macroLogList');
 await expect(list).toContainText('No food logged for this day.');
 await list.getByRole('button',{name:'Copy yesterday’s food (2 items)'}).click();
 await expect(page.locator('#toast')).toHaveText('Copied 2 items to this day.');
 await expect(list.locator('.macro-log-row strong')).toHaveText(['Chicken chili','Overnight oats']);
 await expect(list.getByRole('button',{name:/Copy/})).toHaveCount(0);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-macro-logs-device')));
 const today=saved.filter(entry=>entry.date==='2026-09-15');
 expect(today).toHaveLength(2);
 expect(today.every(entry=>!entry.mealId&&!['a','b'].includes(entry.id))).toBe(true);

 // Yesterday already has food, and the day before it has none, so neither offers a copy.
 await page.locator('#macroDayPrev').click();
 await expect(list.getByRole('button',{name:/Copy/})).toHaveCount(0);
 await page.locator('#macroDayPrev').click();
 await expect(list).toContainText('No food logged for this day.');
 await expect(list.getByRole('button',{name:/Copy/})).toHaveCount(0);
});
