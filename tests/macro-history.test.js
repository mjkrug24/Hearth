import test from 'node:test';
import assert from 'node:assert/strict';
import {chartMax,recentDays,weekChartHTML} from '../macro-history.js';

test('recent days total calories and protein per day, oldest first',()=>{
 const logs=[
  {date:'2026-09-15',macros:{protein:30,carbs:40,fat:10,calories:400}},
  {date:'2026-09-15',macros:{protein:20,carbs:0,fat:0}},
  {date:'2026-09-10',macros:{protein:10,carbs:10,fat:10,calories:200}},
  {date:'2026-09-08',macros:{protein:99,carbs:0,fat:0,calories:999}}
 ];
 const days=recentDays(logs,'2026-09-15');
 assert.deepEqual(days.map(day=>day.date),['2026-09-09','2026-09-10','2026-09-11','2026-09-12','2026-09-13','2026-09-14','2026-09-15']);
 assert.deepEqual(days.map(day=>day.calories),[0,200,0,0,0,0,480]);
 assert.equal(days[6].protein,50);
});

test('the scale leaves headroom above the tallest column or the target',()=>{
 assert.equal(chartMax([1640,900],1905),2500);
 assert.equal(chartMax([2600],1905),3000);
 assert.equal(chartMax([0,0]),0);
});

test('the chart is empty without logged food, and labels only the selected day',()=>{
 const empty=recentDays([], '2026-09-15');
 assert.equal(weekChartHTML(empty,{selected:'2026-09-15',target:1905}),'');
 const days=recentDays([{date:'2026-09-14',macros:{protein:40,carbs:0,fat:0,calories:1640}},{date:'2026-09-15',macros:{protein:10,carbs:0,fat:0,calories:500}}],'2026-09-15');
 const html=weekChartHTML(days,{selected:'2026-09-15',target:1905});
 assert.equal((html.match(/class="column-chart-value"/g)||[]).length,1);
 assert.match(html,/Target 1,905/);
 assert.match(html,/<td>1,640<\/td><td>40<\/td>/);
 assert.doesNotMatch(weekChartHTML(days,{selected:'2026-09-15'}),/column-chart-target/);
});

test('copying a day keeps the foods in order with new ids and no planned-meal link',async()=>{
 const {copyDayEntries}=await import('../macro-history.js');
 const logs=[
  {id:'b',date:'2026-09-14',name:'Chili',servings:1,mealId:'meal-1',recipeId:'chili',macros:{protein:30,carbs:40,fat:10},createdAt:'2026-09-14T18:00:00.000Z'},
  {id:'a',date:'2026-09-14',name:'Oats',servings:1,macros:{protein:10,carbs:50,fat:5},createdAt:'2026-09-14T08:00:00.000Z',updatedAt:'2026-09-14T09:00:00.000Z'},
  {id:'c',date:'2026-09-13',name:'Toast',macros:{protein:5,carbs:20,fat:2}},
 ];
 let n=0;
 const copied=copyDayEntries(logs,'2026-09-14','2026-09-15',{now:new Date('2026-09-15T07:00:00Z'),newId:()=>'new-'+(++n)});
 assert.deepEqual(copied.map(entry=>[entry.id,entry.name,entry.date,entry.createdAt]),[['new-1','Oats','2026-09-15','2026-09-15T07:00:00.000Z'],['new-2','Chili','2026-09-15','2026-09-15T07:00:00.001Z']]);
 assert.equal(copied[1].mealId,undefined);
 assert.equal(copied[1].recipeId,'chili');
 assert.equal(copied[0].updatedAt,undefined);
 assert.deepEqual(copyDayEntries(logs,'2026-09-12','2026-09-15'),[]);
});

test('the weekly chart averages only the days with food logged',()=>{
 const day=(date,calories,protein)=>({date,calories,protein});
 const days=[day('2026-09-09',0,0),day('2026-09-10',2100,105),day('2026-09-11',0,0),day('2026-09-12',1800,90),day('2026-09-13',1500,96),day('2026-09-14',0,0),day('2026-09-15',1250,62)];
 assert.match(weekChartHTML(days,{selected:'2026-09-15',target:1905}),/<span>Average 1,663 kcal · 88 g protein over 4 logged days<\/span>/);
 const single=days.map(row=>row.date==='2026-09-15'?row:day(row.date,0,0));
 assert.match(weekChartHTML(single,{selected:'2026-09-15'}),/<span>Calories per day<\/span>/);
});
