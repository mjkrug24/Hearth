import test from 'node:test';
import assert from 'node:assert/strict';
import {backendConfig} from '../api/backend-config.js';
import {loadAccountBackend} from '../account-backend.js';

const project={provider:'supabase',url:'https://hearth-staging.supabase.co',publicKey:'sb_publishable_test',emailAuth:false};

test('Configuring a staging project exposes only its public key and requires an explicit switch',()=>{
 const keys={SUPABASE_URL:project.url,SUPABASE_PUBLISHABLE_KEY:project.publicKey,SUPABASE_SECRET_KEY:'sb_secret_test'};
 assert.deepEqual(backendConfig(keys),{provider:'pocketbase'});
 assert.deepEqual(backendConfig({...keys,HEARTH_BACKEND:'supabase'}),project);
 assert.throws(()=>backendConfig({...keys,HEARTH_BACKEND:'supabase',SUPABASE_PUBLISHABLE_KEY:'sb_secret_test'}),/publishable key/);
 assert.throws(()=>backendConfig({...keys,HEARTH_BACKEND:'supabase',SUPABASE_URL:'http://hearth-staging.supabase.co'}),/project URL/);
});

test('Offline launches retain the selected project, and an explicit configuration error blocks remote sign-in',async()=>{
 const legacy={provider:'pocketbase-session'};
 const cache=new Map(),storage={getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value)};
 const response=value=>new Response(JSON.stringify(value));
 const start=request=>loadAccountBackend(legacy,{request,storage});
 let backend=await start(async()=>response(project));
 assert.equal(backend.client.getUrl(),project.url);
 backend=await start(async()=>{throw Error('Offline');});
 assert.equal(backend.provider,'supabase');
 assert.equal(backend.client.getUrl(),project.url);
 backend=await start(async()=>new Response('{"provider":"unavailable"}',{status:503}));
 assert.equal(backend.provider,'unavailable');
 await assert.rejects(backend.client.login(),/sign-in is unavailable/);
 assert.equal((await start(async()=>response({provider:'pocketbase'}))).client,legacy);
});
