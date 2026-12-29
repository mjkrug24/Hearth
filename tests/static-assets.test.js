import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {publicFiles} from '../scripts/public-assets.mjs';
import {securityHeaders,strictTransportSecurity} from '../scripts/security-headers.mjs';
import {serviceWorkerSource,shellAssets} from '../scripts/service-worker.mjs';
import {indexWithPreloads,startupModules} from '../scripts/module-preload.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));

test('vercel.json sends the same security headers as the local server',()=>{
 const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const headers=Object.fromEntries(vercel.headers.find(rule=>rule.source==='/(.*)').headers.map(({key,value})=>[key,value]));
 assert.deepEqual(headers,{...securityHeaders,'Strict-Transport-Security':strictTransportSecurity});
});

test('every browser module imported by the app is published',()=>{
 const modules=readdirSync(root).filter(file=>file.endsWith('.js')&&!['server.js','playwright.config.js'].includes(file));
 for(const file of modules){
  for(const [,imported] of readFileSync(new URL('../'+file,import.meta.url),'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([\w-]+\.js)['"]/g)){
   assert.ok(publicFiles.includes(imported),`${file} imports ${imported}, which is missing from scripts/public-assets.mjs`);
  }
 }
});

test('the service worker caches every shell asset under a content-based version',()=>{
 const source=serviceWorkerSource(root);
 const assets=JSON.parse(source.match(/^const ASSETS=(.*);$/m)[1]);
 assert.deepEqual(assets,['/',...shellAssets(root).map(file=>'/'+file)]);
 assert.ok(!assets.some(file=>file.startsWith('/images/items/')),'item pictures are saved when first seen, not up front');
 assert.ok(assets.includes('/today-board.js')&&assets.includes('/images/recipes/vegetable-omelet.jpg'));
 assert.ok(!assets.includes('/sw.js'));
 assert.match(source,/^const CACHE='hearth-shell-[0-9a-f]{12}';$/m);
 assert.equal(serviceWorkerSource(root),source);
});

test('index.html preloads every startup module, and only published ones',()=>{
 const modules=startupModules(root);
 assert.ok(modules.length>20&&!modules.includes('app.js'));
 for(const file of ['household-ui.js','calendar-month.js','meal-week.js','recipes.js'])assert.ok(modules.includes(file),file+' should be preloaded');
 for(const file of modules)assert.ok(publicFiles.includes(file),file+' is preloaded but not published');
 assert.equal(new Set(modules).size,modules.length);
 const html=indexWithPreloads(root),links=[...html.matchAll(/<link rel="modulepreload" href="([\w-]+\.js)">/g)].map(match=>match[1]);
 assert.deepEqual(links,modules);
 assert.ok(html.indexOf('modulepreload')<html.indexOf('<script type="module" src="app.js"></script>'));
});

test('every installed-app shortcut opens a place the app knows, with a published icon',async()=>{
 const {shortcutLinks}=await import('../shortcuts.js');
 const manifest=JSON.parse(readFileSync(root+'manifest.json','utf8'));
 assert.ok(manifest.shortcuts.length>=1);
 for(const shortcut of manifest.shortcuts){
  const url=new URL(shortcut.url,'https://hearth.example/');
  assert.equal(url.pathname,'/');
  assert.equal(url.search,'',`${shortcut.name} must use a hash so the cached app loads it offline`);
  assert.ok(shortcutLinks[url.hash],`${shortcut.name} opens ${url.hash}`);
  for(const icon of shortcut.icons||[])assert.ok(publicFiles.includes(icon.src),`${icon.src} is published`);
 }
});

test('the share target sends links and text to "/" with the fields the app reads',async()=>{
 const manifest=JSON.parse(readFileSync(root+'manifest.json','utf8')),app=readFileSync(root+'app.js','utf8');
 const target=manifest.share_target;
 assert.equal(target.action,'/');assert.equal(target.method,'GET');
 for(const field of Object.values(target.params))assert.ok(app.includes(`'${field}'`),`app.js reads ${field}`);
});
