// Compare the latest screenshots with a saved baseline and report screens that changed.
//   npm run screenshots:baseline   capture, then save the captures as the new baseline
//   npm run screenshots:compare    capture, then compare with the baseline
// Baselines live in .ui-baseline/ (git-ignored): they depend on this machine's fonts.
// Diff images, with changed pixels in red, go to test-results/screenshot-diffs/.
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';
import pixelmatch from 'pixelmatch';

const dir=name=>fileURLToPath(new URL('../'+name,import.meta.url));
const shots=dir('test-results/screenshots/'),baseline=dir('.ui-baseline/'),diffs=dir('test-results/screenshot-diffs/');
// Captures are pixel-identical from run to run, so any differing pixel is a real change.
const tolerance=0;
const pngs=async folder=>(await fs.readdir(folder).catch(()=>[])).filter(name=>name.endsWith('.png')).sort();

if(process.argv.includes('--save')){
 const files=await pngs(shots);
 if(!files.length)throw Error('No screenshots to save. Run npm run screenshots first.');
 await fs.rm(baseline,{recursive:true,force:true});await fs.mkdir(baseline,{recursive:true});
 for(const file of files)await fs.copyFile(shots+file,baseline+file);
 console.log(`Saved ${files.length} screenshots as the baseline in .ui-baseline/.`);
 process.exit(0);
}

const before=await pngs(baseline),after=await pngs(shots);
if(!before.length)throw Error('No baseline yet. Run npm run screenshots:baseline first.');
await fs.rm(diffs,{recursive:true,force:true});await fs.mkdir(diffs,{recursive:true});
const changed=[],missing=before.filter(file=>!after.includes(file)),added=after.filter(file=>!before.includes(file));
for(const file of before.filter(file=>after.includes(file))){
 const a=PNG.sync.read(await fs.readFile(baseline+file)),b=PNG.sync.read(await fs.readFile(shots+file));
 if(a.width!==b.width||a.height!==b.height){changed.push([file,`size ${a.width}×${a.height} → ${b.width}×${b.height}`]);continue;}
 const diff=new PNG({width:a.width,height:a.height});
 const count=pixelmatch(a.data,b.data,diff.data,a.width,a.height,{threshold:0.1});
 const share=count/(a.width*a.height);
 if(share>tolerance){changed.push([file,`${count} pixels, ${(share*100).toFixed(3)}%`]);await fs.writeFile(diffs+file,PNG.sync.write(diff));}
}
for(const [file,detail] of changed)console.log(`changed  ${file}  (${detail})`);
for(const file of missing)console.log(`missing  ${file}`);
for(const file of added)console.log(`new      ${file}`);
const same=before.length-changed.length-missing.length;
console.log(`${same} of ${before.length} screens unchanged.${changed.length?' Diff images are in test-results/screenshot-diffs/.':''}`);
process.exitCode=changed.length||missing.length?1:0;
