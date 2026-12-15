import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const port=3197;
const origin=`http://localhost:${port}`;

test('local server rejects bad bodies and missing files without crashing',async t=>{
 const server=spawn(process.execPath,['server.js'],{cwd:fileURLToPath(new URL('../',import.meta.url)),env:{...process.env,PORT:String(port),APP_BASE_URL:origin},stdio:['ignore','pipe','pipe']});
 t.after(()=>server.kill());
 await new Promise((resolve,reject)=>{server.stdout.on('data',chunk=>String(chunk).includes('Hearth:')&&resolve());server.on('exit',reject);});

 const bad=await fetch(origin+'/api/recipe-import',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"url":'});
 assert.equal(bad.status,400);
 assert.deepEqual(await bad.json(),{error:'Request body must be valid JSON.'});

 const missing=await fetch(origin+'/images/not-a-real-photo.jpg');
 assert.equal(missing.status,404);

 const worker=await fetch(origin+'/sw.js');
 assert.equal(worker.status,200);
 assert.match(await worker.text(),/const CACHE='hearth-shell-[0-9a-f]{12}'/);

 const page=await fetch(origin+'/');
 assert.equal(page.status,200);
 assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
});
