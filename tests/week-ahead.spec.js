import {test,expect} from '@playwright/test';
import {recipes} from '../recipes.js';

async function setup(page,width){
 await page.setViewportSize({width,height:900});
 await page.clock.install({time:new Date('2026-09-14T15:00:00Z')});
 const meal={id:crypto.randomUUID(),kind:'meals',name:recipes[0].name,recipeId:recipes[0].id,recipeSnapshot:recipes[0],servings:2,due:'2026-09-15',done:false};
 const event=(title,date,time)=>({id:crypto.randomUUID(),title,date,endDate:date,time,end:'23:00'});
 const events=[event('Today only','2026-09-14','10:00'),...['A','B','C','D','E'].map((name,i)=>event('Busy '+name,'2026-09-16','1'+i+':00')),event('Too far out','2026-09-22','10:00')];
 await page.addInitScript(({meal,events,task})=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-home',JSON.stringify({tasks:[task],meals:[meal],groceries:[],pantry:[]}));localStorage.setItem('hearth-events',JSON.stringify(events));},{meal,events,task:{id:crypto.randomUUID(),kind:'tasks',name:'Change filter',due:'2026-09-17'}});
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
}

test('Wide Home shows the seven days after today, and each day opens in the calendar',async({page})=>{
 await setup(page,1280);
 const days=page.locator('.week-day');
 await expect(days).toHaveCount(7);
 await expect(days.first().locator('.week-meal')).toHaveText(recipes[0].name);
 await expect(days.first().locator('.week-plan-meal')).toHaveCount(0);
 await expect(days.nth(1).locator('.event-chip')).toHaveCount(3);
 await expect(days.nth(1).locator('.week-more')).toHaveText('+2 more');
 await expect(days.nth(2).locator('.week-task')).toHaveText('Change filter');
 await expect(page.locator('.today-week')).not.toContainText('Today only');
 await expect(page.locator('.today-week')).not.toContainText('Too far out');
 await expect(page.locator('.home-cooking')).toBeHidden();

 await page.getByRole('button',{name:'Plan a meal for Friday, September 18'}).click();
 await expect(page.locator('#pickerDialog')).toBeVisible();
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Wed 16, open in the calendar'}).click();
 await expect(page.locator('#calendarWorkspace')).toBeVisible();
 await expect(page.locator('#miniGrid [data-day="2026-09-16"]')).toHaveClass(/selected/);
});

test('Phones keep the short Coming up card instead of the week',async({page})=>{
 await setup(page,390);
 await expect(page.locator('.home-cooking')).toContainText(recipes[0].name);
 await expect(page.locator('.today-week')).toBeHidden();
});
