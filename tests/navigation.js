// Shopping's two lists (to buy, pantry) share the Shopping tab, data-nav=lists: side by side from 1200px, behind tabs below that.
export async function openList(page,list){
 if(list==='tasks')return page.locator('[data-app=tasks]').first().click();
 // The Shopping tab reopens its remembered section (list or pantry).
 await page.locator('[data-nav=lists]').click();
}
export async function showList(page,view){
 const tab=page.locator('#shoppingTab-'+view);
 if(await tab.isVisible())await tab.click();
}


// Opens any destination by its data-app name.
export async function openApp(page,app){
 if(app==='tasks'||app==='shopping')return openList(page,app);
 await page.locator(`[data-app=${app}]`).first().click();
}
