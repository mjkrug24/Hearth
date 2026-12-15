// Tasks and Shopping live under the Lists tab. Opens one, keeping its remembered section.
export async function openList(page,list){
 await page.locator('[data-nav=lists]').click();
 if(await page.locator(`#homeWorkspace[data-screen=${list}]`).count())return;
 await page.locator(list==='tasks'?'#listTab-tasks':'#shoppingTab-list').click();
}

// Opens any destination by its data-app name.
export async function openApp(page,app){
 if(app==='tasks'||app==='shopping')return openList(page,app);
 await page.locator(`[data-app=${app}]`).first().click();
}
