import {test} from 'node:test';
import assert from 'node:assert/strict';
import media from '../api/media.js';
import {namesIn} from '../api/_lib/seen.js';
import {greeting,personFor} from '../person-page.js';

const project='https://hearth.example.test',address='ab'.repeat(16);
const body=(...names)=>({alarm:{name:'Known face',triggers:names.map(value=>({key:'face_known',device:'X',value}))},timestamp:1});
function setup(t,answer=()=>Response.json(true)){
 for(const [name,value] of Object.entries({HEARTH_BACKEND:'supabase',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'})){const previous=process.env[name];process.env[name]=value;t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});}
 const asked=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(String(url),project+'/rest/v1/rpc/hearth_face_seen');asked.push(JSON.parse(options.body));return answer();});
 return asked;
}
async function call(to,data,method='POST'){
 const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;}};
 await media({method,headers:{},query:{hearthSeen:'1',to},body:data},res);return res;
}
test('A recognized face is passed on with the household’s address, and nothing else is',async t=>{
 const asked=setup(t);
 assert.equal((await call(address,body('Mike Krug','Mike Krug',' Ellie '))).code,200);
 assert.deepEqual(asked,[{p_link:address,p_names:['Mike Krug','Ellie']}]);
 // Protect's test button names nobody.
 assert.equal((await call(address,{alarm:{triggers:[{key:'face_known',device:'FAKE_MAC'}]}})).code,200);
 for(const bad of [undefined,'','short',address+'0',['a'],address.toUpperCase()])assert.equal((await call(bad,body('Mike'))).code,404);
 assert.equal((await call(address,body('Mike'),'GET')).code,405);assert.equal(asked.length,1);
});
test('An unknown address and an unreachable database are told apart',async t=>{
 let answer=()=>Response.json(false);setup(t,()=>answer());
 assert.equal((await call(address,body('Mike'))).code,404);
 answer=()=>Response.json({},{status:500});assert.equal((await call(address,body('Mike'))).code,502);
});
test('Only known faces are read from what Protect sends',()=>{
 assert.deepEqual(namesIn({alarm:{triggers:[{key:'person',value:'x'},{key:'face_unknown',value:'y'},{key:'face_known',value:5},null,{key:'face_known',value:'Emilee'}]}}),['Emilee']);
 for(const odd of [null,'text',[],{},{alarm:{triggers:'no'}}])assert.deepEqual(namesIn(odd),[]);
});
test('Faces are matched to people by full name, then by a first name only one person has',()=>{
 assert.equal(personFor('Mike Krug',['Mike','Emilee','Ellie']),'Mike');assert.equal(personFor('ellie',['Mike','Ellie']),'Ellie');
 assert.equal(personFor('Nicole Smith',['Mike']),'');assert.equal(personFor('Sam Lee',['Sam Ray','Sam Fox']),'');assert.equal(personFor('',['Mike']),'');assert.equal(personFor('Mikey',['Mike']),'');
 assert.deepEqual([2,8,13,19].map(greeting),['Hello','Good morning','Good afternoon','Good evening']);
});
