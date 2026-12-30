// Signs in a pretend household account and answers for Security with sample alarms and pictures.
export async function signedIn(page,baseURL,{security}){
 const project='https://example-security.supabase.co',account={id:'owner',email:'owner@example.test'};
 await page.addInitScript(({key,account})=>{
  if(localStorage.getItem('fixture'))return;localStorage.setItem('fixture','1');
  localStorage.setItem(key,JSON.stringify({token:'valid-session',refreshToken:'test-refresh',expiresAt:Math.floor(Date.now()/1000)+360000,record:account}));
 },{key:'hearth-supabase-auth:'+project,account});
 await page.route('**/api/backend-config',route=>route.fulfill({json:{provider:'supabase',url:project,publicKey:'sb_publishable_security'}}));
 await page.route('**/api/google/status',route=>route.fulfill({json:{connected:false,configured:false}}));
 await page.route(project+'/**',route=>{
  const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Headers':'apikey, authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(route.request().url().endsWith('/hearth_snapshot'))return route.fulfill({headers,json:{household:{id:'security-home',name:'Home',owner:account.id},members:[account],items:[],events:[],settings:{},settingsVersion:null}});
  return route.fulfill({status:204,headers});
 });
 await page.route(url=>url.pathname==='/api/security',security);
}
const sky=['#9fb4bd','#c9b99a','#b9c3a6'];
export const samplePicture=n=>({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="${sky[n%3]}"/><rect y="430" width="1280" height="290" fill="#6d7355"/><path d="M${300+n*160} 430v-190l170-120 170 120v190z" fill="#efe8d8"/><rect x="${430+n*160}" y="300" width="80" height="130" fill="#7a5a3c"/><text x="40" y="680" font-family="sans-serif" font-size="34" fill="#fff">Sample picture</text></svg>`});
export function sampleHouse(){
 const house={alarms:[{id:0,name:'Away',state:'disarmed'},{id:1,name:'Night',state:'disarmed'}],cameras:['Front Doorbell','Living Room','Tapo'].map((name,id)=>({id,name})),sent:[],pictures:0,dark:new Set(),fail:null};
 house.answer=route=>{
  const request=route.request(),camera=new URL(request.url()).searchParams.get('camera');
  if(request.headers().authorization!=='Bearer valid-session')return route.fulfill({status:401,json:{error:'Sign in to see Security.'}});
  if(house.fail)return route.fulfill({status:502,json:{error:house.fail}});
  if(camera!=null){house.pictures++;return house.dark.has(Number(camera))?route.fulfill({status:502,json:{error:'No picture from this camera.'}}):route.fulfill(samplePicture(Number(camera)));}
  if(request.method()==='POST'){
   const body=request.postDataJSON();house.sent.push(body);
   if(body.action==='arm')house.alarms[body.alarm].state='arming';
   else if(body.pin!=='4826')return route.fulfill({status:403,json:{error:'That PIN isn’t right.'}});
   else for(const alarm of house.alarms)alarm.state='disarmed';
  }
  return route.fulfill({json:{status:'ready',alarms:house.alarms,cameras:house.cameras}});
 };
 return house;
}
