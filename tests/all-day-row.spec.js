import {test,expect} from '@playwright/test';

const day='2026-12-14';
async function open(page,size,view='week'){
 await page.setViewportSize(size);await page.clock.install({time:new Date(day+'T18:00:00Z')});
 await page.addInitScript(day=>{
  localStorage.setItem('hearth-guest','1');
  if(localStorage.getItem('hearth-home'))return;
  const task=(index,due,done=false)=>({id:'t'+due+index,kind:'tasks',name:`Household task number ${index}`,due,done});
  localStorage.setItem('hearth-home',JSON.stringify({tasks:[task(0,day,true),...Array.from({length:20},(_,index)=>task(index+1,day)),...[1,2,3].map(index=>task(index,'2026-12-15')),...[1,2,3,4].map(index=>task(index,'2026-12-16'))]}));
 },day);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');await page.locator('[data-app=calendar]').first().click();await page.selectOption('#viewSelect',view);
}
const height=page=>page.locator('.timeline-header').evaluate(node=>node.offsetHeight);
for(const [name,size] of [['desktop',{width:1440,height:900}],['phone',{width:390,height:844}]])test(`A busy day keeps the all-day row short in the week (${name})`,async({page})=>{
 await open(page,size);
 const columns=page.locator('.all-day'),busy=columns.nth(1),more=busy.locator('[data-all-day]');
 await expect(busy.locator('.cal-task')).toHaveCount(2);await expect(more).toHaveText('+19 more');
 await expect(columns.nth(2).locator('.cal-task')).toHaveCount(3);await expect(columns.nth(2).locator('[data-all-day]')).toHaveCount(0);
 await expect(columns.nth(3).locator('[data-all-day]')).toHaveText('+2 more');
 // Finished tasks give up their place first.
 await expect(busy.locator('.cal-task.done')).toHaveCount(0);
 const closed=await height(page);expect(closed).toBeLessThan(size.height*.26);
 await more.focus();await page.keyboard.press('Enter');
 await expect(busy.locator('.cal-task')).toHaveCount(21);await expect(more).toHaveText('Show less');await expect(more).toBeFocused();
 expect(await height(page)).toBeLessThan(size.height*.6);await expect(more).toBeInViewport();
 await more.click();expect(await height(page)).toBe(closed);
 // Opening it lasts for that week only.
 await more.click();await page.click('#nextBtn');await expect(page.locator('[aria-expanded=true][data-all-day]')).toHaveCount(0);
});
test('The day view does the same',async({page})=>{
 await open(page,{width:1280,height:800},'day');
 await expect(page.locator('.all-day .cal-task')).toHaveCount(2);await page.locator('[data-all-day]').click();await expect(page.locator('.all-day .cal-task')).toHaveCount(21);
});
