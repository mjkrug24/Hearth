import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {openApp,openList} from './navigation.js';

// Automated accessibility checks (axe) on every main screen and the common dialogs, in
// light and dark themes. Serious and critical problems fail the test; the report names
// the rule, the elements and how to fix them.
const day='2026-09-15';
const id=()=>crypto.randomUUID();
const home={
 tasks:[{id:id(),kind:'tasks',name:'Water the plants',due:day,done:false},{id:id(),kind:'tasks',name:'Pay rent',due:'2026-09-18',done:false}],
 groceries:[{id:id(),kind:'groceries',name:'Milk',quantity:'1 gal',done:false},{id:id(),kind:'groceries',name:'Eggs',quantity:'12',done:false}],
 pantry:[{id:id(),kind:'pantry',name:'Rice',quantity:'2 lb',expires:'2026-09-20'}],
};
async function setup(page,theme){
 await page.clock.install({time:new Date(day+'T14:00:00Z')});
 await page.addInitScript(({home,theme})=>{localStorage.setItem('hearth-guest','1');localStorage.setItem('hearth-settings',JSON.stringify({theme}));if(!localStorage.getItem('seeded')){localStorage.setItem('hearth-home',JSON.stringify(home));localStorage.setItem('seeded','yes');}},{home,theme});
 await page.route('**/api/google/status',r=>r.fulfill({json:{configured:true,connected:false}}));
 await page.route('**/api/household',r=>r.fulfill({json:{shared:false,items:[]}}));
 await page.goto('/');await expect(page.locator('#homeStatus')).toHaveText('Saved on this device');
}
async function audit(page,where,include){
 let builder=new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']);
 if(include)builder=builder.include(include);
 const {violations}=await builder.analyze();
 return violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>`${where}: ${v.id} (${v.impact}) ${v.help}\n${v.nodes.slice(0,5).map(n=>'   '+n.target.join(' ')+(n.failureSummary?'\n     '+n.failureSummary.split('\n').slice(1,2).join(''):'')).join('\n')}`);
}

for(const theme of ['light','dark'])test(`main screens and dialogs pass accessibility checks (${theme})`,async({page})=>{
 test.setTimeout(120000);
 await setup(page,theme);const problems=[];
 problems.push(...await audit(page,'Home'));
 await openApp(page,'calendar');await page.selectOption('#viewSelect','month');problems.push(...await audit(page,'Calendar month'));
 await page.selectOption('#viewSelect','week');problems.push(...await audit(page,'Calendar week'));
 await page.selectOption('#viewSelect','schedule');problems.push(...await audit(page,'Calendar schedule'));
 await openList(page,'tasks');problems.push(...await audit(page,'Tasks','#tasksPanel'));
 await openApp(page,'calendar');await page.locator('.calendar-create').first().click();await expect(page.locator('#eventDialog')).toBeVisible();problems.push(...await audit(page,'New event dialog','#eventDialog'));await page.keyboard.press('Escape');
 for(const view of ['today','week','recipes']){await openApp(page,'meals');await page.locator(`[data-meal-view=${view}]`).click();problems.push(...await audit(page,'Meals '+view));}
 await openList(page,'shopping');for(const list of ['shopping','pantry']){const tab=page.locator(`[data-list-tab=${list}], #listTab-${list}`).first();if(await tab.count())await tab.click();problems.push(...await audit(page,'Shopping '+list));}
 await page.locator('#quickAddBtn').click();problems.push(...await audit(page,'Quick add','dialog[open]'));await page.keyboard.press('Escape');
 await page.locator('#quickAddBtn').click();await page.locator('#quickScan').click();await page.locator('#scanCode').fill('036000291452');await page.locator('#scanCodeForm button').click();
 await expect(page.locator('#scanFoodForm')).toBeVisible();problems.push(...await audit(page,'Scan food','dialog[open]'));await page.keyboard.press('Escape');
 await page.locator('#settingsBtn').click();problems.push(...await audit(page,'Settings','dialog[open]'));await page.keyboard.press('Escape');
 await page.locator('#mediaBtn, [data-app=media]').first().click();problems.push(...await audit(page,'Media'));
 expect(problems,problems.join('\n\n')).toEqual([]);
});
