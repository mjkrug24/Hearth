import {lookup as dnsLookup} from 'node:dns/promises';
import {addAbortListener} from 'node:events';
import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {BlockList,isIP} from 'node:net';
import {failure} from './google.js';

const maxPageBytes=2_500_000;
const maxRedirects=3;
const redirects=new Set([301,302,303,307,308]);
const blockedIPv4=new BlockList();
for(const [address,bits] of [
 ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
 ['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],
 ['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]
])blockedIPv4.addSubnet(address,bits,'ipv4');
const globalIPv6=new BlockList();
globalIPv6.addSubnet('2000::',3,'ipv6');
const blockedIPv6=new BlockList();
for(const [address,bits] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]]){
 blockedIPv6.addSubnet(address,bits,'ipv6');
}

function isPublicAddress(address){
 const family=isIP(address);
 if(family===4)return !blockedIPv4.check(address,'ipv4');
 return family===6&&globalIPv6.check(address,'ipv6')&&!blockedIPv6.check(address,'ipv6');
}

function publicURL(value,base){
 let url;
 if(typeof value==='string'&&value.length<=2048){
  try{url=new URL(value,base);}catch{}
 }
 if(!url||!['http:','https:'].includes(url.protocol)||url.port||url.username||url.password){
  throw failure('Enter a public recipe link starting with http:// or https://.');
 }
 url.hash='';
 return url;
}

async function publicAddress(url,lookup,signal){
 signal.throwIfAborted();
 const hostname=url.hostname.replace(/^\[|\]$/g,'').replace(/\.$/,'');
 const family=isIP(hostname);
 if(!family&&(!hostname.includes('.')||/\.(?:localhost|local|internal|test|invalid|onion)$/.test(hostname))){
  throw failure('Enter a recipe link on a public website.');
 }
 let addresses,abortListener;
 try{
  const deadline=new Promise((resolve,reject)=>{
   abortListener=addAbortListener(signal,()=>reject(signal.reason));
  });
  addresses=family?[{address:hostname,family}]:await Promise.race([deadline,lookup(hostname,{all:true})]);
 }catch{
  signal.throwIfAborted();
  throw failure('Could not find the recipe website. Check the link and try again.',422);
 }finally{abortListener?.[Symbol.dispose]();}
 signal.throwIfAborted();
 if(!addresses.length||addresses.some(({address})=>!isPublicAddress(address))){
  throw failure('Enter a recipe link on a public website.');
 }
 return addresses.find(entry=>entry.family===4)||addresses[0];
}

function requestPage(url,address,signal){
 return new Promise((resolve,reject)=>{
  const request=url.protocol==='https:'?httpsRequest:httpRequest;
  // Keep the original host and TLS name but use the validated address for the connection.
  const connection=request(url,{
   signal,agent:false,family:address.family,autoSelectFamily:false,
   lookup:(_hostname,_options,callback)=>callback(null,address.address,address.family),
   headers:{Accept:'text/html, application/xhtml+xml','Accept-Encoding':'identity','User-Agent':'Hearth recipe import'}
  },resolve);
  connection.on('error',reject);
  connection.end();
 });
}

async function readHTML(response){
 const type=String(response.headers['content-type']||'');
 const encoding=String(response.headers['content-encoding']||'identity').toLowerCase();
 if((type&&!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(type))||encoding!=='identity'){
  response.destroy();
  throw failure('The recipe link did not return a readable web page.',422);
 }
 if(Number(response.headers['content-length'])>maxPageBytes){
  response.destroy();
  throw failure('This page is too large to import. Try another recipe link.',422);
 }
 const chunks=[];
 let received=0;
 for await(const chunk of response){
  received+=chunk.length;
  if(received>maxPageBytes)throw failure('This page is too large to import. Try another recipe link.',422);
  chunks.push(chunk);
 }
 let decoder;
 try{decoder=new TextDecoder(type.match(/\bcharset\s*=\s*["']?([\w-]+)/i)?.[1]||'utf-8');}
 catch{decoder=new TextDecoder();}
 return decoder.decode(Buffer.concat(chunks,received));
}

export async function fetchPublicRecipePage(value,{lookup=dnsLookup,request=requestPage,signal=AbortSignal.timeout(7500)}={}){
 let url=publicURL(value);
 try{
  for(let count=0;count<=maxRedirects;count++){
   const address=await publicAddress(url,lookup,signal);
   const response=await request(url,address,signal);
   if(redirects.has(response.statusCode)){
    const location=response.headers.location;
    response.destroy();
    if(!location||count===maxRedirects)throw failure('The recipe website redirected too many times.',422);
    url=publicURL(location,url);
    continue;
   }
   if(response.statusCode!==200){
    response.destroy();
    throw failure('The recipe website could not be opened. Try another public recipe link.',422);
   }
   return {html:await readHTML(response),sourceUrl:url.href};
  }
 }catch(error){
  if(error.status)throw error;
  if(signal.aborted)throw failure('The recipe website took too long to respond. Try again.',504);
  throw failure('Could not reach the recipe website. Check the link or try again.',422);
 }
}
