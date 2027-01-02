import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {recipes} from '../recipes.js';

// Run against disposable PostgreSQL in-process. Only the Supabase Auth interface is simulated.
const {PGlite}=await import(process.env.HEARTH_PGLITE_MODULE
 ? pathToFileURL(process.env.HEARTH_PGLITE_MODULE).href : '@electric-sql/pglite');
const db=new PGlite();
const migration=await readFile(new URL('../supabase/migrations/20261204000000_hearth.sql',import.meta.url),'utf8');
const importMigration=await readFile(new URL('../supabase/migrations/20261204000001_import.sql',import.meta.url),'utf8');
const notifyMigration=await readFile(new URL('../supabase/migrations/20261231000000_notifications.sql',import.meta.url),'utf8');
const biweeklyMigration=await readFile(new URL('../supabase/migrations/20270101000000_every_other_week.sql',import.meta.url),'utf8');
const pinMigration=await readFile(new URL('../supabase/migrations/20270101000001_pin_attempts.sql',import.meta.url),'utf8');
const faceMigration=await readFile(new URL('../supabase/migrations/20270101000002_face_pages.sql',import.meta.url),'utf8');
const importTest=await readFile(new URL('../tests/supabase-import.sql',import.meta.url),'utf8');
const users=['owner','partner','stranger','unverified'].map((name,index)=>({name,id:`00000000-0000-4000-8000-00000000000${index+1}`}));
const [owner,partner,stranger,unverified]=users;

try{
 await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, banned_until timestamptz);
  create function auth.uid() returns uuid language sql as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 `);
 for(const {name,id} of users)await db.query('insert into auth.users values ($1,$2,$3,null)',[
  id,`${name}@example.com`,name==='unverified'?null:'2026-12-01T00:00:00Z',
 ]);
 await db.exec(migration);
 await db.exec(importMigration);
 await db.exec(importTest);
 await db.exec(notifyMigration);
 await db.exec(biweeklyMigration);
 await db.exec(pinMigration);
 // Only what Hearth uses of Supabase Realtime: messages sent from the database land in a table that decides who may listen.
 await db.exec(`create schema realtime;grant usage on schema realtime,auth to authenticated,anon;
  create table realtime.messages (topic text, extension text, event text, payload jsonb, private boolean);
  alter table realtime.messages enable row level security;grant select,insert on realtime.messages to authenticated,anon;
  create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic',true) $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as
   $$ insert into realtime.messages values (topic,'broadcast',event,payload,private) $$;`);
 await db.exec(faceMigration);

 const actingAs=(user,statement,values=[])=>db.transaction(async tx=>{
  await tx.exec(user?'set local role authenticated':'set local role anon');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user?.id||'']);
  return tx.query(statement,values);
 });
 const rpc=async (user,statement,values)=> (await actingAs(user,`select public.${statement} as data`,values)).rows[0].data;
 const snapshot=user=>rpc(user,'hearth_snapshot()');
 const apply=(user,operation)=>rpc(user,'hearth_apply($1::jsonb)',[JSON.stringify(operation)]);
 const save=(user,expectedVersion,settings,operationId=crypto.randomUUID())=>rpc(user,'hearth_save_settings($1::jsonb)',[
  JSON.stringify({protocol:1,operationId,expectedVersion,settings}),
 ]);
 const invite=user=>rpc(user,'hearth_invite()');
 const join=(user,code)=>rpc(user,'hearth_join($1)',[code]);
 const op=(home,collection,changes,expected=[])=>({household:home.id,collection,changes,expected,operationId:crypto.randomUUID()});
 const pantry=(id,amount)=>({id,kind:'pantry',name:id,unit:'cup',amount});

 await assert.rejects(snapshot(null),{code:'42501'});
 await assert.rejects(snapshot(unverified),{code:'PT403'});
 await assert.rejects(actingAs(owner,'select data from hearth_private.settings'),{code:'42501'});
 await assert.rejects(actingAs(owner,'select hearth_private.home_for($1)',[stranger.id]),{code:'42501'});

 const ownerHome=(await snapshot(owner)).household;
 const partnerHome=(await snapshot(partner)).household;
 assert.equal(ownerHome.owner,owner.id);
 assert.equal((await snapshot(owner)).household.id,ownerHome.id);
 assert.equal((await snapshot(owner)).settingsVersion,null);
 const rice=op(ownerHome,'items',[{item:pantry('rice',3)}]);
 const result=await apply(owner,rice);
 assert.equal(result.items[0].amount,3);
 assert.deepEqual(await apply(owner,rice),result);
 assert.deepEqual((await snapshot(owner)).items,result.items);
 await assert.rejects(apply(stranger,rice),{code:'PT400'});
 assert.deepEqual((await snapshot(stranger)).items,[]);
 await assert.rejects(apply(owner,op(ownerHome,'items',[{item:pantry('beans',2)}])),{code:'PT409'});
 const version=result.items.map(({id,updated_at})=>({id,updated_at}));
 await assert.rejects(apply(owner,op(ownerHome,'items',[
  {item:pantry('beans',2)},{item:pantry('bread',-1)},
 ],version)),{code:'PT400'});
 assert.deepEqual((await snapshot(owner)).items,result.items);
 const meal={id:'meal',kind:'meals',name:recipes[0].name,due:'2026-12-04',servings:2,recipeSnapshot:recipes[0]};
 const invalidMeal={...meal,recipeSnapshot:{...meal.recipeSnapshot,minutes:'unknown'}};
 await assert.rejects(apply(owner,op(ownerHome,'items',[{item:invalidMeal}],version)),{code:'PT400'});
 const mealResult=await apply(owner,op(ownerHome,'items',[{item:meal}],version));
 assert.deepEqual(mealResult.items[0].recipeSnapshot,recipes[0]);
 const tomato=await apply(partner,op(partnerHome,'items',[{item:pantry('tomato',1)}]));
 const event={id:'private-event',title:'Private',date:'2026-12-02',endDate:'2026-12-02',time:'09:00',end:'10:00',allDay:false};
 await assert.rejects(apply(owner,op(ownerHome,'events',[{item:{...event,end:'08:30'}}])),{code:'PT400'});
 const eventResult=await apply(owner,op(ownerHome,'events',[{item:event}]));
 const initialSettings=await save(owner,null,{theme:'dark',destination:'home'});
 assert.deepEqual(initialSettings.settings,{theme:'dark'});
 assert.equal(typeof initialSettings.settingsVersion,'string');
 await assert.rejects(save(owner,null,{theme:'light'}),{code:'PT409'});
 const personalOpId=crypto.randomUUID();
 const savedWorkout=await save(owner,initialSettings.settingsVersion,{workouts:{sessions:[{id:'session-one'}]}},personalOpId);
 const newer=await save(owner,savedWorkout.settingsVersion,{workouts:{sessions:[]}});
 assert.deepEqual(await save(owner,initialSettings.settingsVersion,{workouts:{sessions:[{id:'session-one'}]}},personalOpId),newer);

 const {code,expiresInHours}=await invite(owner);
 assert.equal(code.length,32);assert.equal(expiresInHours,24);
 assert.deepEqual(await join(partner,code),{joined:true});
 await assert.rejects(join(stranger,code),{code:'PT400'});
 await assert.rejects(invite(partner),{code:'PT403'});
 await assert.rejects(apply(partner,op(partnerHome,'items',[{item:pantry('oats',3)}])),{code:'PT400'});
 const partnerSnapshot=await snapshot(partner);
 assert.equal(partnerSnapshot.household.id,ownerHome.id);
 assert.deepEqual(partnerSnapshot.members.map(user=>user.id),[owner.id,partner.id]);
 assert.deepEqual(partnerSnapshot.items.map(item=>item.id),['meal','rice','tomato']);
 assert.notEqual(partnerSnapshot.items[2].updated_at,tomato.items[0].updated_at);
 assert.deepEqual(partnerSnapshot.events,[]);
 assert.deepEqual(partnerSnapshot.settings,{});
 assert.deepEqual((await snapshot(owner)).events,eventResult.items);
 assert.deepEqual((await snapshot(owner)).settings,newer.settings);
 await assert.rejects(save(partner,newer.settingsVersion,{theme:'dark'}),{code:'PT409'});
 assert.deepEqual((await snapshot(stranger)).items,[]);
 const strangerInvite=await invite(stranger);
 await assert.rejects(join(owner,strangerInvite.code),{code:'PT409'});
 const expiry=await invite(owner);
 await db.query("update hearth_private.invites set expires_at=now()-interval '1 hour' where code=$1",[expiry.code]);
 await assert.rejects(join(stranger,expiry.code),{code:'PT400'});

 const check=(item,event)=>db.query('select hearth_private.validate_row($1::jsonb,$2,$3::text[])',[JSON.stringify(item),event,[]]);
 for(const repeat of ['weekly','biweekly','monthly','none'])await check({kind:'tasks',name:'Trash',due:'2027-01-01',repeat},false);
 await check({kind:'tasks',name:'Once'},false);
 for(const [item,event] of [[{kind:'tasks',name:'Trash',due:'2027-01-01',repeat:'hourly'},false],[{kind:'tasks',name:'No date',repeat:'biweekly'},false],[{title:'Soccer',date:'2027-01-01',endDate:'2027-01-02',allDay:true,repeat:'biweekly'},true]])
  await assert.rejects(check(item,event),{code:'PT400'});
 // PIN attempts: five in five minutes, shared by every server, and only the ticket takes one back.
 const sha=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const attempt=async(user,ticket)=>rpc(user,'hearth_pin_attempt($1)',[await sha(ticket)]),takeBack=(user,ticket)=>rpc(user,'hearth_pin_attempt(null,$1)',[ticket]);
 for(const ticket of ['a','b','c','d','e'])assert.equal(await attempt(owner,ticket),true);
 assert.equal(await attempt(owner,'f'),false);assert.equal(await attempt(partner,'g'),true);
 assert.equal(await takeBack(owner,await sha('a')),false);assert.equal(await takeBack(partner,'a'),false);assert.equal(await attempt(owner,'f'),false);
 assert.equal(await takeBack(owner,'a'),true);assert.equal(await attempt(owner,'f'),true);assert.equal(await attempt(owner,'h'),false);
 await db.exec("update hearth_private.pin_attempts set at = at - interval '6 minutes'");assert.equal(await attempt(owner,'h'),true);
 await assert.rejects(attempt(null,'x'),{code:'42501'});await assert.rejects(rpc(owner,'hearth_pin_attempt($1)',['short']),{code:'PT400'});
 await assert.rejects(actingAs(owner,'delete from hearth_private.pin_attempts'),{code:'42501'});
 // Notifications: only the holder of the schedule's key gets work, each thing once, and only for the right people.
 const phone=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/phone-'+n,p256dh:'p'.repeat(87),auth:'a'.repeat(22),alarm:true,daily:true,zone:'America/Chicago'});
 const push=(user,request)=>rpc(user,'hearth_push_device($1::jsonb)',[JSON.stringify(request)]);
 const {rows:[{secret,hour,today,tomorrow,later}]}=await db.query(`select secret,extract(hour from now() at time zone 'America/Chicago')::int as hour,(now() at time zone 'America/Chicago')::date::text as today,
  ((now() at time zone 'America/Chicago')::date+1)::text as tomorrow,((now() at time zone 'America/Chicago')::date+2)::text as later from hearth_private.notify_config`);
 assert.match(secret,/^[a-f0-9]{64}$/);
 const notify=(request,key=secret)=>rpc(null,'hearth_notify($1,$2::jsonb)',[key,JSON.stringify(request)]);
 await assert.rejects(notify({action:'work'},'0'.repeat(64)),{code:'PT403'});
 await assert.rejects(rpc(null,'hearth_notify(null,$1::jsonb)',['{"action":"work"}']),{code:'PT403'});
 await assert.rejects(actingAs(owner,'select secret from hearth_private.notify_config'),{code:'42501'});
 await assert.rejects(actingAs(null,'select endpoint from hearth_private.push_devices'),{code:'42501'});
 await assert.rejects(push(null,{action:'status'}),{code:'42501'});
 assert.deepEqual(await push(owner,{action:'status'}),{key:null,device:null});
 assert.equal((await notify({action:'keys',publicKey:'first',privateKey:'one'})).keys.publicKey,'first');
 assert.equal((await notify({action:'keys',publicKey:'second',privateKey:'two'})).keys.publicKey,'first');
 for(const bad of [{endpoint:'https://evil.example.com/x'},{endpoint:'https://fcm.googleapis.com.evil.example/x'},{endpoint:'http://fcm.googleapis.com/x'},{zone:'Nowhere/City'},{hour:3},{alarm:'yes'},{auth:null}])
  await assert.rejects(push(owner,{action:'save',hour:8,...phone(1),...bad}),{code:'PT400'},JSON.stringify(bad));
 const at=Math.min(21,Math.max(4,hour));
 assert.deepEqual(await push(owner,{action:'save',hour:at,...phone(1)}),{key:'first',device:{alarm:true,daily:true,hour:at}});
 await push(partner,{action:'save',hour:at,...phone(2)});
 // Someone else can neither see nor remove a device.
 assert.equal((await push(partner,{action:'remove',endpoint:phone(1).endpoint})).device,null);
 assert.ok((await push(owner,{action:'status',endpoint:phone(1).endpoint})).device);
 const add=(id,data)=>db.query('insert into hearth_private.items (household_id,client_id,data) values ($1,$2,$3)',[ownerHome.id,id,JSON.stringify(data)]);
 await add('t1',{kind:'tasks',name:'Trash',due:today,done:false,person:'Mike'});await add('t2',{kind:'tasks',name:'Done already',due:today,done:true});
 await add('t3',{kind:'tasks',name:'Later',due:later});await add('t4',{kind:'tasks',name:'No date',due:''});
 await add('f1',{kind:'pantry',name:'Salmon',expires:tomorrow,amount:2});await add('f2',{kind:'pantry',name:'Finished',expires:today,amount:0});await add('f3',{kind:'pantry',name:'Rice',expires:later,amount:1});
 const work=await notify({action:'work',owner:owner.name+'@EXAMPLE.com'});
 assert.equal(work.greetings.length,2);assert.equal(work.watchAlarm,true);
 if(hour>=4&&hour<=23){
  assert.equal(work.mornings.length,2);
  assert.deepEqual(work.mornings[0].tasks,[{name:'Trash',due:today,person:'Mike'}]);assert.deepEqual(work.mornings[0].food,[{name:'Salmon',expires:tomorrow}]);
 }
 const again=await notify({action:'work',owner:'owner@example.com'});
 assert.deepEqual([again.greetings,again.mornings],[[],[]]);
 const alarm=state=>notify({action:'alarms',owner:'owner@example.com',alarms:[{name:'Away',state},{name:'Night',state:'disarmed'}]});
 assert.deepEqual((await alarm('armed')).started,[]);
 const going=await alarm('triggered');assert.deepEqual(going.started,['Away']);assert.deepEqual(going.devices.map(d=>d.endpoint),[phone(1).endpoint]);
 // Still going off, or briefly unreadable, isn't news; going off again after being disarmed is.
 for(const state of ['triggered','unknown','triggered'])assert.deepEqual((await alarm(state)).started,[]);
 await alarm('disarmed');assert.deepEqual((await alarm('triggered')).started,['Away']);
 await notify({action:'gone',endpoints:[phone(2).endpoint]});assert.equal((await push(partner,{action:'status',endpoint:phone(2).endpoint})).device,null);
 console.log('PASS: Supabase PostgreSQL schema, membership, private records, atomic rollback, revision conflicts, save receipts, PocketBase import, and notifications.');

 // A recognized face reaches only the household whose address was called, and only its own account can listen.
 const address=await rpc(owner,'hearth_face_link()');assert.match(address,/^[a-f0-9]{32}$/);assert.equal(await rpc(owner,'hearth_face_link()'),address);
 assert.notEqual(await rpc(stranger,'hearth_face_link()'),address);await assert.rejects(rpc(null,'hearth_face_link()'),{code:'42501'});
 const seen=(link,names,user=null)=>rpc(user,'hearth_face_seen($1,$2::jsonb)',[link,JSON.stringify(names)]);
 assert.equal(await seen(address,['Mike Krug']),true);
 for(const [link,names] of [['0'.repeat(32),['Mike']],['short',['Mike']],[address,[]],[address,'Mike'],[address,[1]],[address,['x'.repeat(81)]],[address,Array(7).fill('a')]])assert.equal(await seen(link,names),false);
 await assert.rejects(seen(address,['Mike'],owner),{code:'42501'});await assert.rejects(actingAs(owner,'select address from hearth_private.face_links'),{code:'42501'});
 const heard=(user,topic)=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('realtime.topic',$2,true)",[user.id,topic]);return (await tx.query('select payload from realtime.messages')).rows.map(row=>row.payload);});
 const channel='hearth-seen:'+owner.id;
 assert.deepEqual(await heard(owner,channel),[{names:['Mike Krug']}]);assert.deepEqual(await heard(stranger,channel),[]);assert.deepEqual(await heard(owner,'hearth-seen:'+stranger.id),[]);
 await assert.rejects(actingAs(owner,"insert into realtime.messages values ('"+channel+"','broadcast','seen','{}',true)"),{code:'42501'});

 // Undoing personal pages leaves the database exactly as it was before them, and they can be added again.
 const inventory=async()=>(await db.query(`select 'function '||p.oid::regprocedure||md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,'') as item from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','hearth_private')
  union all select 'table '||c.oid::regclass||coalesce(c.relacl::text,'') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','hearth_private')
  union all select 'policy '||schemaname||tablename||policyname from pg_policies order by 1`)).rows.map(row=>row.item);
 const withPages=await inventory(),undo=await readFile(new URL('../supabase/undo/20270101000002_face_pages.sql',import.meta.url),'utf8');
 await db.exec(undo);const without=await inventory();
 assert.deepEqual(without,withPages.filter(item=>!/face_|hearth_seen_listen/.test(item)));assert.ok(withPages.length-without.length>=6);
 await db.exec(undo);await db.exec(faceMigration);assert.deepEqual(await inventory(),withPages);

}finally{
 await db.close();
}
