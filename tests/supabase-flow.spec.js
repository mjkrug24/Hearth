import {test,expect} from '@playwright/test';

test('hosted Google sign-in and household writes work without a PocketBase server',async({page,baseURL})=>{
 const project='https://hearth-test.supabase.co';
 const account={id:'hosted-owner',email:'owner@example.com'};
 const cloud={items:[],settings:{},settingsVersion:null};
 let exchanged=false,offline=false;
 await page.route('**/api/backend-config',route=>offline?route.abort():route.fulfill({json:{provider:'supabase',url:project,publicKey:'sb_publishable_test'}}));
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:true}}));
 await page.route(project+'/**',async route=>{
  const request=route.request();
  const url=new URL(request.url());
  const headers={
   'Access-Control-Allow-Origin':new URL(baseURL).origin,
   'Access-Control-Allow-Headers':'apikey, authorization, content-type',
   'Access-Control-Allow-Methods':'GET, POST, OPTIONS'
  };
  if(offline)return route.abort();
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.pathname==='/auth/v1/authorize'){
   const returnTo=new URL(url.searchParams.get('redirect_to'));
   expect(returnTo.origin).toBe(new URL(baseURL).origin);
   expect(url.searchParams.get('provider')).toBe('google');
   expect(url.searchParams.get('code_challenge')).toBeTruthy();
   returnTo.searchParams.set('code','fake-auth-code');
   return route.fulfill({status:302,headers:{...headers,Location:returnTo.href}});
  }
  if(url.pathname==='/auth/v1/token'){
   const body=request.postDataJSON();
   expect(url.searchParams.get('grant_type')).toBe('pkce');
   expect(body.auth_code).toBe('fake-auth-code');
   expect(body.code_verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
   exchanged=true;
   return route.fulfill({headers,json:{access_token:'hosted-token',refresh_token:'hosted-refresh',expires_in:3600,user:account}});
  }
  expect(request.headers().authorization).toBe('Bearer hosted-token');
  if(url.pathname.endsWith('/hearth_snapshot')){
   return route.fulfill({headers,json:{household:{id:'house',name:'Hosted Hearth',owner:account.id},members:[account],events:[],...cloud}});
  }
  if(url.pathname.endsWith('/hearth_apply')){
   const op=request.postDataJSON().p_operation;
   expect(op.household).toBe('house');
   expect(op.operationId).toBeTruthy();
   const items=op.changes.map(({item})=>({...item,updated_at:'first-revision'}));
   cloud.items.push(...items);
   return route.fulfill({headers,json:{items,removed:[]}});
  }
  if(url.pathname.endsWith('/logout'))return route.fulfill({status:204,headers});
  return route.fulfill({status:404,headers,json:{message:'Unexpected mock request'}});
 });
 await page.goto('/');
 await expect(page.locator('#authGoogleBtn')).toBeVisible();
 await expect(page.locator('#authEmail')).toBeHidden();
 await page.click('#authGoogleBtn');
 await expect(page.locator('#authOverlay')).toBeHidden();
 await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 expect(exchanged).toBe(true);
 expect(new URL(page.url()).searchParams.has('code')).toBe(false);
 await page.click('#pbAccountBtn');
 await expect(page.locator('#pbUserEmail')).toHaveText(account.email);
 await expect(page.locator('#signInBtn')).toHaveText('Connect Google');
 await page.keyboard.press('Escape');
 await page.locator('[data-app=shopping]').click();
 await page.locator('#groceryForm [name=name]').fill('Olive oil');
 await page.locator('#groceryForm button.primary').click();
 await expect.poll(()=>cloud.items.map(item=>item.name)).toEqual(['Olive oil']);
 await page.reload();
 await expect(page.locator('#groceryList')).toContainText('Olive oil');
 await expect(page.locator('#homeStatus')).toHaveText('Household synced');
 offline=true;
 await page.reload();
 await expect(page.locator('#groceryList')).toContainText('Olive oil');
 await expect(page.locator('#pbAccountText')).toHaveText('owner');
 await expect(page.locator('#homeStatus')).toContainText('Sync needs attention');
});
