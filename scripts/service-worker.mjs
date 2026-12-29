// Builds sw.js with its cache list and version, so the list cannot drift from public-assets.mjs.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {publicFiles,isPublicImage} from './public-assets.mjs';

export function shellAssets(root){
 const images=readdirSync(join(root,'images'),{recursive:true})
  .map(file=>'images/'+file.replaceAll('\\','/')).filter(isPublicImage)
  // Item pictures are saved as they are first seen; there are far too many to download up front.
  .filter(file=>!file.startsWith('images/items/')).sort();
 return [...publicFiles.filter(file=>file!=='sw.js'),...images];
}

export function serviceWorkerSource(root){
 const assets=shellAssets(root);
 const hash=createHash('sha256');
 for(const file of assets)hash.update(file).update(readFileSync(join(root,file)));
 const source=readFileSync(join(root,'sw.js'),'utf8');
 const generated=source
  .replace(/^const CACHE=.*$/m,`const CACHE='hearth-shell-${hash.digest('hex').slice(0,12)}';`)
  .replace(/^const ASSETS=.*$/m,`const ASSETS=${JSON.stringify(['/',...assets.map(file=>'/'+file)])};`);
 if(generated===source)throw new Error('sw.js must declare CACHE and ASSETS on their own lines.');
 return generated;
}
