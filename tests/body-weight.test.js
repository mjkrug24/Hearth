import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeBodyWeights,recordWeight,weightSummary} from '../body-weight.js';

test('body weights keep one valid entry per day, newest edit winning, oldest day first',()=>{
 const list=normalizeBodyWeights([
  {id:'a',date:'2026-09-10',weight:181.24,updatedAt:'2026-09-10T08:00:00Z'},
  {id:'b',date:'2026-09-10',weight:180.8,updatedAt:'2026-09-10T09:00:00Z'},
  {id:'c',date:'2026-09-01',weight:'182'},
  {id:'d',date:'not-a-date',weight:180},{id:'',date:'2026-09-02',weight:180},{id:'e',date:'2026-09-03',weight:20}
 ]);
 assert.deepEqual(list.map(entry=>[entry.id,entry.date,entry.weight]),[['c','2026-09-01',182],['b','2026-09-10',180.8]]);
});

test('recording a weight replaces that day and keeps its id',()=>{
 const now=new Date('2026-09-15T12:00:00Z');
 let list=recordWeight([],'2026-09-15',180.44,{now,newId:()=>'new'});
 assert.deepEqual(list,[{id:'new',date:'2026-09-15',weight:180.4,updatedAt:now.toISOString()}]);
 list=recordWeight(list,'2026-09-15',179.9,{now,newId:()=>'other'});
 assert.deepEqual(list.map(entry=>[entry.id,entry.weight]),[['new',179.9]]);
 assert.throws(()=>recordWeight(list,'2026-09-15',12),/between 50 and 1000 lb/);
 assert.throws(()=>recordWeight(list,'bad',180),/valid date/);
});

test('the summary compares the latest weight with the first one in the 30 days before it',()=>{
 const list=[{id:'1',date:'2026-08-01',weight:190},{id:'2',date:'2026-08-20',weight:184},{id:'3',date:'2026-09-10',weight:181.5},{id:'4',date:'2026-09-20',weight:179}];
 const summary=weightSummary(list,'2026-09-15');
 assert.equal(summary.latest.weight,181.5);
 assert.equal(summary.from.date,'2026-08-20');
 assert.equal(summary.change,-2.5);
 assert.equal(weightSummary([{id:'1',date:'2026-09-10',weight:180}],'2026-09-15').change,null);
 assert.equal(weightSummary([],'2026-09-15'),null);
});

test('the trend shows the latest weight, a neutral change, a sparkline by date and a table',async()=>{
 const {weightTrendHTML}=await import('../body-weight.js');
 assert.match(weightTrendHTML([],'2026-09-15'),/Log your weight/);
 const html=weightTrendHTML([{id:'1',date:'2026-08-20',weight:184},{id:'2',date:'2026-09-10',weight:181.5}],'2026-09-15');
 assert.match(html,/<strong>181\.5 lb<\/strong><span>Sep 10<\/span>/);
 assert.match(html,/−2\.5 lb since Aug 20/);
 assert.match(html,/aria-label="Body weight over the last 30 days: 184 lb on Aug 20 to 181\.5 lb on Sep 10, 2 weigh-ins"/);
 assert.match(html,/polyline points="30,14\.3 100,85\.7"/);
 assert.equal((html.match(/data-delete-weight=/g)||[]).length,2);
 assert.doesNotMatch(weightTrendHTML([{id:'1',date:'2026-09-10',weight:181.5}],'2026-09-15'),/body-weight-spark|since/);
});
