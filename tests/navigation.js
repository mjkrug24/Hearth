// Shopping lives under the Shopping tab (data-nav=lists); Tasks sit in a panel on the Calendar page.
export async function openList(page,list){
 if(list==='tasks'){
  await page.locator('[data-app=calendar]').first().click();
  if(await page.locator('#tasksPanel').isHidden())await page.locator('#tasksToggle').click();
  return;
 }
 // The Shopping tab reopens its remembered section (list or pantry).
 await page.locator('[data-nav=lists]').click();
}

// Opens any destination by its data-app name.
export async function openApp(page,app){
 if(app==='tasks'||app==='shopping')return openList(page,app);
 await page.locator(`[data-app=${app}]`).first().click();
}
