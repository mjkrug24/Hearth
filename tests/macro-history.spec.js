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
