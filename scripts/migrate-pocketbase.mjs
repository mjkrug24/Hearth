import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const itemFields=['kind','name','done','due','quantity','assignedTo'];
const eventFields=['title','date','endDate','time','end','allDay','location','notes','repeat','repeatCount','reminder','timeZone'];
const itemKinds=new Set(['tasks','groceries','pantry','meals','recipes']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const recordId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(value);
const validEmail=value=>typeof value==='string'&&value.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
const required=(test,message)=>{if(!test)throw new Error(message);};
const sha256=value=>createHash('sha256').update(value).digest('hex');

function jsonObject(value,label){
 if(typeof value==='string'){
  try{value=JSON.parse(value);}catch{throw new Error(`Invalid JSON in ${label}.`);}
 }
 required(value==null||object(value),`Invalid ${label}.`);
 return value||{};
}

function uniqueRows(rows,key,label){
 const ids=rows.map(key);
 required(new Set(ids).size===ids.length,`Duplicate ${label} in the export. Resolve these in PocketBase before importing.`);
}

function endpoint(raw,label){
 let url;
 try{url=new URL(raw);}catch{throw new Error(`Configure ${label} with the full service URL.`);}
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 required((url.protocol==='https:'||local&&url.protocol==='http:')&&!url.username&&!url.password&&!url.search&&!url.hash,
  `${label} must use HTTPS or a local HTTP test server, without credentials or a query string.`);
 return url.href.replace(/\/+$/,'');
}

async function request(fetcher,url,headers,body){
 let response;
 try{
  response=await fetcher(url,{method:body?'POST':'GET',headers,redirect:'error',signal:AbortSignal.timeout(45000),
   ...(body?{body:JSON.stringify(body)}:{})});
 }catch{throw new Error('Could not reach the configured service. Check the URL, network, and service status.');}
 const result=await response.json().catch(()=>null);
 if(!response.ok){
  // Do not print remote errors that may embed imported data.
  const allowed=['Hearth already has data.','A migrated account must exist and have a verified email.','Account mapping changed. Run the import plan again.',
   'The destination has a different import for this household.','The destination household ID overlaps a local household.'];
  const detail=allowed.includes(result?.message)?` ${result.message}`:'';
  throw new Error(`The configured service returned HTTP ${response.status}.${detail}`);
 }
 required(result!==null,'The configured service returned an invalid response.');
 return result;
}

function itemData(row,isEvent){
 const stored=jsonObject(row.data,'PocketBase row data');
 const fallback=Object.fromEntries((isEvent?eventFields:itemFields).filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]));
 const legacy=isEvent?fallback:{...fallback,...jsonObject(row.details,'PocketBase item details')};
 const data={...(stored.id?stored:legacy),id:row.client_id||row.id};
 for(const key of ['pending','updated_at','pb_id','collectionId','collectionName'])delete data[key];
 return data;
}

// Export only one requested household and private records belonging to its actual members.
export async function exportHousehold({url,token,householdId,fetcher=fetch}){
 const origin=endpoint(url,'HEARTH_PB_URL');
 required(typeof token==='string'&&token.trim(),'Configure HEARTH_PB_ADMIN_TOKEN in your local environment.');
 required(recordId(householdId),'Configure HEARTH_PB_HOUSEHOLD_ID with the exact PocketBase household record ID.');
 const headers={Authorization:token,Accept:'application/json'};
 const get=path=>request(fetcher,origin+path,headers);
 const record=(collection,id,fields)=>get(`/api/collections/${collection}/records/${id}?`+new URLSearchParams({fields}));
 async function list(collection,field,id,fields){
  const rows=[];
  const filter=`${field} = "${id}"`;
  for(let page=1;page<=10000;page++){
   const params=new URLSearchParams({filter,fields,sort:'id',perPage:'200',page:String(page)});
   const result=await get(`/api/collections/${collection}/records?`+params);
   required(Array.isArray(result.items)&&Number.isSafeInteger(result.totalPages)&&result.totalPages>=0,
    'PocketBase did not return a complete collection page.');
   rows.push(...result.items);
   if(result.totalPages<=page)return rows;
  }
  throw new Error('The export exceeded the supported number of collection pages.');
 }

 return collectHousehold(householdId,record,list);
}

// Open an extracted PocketBase backup in read-only mode. The database can contain
// unrelated collections and credentials, so only select the columns Hearth imports.
export async function exportBackup(databasePath,householdId){
 required(recordId(householdId),'Configure HEARTH_PB_HOUSEHOLD_ID with the exact PocketBase household record ID.');
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(databasePath,{readOnly:true});
 const query=(collection,fields,where)=>{
  const columns=new Set(db.prepare(`PRAGMA table_info("${collection}")`).all().map(row=>row.name));
  const selected=fields.split(',').filter(field=>columns.has(field)).map(field=>`"${field}"`);
  return db.prepare(`SELECT ${selected.join(',')} FROM "${collection}" WHERE ${where}`);
 };
 const normalize=row=>{
  for(const field of ['members','data','details','settings']){
   if(row[field] instanceof Uint8Array)row[field]=Buffer.from(row[field]).toString('utf8');
  }
  if(typeof row.members==='string')row.members=JSON.parse(row.members);
  for(const field of ['allDay','done'])if(typeof row[field]==='number')row[field]=Boolean(row[field]);
  return row;
 };
 try{
  const record=(collection,id,fields)=>{
   const row=query(collection,fields,'id = ?').get(id);
   required(row,`The requested ${collection} record is missing in the backup.`);
   return normalize(row);
  };
  const list=(collection,field,id,fields)=>query(collection,fields,`"${field}" = ? ORDER BY id`).all(id).map(normalize);
  return await collectHousehold(householdId,record,list);
 }finally{
  db.close();
 }
}

async function collectHousehold(householdId,record,list){
 const home=await record('hearth_households',householdId,'id,name,owner,members');
 required(home.id===householdId&&Array.isArray(home.members)&&home.members.length>0&&home.members.length<=100&&
  home.members.every(recordId)&&home.members.includes(home.owner),'Source household has invalid owner or members.');
 uniqueRows(home.members,id=>id,'household member');
 const members=[];
 const events=[],settings=[];
 for(const id of home.members){
  const user=await record('users',id,'id,email');
  required(user.id===id&&validEmail(user.email),'A source household member lacks an email suitable for account mapping.');
  members.push({id,email:user.email.trim().toLowerCase()});
  const privateEvents=await list('hearth_events','user',id,['id','client_id','user','data',...eventFields].join(','));
  const privateSettings=await list('hearth_settings','user',id,'id,user,settings');
  required([...privateEvents,...privateSettings].every(row=>row.user===id),'PocketBase returned private data outside the selected user.');
  events.push(...privateEvents.map(row=>({user:id,data:itemData(row,true)})));
  for(const row of privateSettings){
   const data={...jsonObject(row.settings,'PocketBase personal settings')};
   delete data.__hearthSettingsVersion;
   delete data.destination;
   settings.push({user:id,data});
  }
 }
 const items=await list('hearth_items','household',householdId,['id','client_id','household','data','details',...itemFields].join(','));
 required(items.every(row=>row.household===householdId),'PocketBase returned items outside the selected household.');
 return validateExport({schema:1,household:{id:home.id,name:home.name,owner:home.owner},members,items:items.map(row=>itemData(row,false)),events,settings});
}

export function validateExport(data){
 required(object(data)&&data.schema===1&&object(data.household)&&recordId(data.household.id)&&
  typeof data.household.name==='string'&&data.household.name.trim().length>0&&data.household.name.length<=100,'Invalid export household.');
 const {household,members,items,events,settings}=data;
 required(Array.isArray(members)&&members.length>0&&members.length<=100&&members.every(member=>object(member)&&recordId(member.id)&&
  validEmail(member.email)&&member.email===member.email.toLowerCase()),'Invalid export members.');
 uniqueRows(members,member=>member.id,'member ID');
 uniqueRows(members,member=>member.email,'member email');
 const ids=new Set(members.map(member=>member.id));
 required(ids.has(household.owner),'Export owner is not a member of the household.');
 const clientId=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,200}$/.test(value);
 required(Array.isArray(items)&&items.every(item=>object(item)&&clientId(item.id)&&itemKinds.has(item.kind)&&
  typeof item.name==='string'&&item.name.trim().length&&item.name.length<=200),'Invalid export items.');
 required(Array.isArray(events)&&events.every(event=>object(event)&&ids.has(event.user)&&object(event.data)&&clientId(event.data.id)&&
  typeof event.data.title==='string'&&event.data.title.trim().length&&event.data.title.length<=500),'Invalid export events.');
 required(Array.isArray(settings)&&settings.every(setting=>object(setting)&&ids.has(setting.user)&&object(setting.data)),'Invalid export settings.');
 uniqueRows(items,item=>item.id,'item ID');
 uniqueRows(events,event=>JSON.stringify([event.user,event.data.id]),'personal event ID');
 uniqueRows(settings,setting=>setting.user,'personal settings row');
 return data;
}

export async function importHousehold({url,key,fileContent,confirmation,fetcher=fetch}){
 const target=endpoint(url,'SUPABASE_URL');
 required(typeof key==='string'&&key.trim(),'Configure SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in your local environment.');
 let raw;
 try{raw=JSON.parse(fileContent);}catch{throw new Error('The export file is not valid JSON.');}
 const data=validateExport(raw);
 const headers={apikey:key,'Content-Type':'application/json',Accept:'application/json'};
 if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
 const call=body=>request(fetcher,`${target}/rest/v1/rpc/hearth_import_pocketbase`,headers,body);
 const preview=await call({p_export:data});
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 required(object(preview?.accounts)&&Object.keys(preview.accounts).length===data.members.length&&
  data.members.every(({id})=>Object.hasOwn(preview.accounts,id)&&typeof preview.accounts[id]==='string'&&uuid.test(preview.accounts[id]))&&
  new Set(Object.values(preview.accounts)).size===data.members.length&&typeof preview.replayed==='boolean',
  'Supabase did not return a usable migration plan.');
 const bindings=Object.entries(preview.accounts).sort(([a],[b])=>a.localeCompare(b));
 const digest=sha256(JSON.stringify({target,file:sha256(fileContent),bindings}));
 const counts={members:data.members.length,items:data.items.length,events:data.events.length,settings:data.settings.length};
 if(confirmation===undefined)return {target,digest,counts,replayed:preview.replayed};
 required(confirmation===digest,'Confirmation does not match this export, destination, and account mapping. Run plan again.');
 const result=await call({p_export:data,p_commit:true,p_expected_users:preview.accounts});
 required(result?.imported===true&&typeof result.replayed==='boolean','Supabase did not confirm the import. Run plan to check status.');
 return {target,digest,counts,replayed:result.replayed,imported:true};
}

async function main(args,env){
 const [mode,file,argument,...rest]=args;
 required(['export','export-backup','plan','apply'].includes(mode)&&file&&rest.length===0&&
  (['apply','export-backup'].includes(mode)?!!argument:argument===undefined),
  'Usage: node scripts/migrate-pocketbase.mjs export|plan <export.json> OR export-backup <export.json> <data.db> OR apply <export.json> <confirmation>');
 if(mode==='export'||mode==='export-backup'){
  const householdId=env.HEARTH_PB_HOUSEHOLD_ID;
  const data=mode==='export-backup'?await exportBackup(argument,householdId):
   await exportHousehold({url:env.HEARTH_PB_URL,token:env.HEARTH_PB_ADMIN_TOKEN,householdId});
  await writeFile(file,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(`Exported ${data.members.length} household members, ${data.items.length} items, ${data.events.length} events, and ${data.settings.length} settings rows to ${file}.`);
  return;
 }
 const fileContent=await readFile(file,'utf8');
 const result=await importHousehold({url:env.SUPABASE_URL,key:env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY,fileContent,confirmation:argument});
 console.log(`${result.imported?(result.replayed?'Already imported':'Imported'):'Verified'} for ${result.target}`);
 console.log(`${result.counts.members} members, ${result.counts.items} items, ${result.counts.events} events, ${result.counts.settings} settings rows.`);
 if(!result.imported)console.log(`Confirmation for apply: ${result.digest}`);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main(process.argv.slice(2),process.env).catch(error=>{
  console.error(error.code==='EEXIST'?'The export file already exists. Choose a new file path.':error.message);
  process.exitCode=1;
 });
}
