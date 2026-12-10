import {escapeHTML as esc} from './calendar-model.js';

const requestCopy={
 setup:'Request status is waiting for setup.',
 unavailable:'Overseerr is unavailable. Try refreshing or open Overseerr.',
 empty:'No recent requests.'
};
const watchingCopy={
 setup:'Continue Watching is waiting for setup.',
 unavailable:'Plex is unavailable. Try refreshing or open Plex.',
 empty:'Nothing to resume in Plex.'
};

function safeLink(value){
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';
 }catch{return '';}
}

function renderRows(node,result,copy){
 const entries=(result?.items||[]).filter(item=>item?.title&&safeLink(item.href));
 if(result?.status!=='ready'||!entries.length){
  node.innerHTML='<li class="media-feed-empty">'+esc(copy[result?.status]||copy.empty)+'</li>';
  return;
 }
 node.innerHTML=entries.map(item=>{
  const progress=Number.isInteger(item.progress)&&item.progress>=0&&item.progress<=100?item.progress:null;
  return `<li><a class="media-feed-link" href="${esc(safeLink(item.href))}" target="_blank" rel="noopener noreferrer">
   <span class="media-feed-title"><strong>${esc(item.title)}</strong><small>${esc(item.detail)}</small>
   ${progress===null?'':`<progress max="100" value="${progress}" aria-label="${progress}% watched"></progress>`}</span>
   ${item.status?`<span class="media-feed-badge">${esc(item.status)}</span>`:'<span aria-hidden="true">↗</span>'}
  </a></li>`;
 }).join('');
}

export function installMedia({account,request}){
 const button=document.querySelector('#mediaRefresh');
 const status=document.querySelector('#mediaStatus');
 const panels=document.querySelector('#mediaFeeds');
 const requests=document.querySelector('#mediaRequests');
 const watching=document.querySelector('#mediaWatching');
 let pending;

 function clear(){
  pending?.abort();
  pending=null;
  button.disabled=false;
  button.classList.toggle('hidden',!account());
  status.textContent=account()?'':'Sign in to see your requests and viewing progress.';
  panels.classList.add('hidden');
  requests.replaceChildren();
  watching.replaceChildren();
 }

 async function load(){
  clear();
  const owner=account();
  if(!owner)return;
  const controller=new AbortController();
  pending=controller;
  button.disabled=true;
  status.textContent='Loading media activity…';
  try{
   const result=await request(controller.signal);
   if(pending!==controller||account()!==owner)return;
   renderRows(requests,result.requests,requestCopy);
   renderRows(watching,result.watching,watchingCopy);
   status.textContent='';
   panels.classList.remove('hidden');
  }catch(error){
   if(pending!==controller||account()!==owner)return;
   status.textContent=error.status===403?'Media activity is private to its configured Hearth account.':
    error.status===401?'Sign in again to see media activity.':'Could not load media activity. Try refreshing.';
  }finally{
   if(pending===controller){pending=null;button.disabled=false;}
  }
 }

 button.onclick=load;
 return {load,clear};
}
