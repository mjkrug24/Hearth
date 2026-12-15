import './check-syntax.mjs';
import {copyFileSync,mkdirSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {publicFiles,isPublicImage} from './public-assets.mjs';
import {foodAssets} from './food-assets.mjs';
import {serviceWorkerSource} from './service-worker.mjs';
import {indexWithPreloads} from './module-preload.mjs';

const root=realpathSync(new URL('../',import.meta.url));
const output=resolve(root,'public');
// Rebuild only this generated directory, including on Windows.
if(dirname(output)!==root)throw new Error('Build output must be inside the project.');
rmSync(output,{recursive:true,force:true});
mkdirSync(output,{recursive:true});
const files=[...publicFiles,...Object.keys(foodAssets),...readdirSync(join(root,'images'),{recursive:true})
 .map(file=>'images/'+file.replaceAll('\\','/')).filter(isPublicImage)];
for(const file of files){
 const target=join(output,file);
 mkdirSync(dirname(target),{recursive:true});
 copyFileSync(join(root,Object.hasOwn(foodAssets,file)?foodAssets[file]:file),target);
}
writeFileSync(join(output,'sw.js'),serviceWorkerSource(root));
writeFileSync(join(output,'index.html'),indexWithPreloads(root));
console.log(`Built ${files.length} browser assets in public/.`);
