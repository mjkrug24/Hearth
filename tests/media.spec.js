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
 const mediaTab=page.getByRole('button',{name:'Media',exact:true});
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
 await expect(tabs).toHaveCount(5);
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

test('Media shows private request status and viewing progress with independent refresh states',async({page,baseURL})=>{
 const project='https://example-media.supabase.co';
 const account={id:'media-owner',email:'owner@example.test'};
 const storageKey='hearth-supabase-auth:'+project;
 await page.addInitScript(({storageKey,account})=>{
  if(!localStorage.getItem('media-test-initialized')){
   localStorage.setItem(storageKey,JSON.stringify({
    token:'valid-session',refreshToken:'test-refresh',expiresAt:Math.floor(Date.now()/1000)+3600,record:account
   }));
   localStorage.setItem('media-test-initialized','1');
  }
 },{storageKey,account});
 await page.route('**/api/backend-config',route=>route.fulfill({json:{provider:'supabase',url:project,publicKey:'sb_publishable_media'}}));
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.route(project+'/**',route=>{
  const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Headers':'apikey, authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(route.request().url().endsWith('/hearth_snapshot'))return route.fulfill({headers,json:{
   household:{id:'media-home',name:'Home',owner:account.id},members:[account],items:[],events:[],settings:{},settingsVersion:null
  }});
  return route.fulfill({status:204,headers});
 });
 let requests=0;
 await page.route('**/api/media',route=>{
  expect(route.request().headers().authorization).toBe('Bearer valid-session');
  requests++;
  return route.fulfill({json:{
   requests:{status:'ready',items:[{title:'Requested movie',detail:'Movie',status:'Ready',href:'https://request.krugcloud.com/movie/123'}]},
   watching:requests===1?{status:'ready',items:[
    {title:'In-progress show',detail:'A new episode',progress:55,href:'https://app.plex.tv/desktop/#!/server/demo/details?key=123'}
   ]}:{status:'unavailable',items:[]}
  }});
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await page.getByRole('button',{name:'Media',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Request status'})).toBeVisible();
 await expect(page.locator('#mediaRequests')).toContainText('Ready');
 await expect(page.getByRole('link',{name:/In-progress show/})).toHaveAttribute('href',/app\.plex\.tv\/desktop/);
 await expect(page.getByRole('progressbar',{name:'55% watched'})).toHaveAttribute('value','55');
 await page.getByRole('button',{name:'Refresh media'}).click();
 await expect(page.locator('#mediaWatching')).toContainText('Plex is unavailable');
 await expect(page.locator('#mediaRequests')).toContainText('Requested movie');
 await page.locator('#pbAccountBtn').click();
 await page.locator('#pbDisconnectBtn').click();
 await page.locator('#authGuestBtn').click();
 await expect(page.locator('#mediaFeeds')).toBeHidden();
 await expect(page.locator('#mediaStatus')).toContainText('Sign in');
 await expect(page.locator('#mediaWorkspace .media-links a')).toHaveCount(5);
});
