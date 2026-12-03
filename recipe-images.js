import {escapeHTML as esc} from './calendar-model.js';

export function installRecipeImages(){
 const $=s=>document.querySelector(s),name=$('#customRecipeName');let selection=null,revision=0,controller=null,lastTitle='';
 name.closest('label').insertAdjacentHTML('afterend','<details id="recipePictures"><summary>Recipe picture</summary><button type="button" class="button" id="findRecipePictures">Find pictures from title</button><button type="button" class="text-button" id="clearRecipePicture">Remove picture</button><p id="recipePictureStatus" class="muted" role="status"></p><div id="recipePictureSelected"></div><div id="recipePictureResults" class="recipe-picture-results"></div></details>');
 const plain=value=>new DOMParser().parseFromString(String(value||''),'text/html').body.textContent.trim().slice(0,300);
 const safeImage=url=>{try{return new URL(url).protocol==='https:'&&new URL(url).hostname==='upload.wikimedia.org';}catch{return false;}};
 function preview(){ $('#recipePictureSelected').innerHTML=selection?'<img class="recipe-picture-preview" src="'+esc(selection.image)+'" alt="Selected recipe picture"><p class="muted">'+esc(selection.imageCredit||'Current recipe picture')+'</p>':''; }
 async function search(){
  const title=name.value.trim();if(!title){$('#recipePictureStatus').textContent='Enter a recipe title first.';return;}
  controller?.abort();controller=new AbortController();const token=++revision;lastTitle=title;$('#recipePictures').open=true;$('#recipePictureStatus').textContent='Finding pictures on Wikimedia Commons...';$('#recipePictureResults').replaceChildren();
  const params=new URLSearchParams({action:'query',format:'json',origin:'*',generator:'search',gsrsearch:title+' food filetype:bitmap',gsrnamespace:'6',gsrlimit:'8',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640'});
  const searchController=controller,timeout=setTimeout(()=>searchController.abort(),10000);
  try{
   const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params,{signal:controller.signal});if(!response.ok)throw Error('Search unavailable');const data=await response.json();
   if(token!==revision||!$('#customRecipeDialog').open)return;
   const images=Object.values(data.query?.pages||{}).sort((a,b)=>a.index-b.index).flatMap(page=>{const info=page.imageinfo?.[0],meta=info?.extmetadata,url=info?.thumburl||info?.url;if(!safeImage(url)||!info?.descriptionurl?.startsWith('https://commons.wikimedia.org/wiki/'))return [];return [{image:url,imagePage:info.descriptionurl,imageCredit:[plain(meta?.Artist?.value),plain(meta?.LicenseShortName?.value)].filter(Boolean).join(' / '),title:page.title.replace(/^File:/,'')}];});
   $('#recipePictureStatus').textContent=images.length?'Choose a matching picture. Photos are illustrative.':'No matching pictures found. Try a simpler recipe title.';
   $('#recipePictureResults').innerHTML=images.map((item,index)=>'<button type="button" class="recipe-picture-choice" data-picture="'+index+'" aria-label="Use '+esc(item.title)+'"><img src="'+esc(item.image)+'" alt="'+esc(item.title)+'" loading="lazy"><span>'+esc(item.imageCredit)+'</span></button>').join('');
   $('#recipePictureResults').onclick=event=>{const button=event.target.closest('[data-picture]');if(!button)return;selection=images[Number(button.dataset.picture)];preview();$('#recipePictureStatus').textContent='Picture selected. Save the recipe to keep it.';};
  }catch(error){if(token===revision&&$('#customRecipeDialog').open)$('#recipePictureStatus').textContent='Pictures are unavailable right now. You can save the recipe and try again later.';}finally{clearTimeout(timeout);}
 }
 $('#findRecipePictures').onclick=search;name.addEventListener('blur',()=>{if(name.value.trim()&&name.value.trim()!==lastTitle)search();});
 $('#clearRecipePicture').onclick=()=>{selection=null;preview();$('#recipePictureStatus').textContent='Picture removed. Save the recipe to keep this change.';};
 $('#customRecipeDialog').addEventListener('close',()=>{revision++;controller?.abort();});
 return {reset(recipe){revision++;controller?.abort();lastTitle=recipe?.name||'';selection=recipe?.image?{image:recipe.image,imageCredit:recipe.imageCredit||'',imagePage:recipe.imagePage||''}:null;$('#recipePictures').open=false;$('#recipePictureStatus').textContent='Search by recipe title, then choose a photo.';$('#recipePictureResults').replaceChildren();preview();},value(){return selection?{image:selection.image,imageCredit:selection.imageCredit,imagePage:selection.imagePage}:{image:'',imageCredit:'',imagePage:''};}};
}
