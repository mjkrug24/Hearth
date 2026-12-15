// Lists every module app.js imports at startup and adds <link rel="modulepreload"> for each
// to index.html, so a first visit fetches them in parallel instead of one import level at a time.
// Dynamic import() calls are left out on purpose: those load on demand.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const staticImport=/^\s*(?:import|export)\s[^'"]*?\bfrom\s*['"]\.\/([\w-]+\.js)['"]|^\s*import\s*['"]\.\/([\w-]+\.js)['"]/gm;
const entry='<script type="module" src="app.js"></script>';

export function startupModules(root,start='app.js'){
 const order=[],seen=new Set([start]),queue=[start];
 while(queue.length){
  for(const match of readFileSync(join(root,queue.shift()),'utf8').matchAll(staticImport)){
   const imported=match[1]||match[2];
   if(!seen.has(imported)){seen.add(imported);order.push(imported);queue.push(imported);}
  }
 }
 return order;
}

export function indexWithPreloads(root){
 const source=readFileSync(join(root,'index.html'),'utf8');
 if(source.split(entry).length!==2)throw new Error('index.html must load the app once with '+entry);
 return source.replace(entry,startupModules(root).map(file=>`<link rel="modulepreload" href="${file}">`).join('')+entry);
}
