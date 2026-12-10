import {test,expect} from '@playwright/test';

const services={
 Plex:'https://app.plex.tv/desktop',
 Overseerr:'https://request.krugcloud.com/',
 Radarr:'https://radarr.krugcloud.com/',
 Sonarr:'https://sonarr.krugcloud.com/',
 Booknook:'https://booknook.krugcloud.com/'
};

test('Media keeps the workspace open while launching services and remembers the selected tab',async({page,context})=>{
 await page.addInitScript(()=>localStorage.setItem('hearth-guest','1'));
 await page.route('**/api/backend-config',route=>route.fulfill({json:{provider:'pocketbase'}}));
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await context.route(services.Plex,route=>route.fulfill({contentType:'text/html',body:'<title>Plex fixture</title>'}));
 await page.goto('/');

 const nav=page.getByRole('navigation',{name:'Workspace'});
 const mediaTab=nav.getByRole('button',{name:'Media',exact:true});
 const workspace=page.locator('#mediaWorkspace');
 await mediaTab.click();
 await expect(mediaTab).toHaveAttribute('aria-current','page');
 await expect(workspace.getByRole('heading',{name:'Media',exact:true})).toBeVisible();
 await expect(workspace.getByRole('link')).toHaveCount(Object.keys(services).length);
 for(const [name,url] of Object.entries(services)){
  const link=workspace.getByRole('link',{name:new RegExp(`\\b${name}\\b`,'i')});
  await expect(link).toHaveAttribute('href',url);
  await expect(link).toHaveAttribute('target','_blank');
  await expect(link).toHaveAttribute('rel',/\bnoopener\b/);
  await expect(link).toHaveAttribute('rel',/\bnoreferrer\b/);
 }

 const popupPromise=context.waitForEvent('page');
 await workspace.getByRole('link',{name:/\bPlex\b/i}).press('Enter');
 const popup=await popupPromise;
 await expect(popup).toHaveTitle('Plex fixture');
 expect(await popup.evaluate(()=>window.opener)).toBeNull();
 await popup.close();
 await expect(workspace).toBeVisible();

 await nav.getByRole('button',{name:'Home',exact:true}).click();
 await expect(workspace).toBeHidden();
 await mediaTab.click();
 await page.reload();
 await expect(mediaTab).toHaveAttribute('aria-current','page');
 await expect(workspace).toBeVisible();

 const tabs=nav.getByRole('button');
 await expect(tabs).toHaveCount(7);
 for(const width of [320,768,1440]){
  await page.setViewportSize({width,height:844});
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
   const layout=await tabs.evaluateAll(elements=>elements.map(element=>{
    const {left,right,top,bottom}=element.getBoundingClientRect();
    return {left,right,top,bottom};
   }));
   expect(layout.every(rect=>rect.left>=0&&rect.right<=width&&rect.bottom<=844)).toBe(true);
   expect(new Set(layout.map(rect=>Math.round(rect.top))).size).toBe(1);
   if(width<=1280)expect(layout.every(rect=>rect.top>844-88)).toBe(true);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 }
});
