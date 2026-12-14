import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStapleRules,stapleRestocks,stapleShoppingChanges} from '../staple-model.js';

const date='2026-09-15';
const rule=(name,unit,minimum,id=name)=>({id,name,unit,minimum});
const item=(name,unit,amount,extras={})=>({id:crypto.randomUUID(),name,unit,amount,...extras});

test('Staple suggestions count available compatible stock, pending buys and purchases',()=>{
 const inputs=[rule('Milk','ml',1000),rule('Eggs','each',6)];
 const pantry=[item('milk','l',.4,{expires:date}),item('Milk','ml',500,{expires:'2026-09-14'}),item('eggs','each',2)];
 const groceries=[item('Milk','l',.2,{done:true}),item('Milk','ml',100,{pending:true}),item('Eggs','each',2)];
 const suggestions=stapleRestocks(inputs,pantry,groceries,date);
 assert.deepEqual(suggestions.map(({name,owned,listed,amount})=>({name,owned,listed,amount})),[
  {name:'Milk',owned:400,listed:300,amount:300},{name:'Eggs',owned:2,listed:2,amount:2}
 ]);
});

test('Compatible staple rules deduplicate and purchases with unknown quantities wait for put-away',()=>{
 const first=rule('Rice','kg',1),duplicate=rule(' rice ','g',500,'other');
 assert.deepEqual(normalizeStapleRules([first,duplicate,rule('Beans','can',0),rule('Bread','missing',2)]),[first]);
 const [suggestion]=stapleRestocks([first],[],[item('Rice','g',0,{done:true})],date);
 assert.equal(suggestion.amount,0);
 assert.equal(suggestion.pendingQuantity,true);
});

test('Confirmed restocks top up one compatible grocery without reopening purchases',()=>{
 const purchased=item('Milk','l',.15,{kind:'groceries',done:true}),pending=item('Milk','l',.2,{kind:'groceries',planAmount:.1,quantity:'Brand A'});
 const input=[rule('Milk','ml',600),rule('Eggs','each',6)];
 const groceries=[purchased,pending];
 const [milk,eggs]=stapleRestocks(input,[item('Milk','ml',100)],groceries,date);
 const changes=stapleShoppingChanges([milk,eggs],groceries);
 assert.deepEqual(changes[0],{item:{...pending,amount:.35}});
 assert.equal(changes[1].item.kind,'groceries');
 assert.equal(changes[1].item.amount,6);
 const after=stapleRestocks(input,[item('Milk','ml',100)],[purchased,...changes.map(({item})=>item)],date);
 assert.deepEqual(after.map(row=>row.amount),[0,0]);
});

test('Small converted restocks preserve the amount and the planned share of the grocery',()=>{
 const grocery=item('Milk','l',.3,{kind:'groceries',planAmount:.2});
 const [row]=stapleRestocks([rule('Milk','ml',301)],[],[grocery],date);
 assert.deepEqual(stapleShoppingChanges([row],[grocery]),[{item:{...grocery,unit:'ml',amount:301,planAmount:200}}]);
});
