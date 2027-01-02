import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {publicFiles,isPublicImage} from './scripts/public-assets.mjs';
import {foodAssets} from './scripts/food-assets.mjs';
import {securityHeaders,strictTransportSecurity} from './scripts/security-headers.mjs';
import {serviceWorkerSource} from './scripts/service-worker.mjs';
import {indexWithPreloads} from './scripts/module-preload.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
if(fs.existsSync(path.join(root,'.env')))process.loadEnvFile(path.join(root,'.env'));
const port=process.env.PORT||3000;
process.env.APP_BASE_URL ||= 'http://localhost:'+port;
const routes={
 '/api/backend-config':'./api/backend-config.js','/api/oauth/hosted':'./api/oauth/hosted.js','/api/media':'./api/media.js','/api/security':'./api/_lib/security.js','/api/notify':'./api/_lib/notify.js','/api/recipe-import':'./api/recipe-import.js','/api/food-lookup':'./api/_lib/food-lookup.js',
 '/auth/google':'./api/oauth/start.js','/auth/google/callback':'./api/oauth/callback.js',
 '/api/google/status':'./api/google/status.js','/api/google/events':'./api/google/events/index.js',
 '/api/google/share':'./api/google/share.js','/api/google/pocketbase':'./api/google/pocketbase.js','/api/household':'./api/household.js','/api/household/batch':'./api/household.js'
};
function sendFile(res,file){
 fs.createReadStream(file).on('error',()=>{if(!res.headersSent)res.status(404).json({error:'Not found'});else res.destroy();}).pipe(res);
}
// Explicit public allowlist prevents .env, tokens, source APIs, and Git data being served.
http.createServer(async(req,res)=>{
 res.status=code=>{res.statusCode=code;return res;};res.json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};res.redirect=url=>{res.statusCode=302;res.setHeader('Location',url);res.end();};
 for(const [name,value] of Object.entries(securityHeaders))res.setHeader(name,value);
 if((req.headers['x-forwarded-proto']||'')==='https')res.setHeader('Strict-Transport-Security',strictTransportSecurity);
 try{
  const url=new URL(req.url,'http://localhost');req.query=Object.fromEntries(url.searchParams);
  if(url.pathname==='/api/household/batch')req.query.hearthBatch='1';
  let route=routes[url.pathname];if(/^\/api\/google\/events\/[^/]+$/.test(url.pathname)){route='./api/google/events/[id].js';req.query.id=decodeURIComponent(url.pathname.split('/').pop());}
  if(/^\/api\/seen\/[^/]+$/.test(url.pathname)){route='./api/_lib/seen.js';req.query.to=url.pathname.split('/').pop();}
  if(route){
   const parts=[];let size=0;
   for await(const part of req){size+=part.length;if(size>100000){res.status(413).json({error:'Request too large'});return;}parts.push(part);}
   const raw=Buffer.concat(parts).toString('utf8');
   try{req.body=raw?JSON.parse(raw):{};}catch{return res.status(400).json({error:'Request body must be valid JSON.'});}
   const {default:handler}=await import(route);await handler(req,res);return;
  }
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(Object.hasOwn(foodAssets,file)){
   res.setHeader('Content-Type',file.endsWith('.gz')?'application/gzip':file.endsWith('.txt')?'text/plain; charset=utf-8':'text/javascript; charset=utf-8');
   sendFile(res,path.join(root,foodAssets[file]));return;
  }
  if(file==='index.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(indexWithPreloads(root));}
  if(file==='sw.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.setHeader('Cache-Control','no-cache');return res.end(serviceWorkerSource(root));}
  if(!publicFiles.includes(file)&&!isPublicImage(file))return res.status(404).json({error:'Not found'});
  res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.woff2')?'font/woff2':file.endsWith('.txt')?'text/plain; charset=utf-8':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':(file.endsWith('.jpg')||file.endsWith('.jpeg'))?'image/jpeg':file.endsWith('.webp')?'image/webp':file.endsWith('.ico')?'image/x-icon':file.endsWith('.json')?'application/manifest+json':'text/javascript; charset=utf-8');
  sendFile(res,path.join(root,file));
 }catch(error){
  console.error(error);
  if(!res.headersSent)res.status(500).json({error:'Something went wrong. Try again.'});else res.end();
 }
}).listen(port,process.env.HOST||'0.0.0.0',()=>console.log('Hearth: http://localhost:'+port));
