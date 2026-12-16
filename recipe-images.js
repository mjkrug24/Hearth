import {escapeHTML as esc} from './calendar-model.js';

export function installRecipeImages(){
 const $=s=>document.querySelector(s),name=$('#customRecipeName');let selection=null,revision=0,controller=null,lastTitle='';
 name.closest('label').insertAdjacentHTML('afterend','<details id="recipePictures"><summary>Recipe picture<span id="recipePictureHint" class="summary-hint"></span></summary><div class="recipe-picture-actions"><button type="button" class="button" id="uploadRecipePicture">Upload photo</button><input type="file" id="recipePictureFile" accept="image/*" hidden><button type="button" class="button" id="findRecipePictures">Find pictures from title</button></div><button type="button" class="text-button" id="clearRecipePicture">Remove picture</button><p id="recipePictureStatus" class="muted" role="status"></p><div id="recipePictureSelected"></div><div id="recipePictureResults" class="recipe-picture-results"></div></details>');
 const plain=value=>new DOMParser().parseFromString(String(value||''),'text/html').body.textContent.trim().slice(0,300);
 const safeImage=url=>{try{return new URL(url).protocol==='https:'&&new URL(url).hostname==='upload.wikimedia.org';}catch{return false;}};
 // Your own photo is stored with the recipe, so it is resized to a small JPEG that syncs quickly.
 const maxSide=800,maxLength=90000;
 async function usePhoto(file){
  if(!file?.type?.startsWith('image/')){$('#recipePictureStatus').textContent='That file is not a picture. Choose a photo.';return;}
  $('#recipePictures').open=true;$('#recipePictureStatus').textContent='Preparing photo...';
  try{
   const bitmap=await createImageBitmap(file);let scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height)),image='';
   for(let quality=0.82;;){
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    image=canvas.toDataURL('image/jpeg',quality);if(image.length<=maxLength||canvas.width<=160)break;
    if(quality>0.55)quality-=0.12;else scale*=0.8;
   }
   bitmap.close?.();revision++;controller?.abort();
   selection={image,imageCredit:'Your photo',imagePage:''};preview();$('#recipePictureResults').replaceChildren();
   $('#recipePictureStatus').textContent='Photo added. Save the recipe to keep it.';
  }catch{$('#recipePictureStatus').textContent='That photo could not be read. Try a JPEG or PNG.';}
 }
 // The closed section's heading says whether a picture is added or how many were found.
 let found=0;
 const hint=()=>{$('#recipePictureHint').textContent=selection?' · Added':found?' · '+found+(found===1?' suggestion':' suggestions'):'';};
 function preview(){ hint();$('#recipePictureSelected').innerHTML=selection?'<img class="recipe-picture-preview" src="'+esc(selection.image)+'" alt="Selected recipe picture"><p class="muted">'+esc(selection.imageCredit||'Current recipe picture')+'</p>':''; }
 async function search({auto=false}={}){
  const title=name.value.trim();if(!title){$('#recipePictureStatus').textContent='Enter a recipe title first.';return;}
  controller?.abort();controller=new AbortController();const token=++revision;lastTitle=title;found=0;hint();if(!auto)$('#recipePictures').open=true;$('#recipePictureStatus').textContent='Finding pictures on Wikimedia Commons...';$('#recipePictureResults').replaceChildren();
  const params=new URLSearchParams({action:'query',format:'json',origin:'*',generator:'search',gsrsearch:title+' food filetype:bitmap',gsrnamespace:'6',gsrlimit:'8',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640'});
  const searchController=controller,timeout=setTimeout(()=>searchController.abort(),10000);
  try{
   const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params,{signal:controller.signal});if(!response.ok)throw Error('Search unavailable');const data=await response.json();
   if(token!==revision||!$('#customRecipeDialog').open)return;
   const images=Object.values(data.query?.pages||{}).sort((a,b)=>a.index-b.index).flatMap(page=>{const info=page.imageinfo?.[0],meta=info?.extmetadata,url=info?.thumburl||info?.url;if(!safeImage(url)||!info?.descriptionurl?.startsWith('https://commons.wikimedia.org/wiki/'))return [];return [{image:url,imagePage:info.descriptionurl,imageCredit:[plain(meta?.Artist?.value),plain(meta?.LicenseShortName?.value)].filter(Boolean).join(' / '),title:page.title.replace(/^File:/,'')}];});
   found=images.length;hint();
   $('#recipePictureStatus').textContent=images.length?'Choose a matching picture. Photos are illustrative.':'No matching pictures found. Try a simpler recipe title.';
   $('#recipePictureResults').innerHTML=images.map((item,index)=>'<button type="button" class="recipe-picture-choice" data-picture="'+index+'" aria-label="Use '+esc(item.title)+'"><img src="'+esc(item.image)+'" alt="'+esc(item.title)+'" loading="lazy"><span>'+esc(item.imageCredit)+'</span></button>').join('');
   $('#recipePictureResults').onclick=event=>{const button=event.target.closest('[data-picture]');if(!button)return;selection=images[Number(button.dataset.picture)];preview();$('#recipePictureStatus').textContent='Picture selected. Save the recipe to keep it.';};
  }catch(error){if(token===revision&&$('#customRecipeDialog').open)$('#recipePictureStatus').textContent='Pictures are unavailable right now. You can save the recipe and try again later.';}finally{clearTimeout(timeout);}
 }
 // Leaving the title looks for pictures quietly, without opening the section under the form you are filling in.
 $('#findRecipePictures').onclick=()=>search();name.addEventListener('blur',()=>{if(!selection&&name.value.trim()&&name.value.trim()!==lastTitle)search({auto:true});});
 $('#uploadRecipePicture').onclick=()=>$('#recipePictureFile').click();
 $('#recipePictureFile').onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(file)usePhoto(file);};
 // Paste a copied picture anywhere in the recipe dialog, or drop a photo file on the picture section.
 $('#customRecipeDialog').addEventListener('paste',event=>{const file=[...(event.clipboardData?.files||[])].find(item=>item.type.startsWith('image/'));if(!file)return;event.preventDefault();usePhoto(file);});
 $('#recipePictures').addEventListener('dragover',event=>{if([...(event.dataTransfer?.items||[])].some(item=>item.kind==='file')){event.preventDefault();$('#recipePictures').classList.add('drop-target');}});
 $('#recipePictures').addEventListener('dragleave',()=>$('#recipePictures').classList.remove('drop-target'));
 $('#recipePictures').addEventListener('drop',event=>{$('#recipePictures').classList.remove('drop-target');const file=[...(event.dataTransfer?.files||[])].find(item=>item.type.startsWith('image/'));if(!file)return;event.preventDefault();usePhoto(file);});
 $('#clearRecipePicture').onclick=()=>{selection=null;preview();$('#recipePictureStatus').textContent='Picture removed. Save the recipe to keep this change.';};
 $('#customRecipeDialog').addEventListener('close',()=>{revision++;controller?.abort();});
 return {reset(recipe){revision++;controller?.abort();lastTitle=recipe?.name||'';selection=recipe?.image?{image:recipe.image,imageCredit:recipe.imageCredit||'',imagePage:recipe.imagePage||''}:null;found=0;$('#recipePictures').open=false;$('#recipePictureStatus').textContent='Upload or paste a photo, or find one by recipe title.';$('#recipePictureResults').replaceChildren();preview();},value(){return selection?{image:selection.image,imageCredit:selection.imageCredit,imagePage:selection.imagePage}:{image:'',imageCredit:'',imagePage:''};}};
}
