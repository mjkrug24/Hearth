// Puts the shopping list in a Walmart cart through Walmart's own add-to-cart link, which opens in the shopper's
// browser and needs each product's Walmart number (walmart.io/apidocs/atc/add-to-cart). Hearth remembers which
// product is bought for each food, from product links or from a copied order.
import {escapeHTML as esc} from './calendar-model.js';
import {foodMeasure,singularWord,tidyFood} from './nutrition.js';
import {listName} from './household-model.js';
import {matchName,pantryNameFor,parseWalmartOrder} from './walmart-order.js';
import {probablyNotFood} from './food-aisles.js';
import {buyingText,packFor,purchaseFor} from './purchase-sizes.js';

const cartPage='https://www.walmart.com/sc/cart/addToCart?items=',mostEach=24,savedLimit=300;
// Pharmacy orders link their details the way products do. They are private and nothing to shop for again.
const notProduct=/^\s*(?:prescription|rx)\b/i;
const wordsOf=text=>String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean).map(singularWord);
export const foodId=name=>wordsOf(tidyFood(name).name).join(' ').slice(0,120);

// The product number in a Walmart address: walmart.com/ip/Great-Value-Eggs/145051970
export function productFromLink(text){
 const match=String(text||'').match(/(?:^|[\s"'(]|https?:\/\/(?:www\.)?walmart\.com)\/ip\/(?:([^/?#\s"']+)\/)?(\d{4,15})(?![\d])/i)||String(text||'').match(/walmart\.com\/ip\/(?:([^/?#\s"']+)\/)?(\d{4,15})(?!\d)/i);
 if(!match)return null;
 let title='';try{title=decodeURIComponent(match[1]||'').replace(/-+/g,' ').trim();}catch{/* No name in the address. */}
 return {item:match[2],title:title.slice(0,200)};
}
// Reads the products on a Walmart page: each link to a product, its longest name, and the "Qty" beside it. On an
// order, suggestions around it have no quantity and are left out; a page with none, such as My Items, gives them all.
// This also runs on walmart.com itself inside the Send to Hearth bookmark, so it can use nothing from outside.
export function readProductPage(page){
 const words=node=>{const walker=page.createTreeWalker(node,4),parts=[];while(walker.nextNode())parts.push(walker.currentNode.nodeValue);return parts.join(' ').replace(/\s+/g,' ');};
 const idOf=link=>(String(link.getAttribute('href')).match(/\/ip\/(?:[^/?#]+\/)?(\d{4,15})(?!\d)/)||[])[1];
 const found=new Map();
 for(const link of page.querySelectorAll('a[href*="/ip/"]')){
  const item=idOf(link);if(!item)continue;
  const saved=found.get(item)||{item,title:'',count:0},image=link.querySelector('img');
  for(const name of [words(link),link.getAttribute('aria-label'),image&&image.getAttribute('alt')]){
   const title=String(name||'').trim().slice(0,200);
   if(/[a-z]{3}/i.test(title)&&!/^(add|review|buy|write|start|view|options|save|prescription)\b/i.test(title)&&title.length>saved.title.length)saved.title=title;
  }
  let box=link.parentElement;
  while(!saved.count&&box&&new Set([...box.querySelectorAll('a[href*="/ip/"]')].map(idOf).filter(Boolean)).size<2){
   const count=words(box).match(/(?:qty|quantity)\s*:?\s*(\d{1,3})(?!\d)/i);
   if(count)saved.count=Number(count[1]);
   box=box.parentElement;
  }
  found.set(item,saved);
 }
 const all=[...found.values()].filter(product=>product.title),bought=all.filter(product=>product.count);
 return bought.length?bought:all;
}
// Products from something copied off walmart.com, or from addresses in plain text.
export function productsFromCopy(html,text=''){
 const products=html?readProductPage(new DOMParser().parseFromString(html,'text/html')):[];
 for(const match of String(text||'').matchAll(/\S*walmart\.com\/ip\/\S+/gi)){
  const product=productFromLink(match[0]);if(product?.title&&!products.some(({item})=>item===product.item))products.push(product);
 }
 return products;
}

// The bookmark: on a Walmart order it opens Hearth with the products in the address after #, which stays in the browser.
const orderHash='#walmart-order=';
function sendToHearth(read,home){
 const products=/(^|\.)walmart\.com$/.test(location.hostname)?read(document):[];
 if(!products.length){alert('Open a past order or My Items on walmart.com, wait for the products to show, then click Send to Hearth again.');return;}
 const address=home+'/#walmart-order='+encodeURIComponent(JSON.stringify(products.slice(0,150).map(product=>[product.item,product.count,product.title.slice(0,140)])));
 if(!window.open(address,'_blank'))location.href=address;
}
export const sendBookmark=home=>'javascript:'+encodeURIComponent(`(${sendToHearth})(${readProductPage},${JSON.stringify(home)})`);
export function productsFromHash(hash){
 if(!String(hash).startsWith(orderHash))return null;
 try{
  const rows=JSON.parse(decodeURIComponent(hash.slice(orderHash.length)));
  return rows.slice(0,150).filter(row=>/^\d{4,15}$/.test(row?.[0])&&typeof row[2]==='string'&&row[2].trim()&&!notProduct.test(row[2])).map(([item,count,title])=>({item,title:title.replace(/\s+/g,' ').trim().slice(0,200),count:Math.min(99,Math.max(0,Math.round(Number(count))||0))}));
 }catch{return [];}
}

// Adds newly seen products to those remembered. A product someone picked by hand for a food stays.
export function learnProducts(saved,products,known=[]){
 const records=new Map((Array.isArray(saved)?saved:[]).filter(row=>row?.id&&/^\d+$/.test(row.item)).map(row=>[row.id,row])),fresh=new Set();
 for(const {item,title} of products){
  const name=pantryNameFor(title,known),id=foodId(name);
  if(!id||notProduct.test(title)||fresh.has(id)||records.get(id)?.picked)continue;
  records.delete(id);records.set(id,{id,name:name.slice(0,200),item,title});fresh.add(id);
 }
 return [...records.values()].slice(-savedLimit);
}
// Products remembered before are named again from their titles, so better names reach them too.
export function tidyProducts(saved){
 const rows=(Array.isArray(saved)?saved:[]).filter(row=>row?.id&&row.title&&!notProduct.test(row.title));
 const named=rows.map(row=>{if(row.picked)return row;const name=pantryNameFor(row.title);return {...row,name,id:foodId(name)};}),picked=new Set(named.filter(row=>row.picked).map(row=>row.id));
 return [...new Map(named.filter(row=>row.picked||!picked.has(row.id)).map(row=>[row.id,row])).values()];
}
export function pickProduct(saved,food,{item,title}){
 const id=foodId(food);
 return [...(Array.isArray(saved)?saved:[]).filter(row=>row.id!==id),{id,name:tidyFood(food).name,item,title:title||tidyFood(food).name,picked:true}].slice(-savedLimit);
}
export function productFor(grocery,saved){
 const records=Array.isArray(saved)?saved:[],name=tidyFood(grocery.name,grocery.unit).name,id=foodId(name);
 const exact=records.find(row=>row.id===id);if(exact)return exact;
 // "Paper towels" is any product with those words; a food has to be the same food ("White eggs" for eggs).
 if(probablyNotFood(name)){const wanted=wordsOf(name);return records.findLast(row=>{const words=wordsOf(row.title);let at=0;for(const word of words)if(word===wanted[at])at++;return at===wanted.length;})||null;}
 return records.findLast(row=>matchName(row.name,[name]))||null;
}

// How many of a product to order: enough packages for what the list asks, going by the size in its title.
export function productCount(grocery,title,pantry=[]){
 const need=Number(grocery.amount),limit=count=>Math.min(mostEach,Math.max(1,Math.ceil(count-.02)));
 if(!(need>0))return 1;
 const food=tidyFood(grocery.name,grocery.unit),unit=food.unit.toLowerCase(),pack=parseWalmartOrder(`${title}\nQty 1`)[0];
 const purchase=purchaseFor(grocery,packFor(grocery,pantry));
 // "Milk, 1" is one of whatever it comes in, and packages already count themselves.
 if(['pack','box','bag','bottle','carton','jar','can','loaf','tub','package'].includes(unit)&&!(unit==='can'&&pack?.unit==='each'&&pack.amount>1))return limit(need);
 if(unit==='each'&&need===1)return 1;
 if(pack?.amount>0){
  const wanted=foodMeasure(food.name,unit),holds=foodMeasure(food.name,pack.unit);
  const each=['each','can','dozen'].includes(unit)&&pack.unit==='each'?need*(unit==='dozen'?12:1)/pack.amount:wanted.unit===holds.unit&&pack.unit!=='each'?need*wanted.factor/(pack.amount*holds.factor):null;
  if(each)return limit(each);
 }
 return purchase?.size?limit(purchase.count):unit==='each'?limit(need):1;
}

// One address holds the whole order. The same product twice is one line with both amounts.
export function cartLink(lines){
 const totals=new Map();
 for(const {item,count} of lines)if(count>0)totals.set(item,Math.min(99,(totals.get(item)||0)+count));
 return totals.size?cartPage+[...totals].map(([item,count])=>`${item}_${count}`).join(','):'';
}

// On a computer Walmart opens in a smaller window over Hearth. Touch devices keep the ordinary link, which
// can open the Walmart app, and so does a browser that blocks the window.
function openWindow(address){
 if(!matchMedia('(hover: hover) and (pointer: fine)').matches||screen.availWidth<900)return false;
 const width=Math.min(1100,screen.availWidth-80),height=Math.min(860,screen.availHeight-80);
 const left=Math.round(screenX+(outerWidth-width)/2),top=Math.round(screenY+(outerHeight-height)/2);
 const shop=window.open(address,'hearth-walmart',`popup,width=${width},height=${height},left=${left},top=${top}`);
 if(!shop)return false;
 // Walmart's page gets no hold on this one. A window already showing Walmart refuses, and was cut off before.
 try{shop.opener=null;}catch{/* Already Walmart's. */}
 shop.focus();return true;
}

export function installWalmartCart({homeItems,ready,readProducts,saveProducts,getScope,openImport,importOrder,toast,listText}){
 // Dragged to the bookmarks bar once; after that a click on any order sends it here. Clicking it in Hearth only explains.
 const sendSteps=`<ol class="walmart-steps"><li>Once, on a computer: drag this button to your bookmarks bar. <a class="button walmart-bookmark" draggable="true">Send to Hearth</a></li><li>Open <a href="https://www.walmart.com/orders" target="_blank" rel="noopener noreferrer">a past order</a> on walmart.com and click the bookmark. The products open here.</li></ol>`;
 document.body.insertAdjacentHTML('beforeend',`<dialog id="walmartOrderDialog" aria-labelledby="walmartOrderTitle"><form><div class="dialog-heading"><h2 id="walmartOrderTitle">From your Walmart order</h2><button type="button" class="icon" data-close aria-label="Close Walmart order">×</button></div><p id="walmartOrderCount"></p><details><summary>Show products</summary><ul id="walmartOrderItems"></ul></details><label class="check"><input type="checkbox" id="walmartOrderPantry"> Also put this order in my pantry</label><p id="walmartOrderError" class="error" role="alert"></p><div class="dialog-actions"><span class="dialog-spacer"></span><button type="button" class="button" data-close>Cancel</button><button class="primary">Remember these products</button></div></form></dialog>`);
 document.body.insertAdjacentHTML('beforeend',`<dialog id="walmartDialog" aria-labelledby="walmartTitle"><div class="dialog-heading"><h2 id="walmartTitle">Add to Walmart cart</h2><button type="button" class="icon" data-close aria-label="Close Walmart shopping">×</button></div>
  <p id="walmartReady" role="status"></p>
  <details id="walmartTeach"><summary>Teach Hearth your usual products</summary>${sendSteps}<p class="walmart-or muted">Without the bookmark: open the order, press Ctrl+A then Ctrl+C to copy the whole page, and come back here.</p><div class="walmart-paste"><button type="button" class="button" id="walmartClipboard">Use what I copied</button><textarea id="walmartPaste" rows="1" aria-label="Paste products copied from walmart.com" placeholder="or paste here"></textarea></div><p id="walmartLearned" class="muted" role="status"></p></details>
  <section id="walmartMissing"><h3>Choose a product</h3><p class="muted">Find it at Walmart, then paste the product page's link. Hearth remembers it for next time.</p><div id="walmartMissingRows"></div></section>
  <section id="walmartMatched"><h3>Ready for your cart</h3><div id="walmartMatchedRows"></div></section>
  <div class="dialog-actions walmart-send"><a class="primary" id="walmartSend" target="_blank" rel="noopener noreferrer"></a></div>
  <div id="walmartAfter" class="hidden"><p><span id="walmartOpened"></span> Check the cart there and pay as usual. Pressing the button again adds everything a second time.</p><p class="muted">If Walmart showed an error, one product may be unavailable. Send smaller groups to find it:</p><div id="walmartGroups"></div></div>
  <p class="muted walmart-import-note">Order arrived? <button type="button" class="text-button" id="walmartImportLink">Import it into your pantry</button></p>
  <details id="walmartCopy"><summary>Copy the list instead</summary><textarea id="walmartList" rows="6" readonly aria-label="Your shopping list"></textarea><button type="button" class="button" id="copyWalmartList">Copy list</button><p id="walmartCopyStatus" role="status" aria-live="polite"></p></details></dialog>`);
 const dialog=document.querySelector('#walmartDialog'),$=selector=>dialog.querySelector(selector);
 const counts=new Map(),changing=new Set();let account=null;
 const groceries=()=>homeItems('groceries').filter(item=>!item.done&&item.name);
 const search=item=>'https://www.walmart.com/search?q='+encodeURIComponent(tidyFood(item.name,item.unit).name);
 const nameOf=item=>listName(tidyFood(item.name,item.unit).name);

 function rows(){
  const saved=readProducts(),pantry=homeItems('pantry');
  return groceries().map(item=>{
   const product=changing.has(item.id)?null:productFor(item,saved),buy=buyingText(item,packFor(item,pantry)).buy;
   return {item,product,buy,count:product?counts.get(item.id)??productCount(item,product.title,pantry):0};
  });
 }
 function send(){
  const lines=rows().filter(row=>row.product&&row.count>0).map(row=>({item:row.product.item,count:row.count})),button=$('#walmartSend'),link=cartLink(lines);
  button.classList.toggle('hidden',!link);if(link)button.href=link;else button.removeAttribute('href');
  button.textContent=`Add ${lines.length} ${lines.length===1?'item':'items'} to Walmart cart ↗`;
  const groups=[];for(let at=0;at<lines.length;at+=10)groups.push(lines.slice(at,at+10));
  $('#walmartGroups').innerHTML=groups.map((group,index)=>`<a class="button" href="${esc(cartLink(group))}" target="_blank" rel="noopener noreferrer">Items ${index*10+1}–${index*10+group.length} ↗</a>`).join('');
 }
 function render(){
  const all=rows(),missing=all.filter(row=>!row.product),matched=all.filter(row=>row.product);
  $('#walmartReady').textContent=`${matched.length} of ${all.length} ${all.length===1?'item':'items'} ready.${missing.length&&matched.length?' The rest need a product first, or you can add them at Walmart yourself.':''}`;
  $('#walmartMissing').classList.toggle('hidden',!missing.length);$('#walmartMatched').classList.toggle('hidden',!matched.length);
  $('#walmartMissingRows').innerHTML=missing.map(({item,buy})=>`<div class="walmart-row"><span><strong>${esc(nameOf(item))}</strong><small>${esc(buy)}</small></span><a class="button" href="${esc(search(item))}" target="_blank" rel="noopener noreferrer" aria-label="Find ${esc(nameOf(item))} at Walmart">Find ↗</a><input type="url" data-walmart-link="${esc(item.id)}" aria-label="Walmart link for ${esc(nameOf(item))}" placeholder="Paste product link" autocomplete="off"></div>`).join('');
  $('#walmartMatchedRows').innerHTML=matched.map(({item,product,buy,count})=>`<div class="walmart-row"><span><strong>${esc(nameOf(item))}</strong><small>${esc([buy&&'Buy '+buy,product.title].filter(Boolean).join(' · '))}</small></span><input type="number" min="0" max="99" step="1" value="${count}" data-walmart-count="${esc(item.id)}" aria-label="How many: ${esc(nameOf(item))}"><button type="button" class="text-button" data-walmart-change="${esc(item.id)}" aria-label="Change the product for ${esc(nameOf(item))}">Change</button></div>`).join('');
  send();
 }
 function learn(html,text){
  return remember(productsFromCopy(html,text));
 }
 function remember(products){
  if(products.length)saveProducts(learnProducts(readProducts(),products,groceries().map(item=>item.name)));
  return products.length;
 }
 function learnCopied(html,text){
  let count=0;try{count=learn(html,text);}catch(error){$('#walmartLearned').textContent=error.message;return;}
  render();
  $('#walmartLearned').textContent=count?`Learned ${count} ${count===1?'product':'products'}. ${$('#walmartReady').textContent}`:'No product links in that. Copy from walmart.com in a computer’s browser; the Walmart app leaves the links out.';
 }
 $('#walmartPaste').addEventListener('paste',event=>{event.preventDefault();learnCopied(event.clipboardData.getData('text/html'),event.clipboardData.getData('text/plain'));});
 $('#walmartClipboard').classList.toggle('hidden',typeof navigator.clipboard?.read!=='function');
 $('#walmartClipboard').onclick=async()=>{
  try{
   const [copied]=await navigator.clipboard.read(),part=async type=>copied?.types.includes(type)?(await copied.getType(type)).text():'';
   learnCopied(await part('text/html'),await part('text/plain'));
  }catch{$('#walmartLearned').textContent='This browser didn’t allow reading the clipboard. Paste into the box instead.';$('#walmartPaste').focus();}
 };
 for(const bookmark of document.querySelectorAll('.walmart-bookmark')){
  bookmark.setAttribute('href',sendBookmark(location.origin));
  bookmark.onclick=event=>{event.preventDefault();toast('Drag this button up to your bookmarks bar. Press Ctrl+Shift+B if the bar is hidden.');};
 }

 // An order sent by the bookmark waits here until someone is signed in, then asks before changing anything.
 const orderDialog=document.querySelector('#walmartOrderDialog'),part=selector=>orderDialog.querySelector(selector);let sent=null;
 function receive(){
  if(orderDialog.open)return;
  if(!sent){try{sent=JSON.parse(sessionStorage.getItem('hearth-walmart-order'));}catch{/* Nothing waiting. */}}
  if(!Array.isArray(sent)||!ready()||document.querySelector('dialog[open]'))return;
  const ordered=sent.some(product=>product.count);
  part('#walmartOrderCount').textContent=sent.length?`${sent.length} ${sent.length===1?'product':'products'} found. Hearth will remember them for Add to Walmart cart.`:'No products came through. Scroll to the end of the order so everything loads, then click the bookmark again.';
  part('#walmartOrderItems').innerHTML=sent.map(({title,count})=>`<li>${esc(title)}${count?` <small class="muted">Qty ${count}</small>`:''}</li>`).join('');
  part('#walmartOrderPantry').checked=ordered&&fromPantry();part('#walmartOrderPantry').closest('label').classList.toggle('hidden',!ordered);
  part('.primary').disabled=!sent.length;part('#walmartOrderError').textContent='';account=getScope();
  orderDialog.showModal();
 }
 // True for two hours after Open my Walmart orders was pressed in the pantry's import window.
 function fromPantry(){try{return Date.now()-Number(localStorage.getItem('hearth-walmart-pantry')||0)<72e5;}catch{return false;}}
 // The order is kept until someone answers, so a reload or a change of account while signing in brings it back.
 const answered=()=>{sent=null;try{sessionStorage.removeItem('hearth-walmart-order');localStorage.removeItem('hearth-walmart-pantry');}catch{/* Kept only for this visit. */}};
 orderDialog.addEventListener('close',()=>{sent=null;});orderDialog.addEventListener('cancel',answered);
 for(const close of orderDialog.querySelectorAll('[data-close]'))close.addEventListener('click',answered);
 part('form').onsubmit=event=>{
  event.preventDefault();if(getScope()!==account)return orderDialog.close();
  const products=sent,pantry=part('#walmartOrderPantry').checked;
  try{remember(products);}catch(error){part('#walmartOrderError').textContent=error.message;return;}
  answered();orderDialog.close();
  if(pantry)importOrder(products.filter(product=>product.count).map(product=>`${product.title}\nQty ${product.count}`).join('\n'));
  else toast(`Remembered ${products.length} ${products.length===1?'product':'products'}.`,{actionLabel:'Open Walmart cart',action:open});
 };
 dialog.addEventListener('input',event=>{
  const count=event.target.closest('[data-walmart-count]'),link=event.target.closest('[data-walmart-link]');
  if(count){const value=Math.round(count.valueAsNumber);counts.set(count.dataset.walmartCount,Number.isFinite(value)?Math.min(99,Math.max(0,value)):0);send();}
  if(link){
   const product=productFromLink(link.value),item=groceries().find(row=>row.id===link.dataset.walmartLink);
   link.setCustomValidity(link.value&&!product?'Paste the address of a product page, such as walmart.com/ip/…':'');
   if(!product||!item)return void(link.value.length>12&&link.reportValidity());
   if(getScope()!==account)return dialog.close();
   try{saveProducts(pickProduct(readProducts(),tidyFood(item.name,item.unit).name,product));}catch(error){$('#walmartReady').textContent=error.message;return;}
   changing.delete(item.id);counts.delete(item.id);render();
   (dialog.querySelector('[data-walmart-link]')||$('#walmartSend')).focus();
  }
 });
 // The cart and product searches, here and on a shopping item. Past orders stay in a tab: the bookmark needs its bookmarks bar.
 document.addEventListener('click',event=>{
  const shop=event.target.closest?.('a[href^="https://www.walmart.com/sc/cart/"],a[href^="https://www.walmart.com/search"]');
  if(!shop||event.ctrlKey||event.metaKey||event.shiftKey)return;
  const opened=openWindow(shop.href);if(opened)event.preventDefault();
  $('#walmartOpened').textContent=opened?'Walmart is open in its own window. Close it to come back here.':'Opened Walmart in a new tab.';
 });
 dialog.addEventListener('click',event=>{
  const change=event.target.closest('[data-walmart-change]');
  if(change){changing.add(change.dataset.walmartChange);render();dialog.querySelector(`[data-walmart-link="${CSS.escape(change.dataset.walmartChange)}"]`)?.focus();}
 });
 $('#walmartSend').onclick=()=>$('#walmartAfter').classList.remove('hidden');
 $('#walmartImportLink').onclick=()=>openImport();
 $('#copyWalmartList').onclick=async()=>{
  const button=$('#copyWalmartList'),text=$('#walmartList').value;button.disabled=true;
  try{await navigator.clipboard.writeText(text);$('#walmartCopyStatus').textContent='Shopping list copied.';}
  catch{$('#walmartList').focus();$('#walmartList').select();$('#walmartCopyStatus').textContent='Select and copy the list above. Automatic copying is unavailable in this browser.';}
  finally{button.disabled=false;}
 };
 function open(){
  account=getScope();counts.clear();changing.clear();
  $('#walmartList').value=listText();$('#walmartCopyStatus').textContent=$('#walmartLearned').textContent='';$('#walmartAfter').classList.add('hidden');$('#walmartCopy').open=false;
  render();$('#walmartTeach').open=!rows().some(row=>row.product);dialog.showModal();dialog.scrollTop=0;
 }
 return {open,learn,receive};
}
