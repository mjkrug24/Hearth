import {test,expect} from '@playwright/test';

async function startRoutine(page,{previous=false}={}){
 await page.setViewportSize({width:320,height:720});
 await page.clock.install({time:new Date('2026-12-11T17:00:00Z')});
 await page.addInitScript(previous=>{
  localStorage.setItem('hearth-guest','1');
  if(localStorage.getItem('hearth-workouts-device'))return;
  localStorage.setItem('hearth-workouts-device',JSON.stringify({
   profile:{equipment:['dumbbells']},sessions:previous?[{id:'last-press',date:'2026-12-08',entries:[{
    exerciseId:'dumbbell-floor-press',sets:[{reps:11,load:22.5,effort:8},{reps:9,load:22.5,effort:7}]
   }]}]:[],templates:[{
    id:'active-routine',name:'At home',entries:[
     {exerciseId:'dumbbell-floor-press',sets:[{reps:12,load:25},{reps:10,load:27.5}]},
     {exerciseId:'side-plank',sets:[{reps:35,load:''}]}
    ]
   }]
  }));
 },previous);
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await expect(page.locator('#quickAddBtn')).toBeVisible();
 await page.locator('[data-app=workouts]').click();
 await page.locator('#workoutLibraryTab').click();
 await page.locator('[data-template-action=start]').click();
}

const logs=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('hearth-workouts-device')).sessions);

test('Rate a single set, resume with the running rest timer, and save the sets actually done',async({page})=>{
 await startRoutine(page);
 const dialog=page.locator('#workoutDialog');
 const row=dialog.locator('.workout-set:visible');
 await expect(row).toHaveCount(1);
 await expect(row.locator('.workout-reps')).toHaveValue('12');
 await expect(row.locator('.workout-load')).toHaveValue('25');
 expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 // Nothing logged yet: Save is a quiet button, so Log set is the one main action.
 await expect(dialog.locator('#workoutSave')).toHaveClass(/\bbutton\b/);await expect(dialog.locator('#workoutSave')).not.toHaveClass(/\bprimary\b/);
 await row.locator('.workout-reps').fill('13');
 await row.locator('.workout-reps').press('Enter');
 await expect(dialog.getByRole('button',{name:'Log set',exact:true})).toBeFocused();
 await dialog.getByRole('button',{name:'Rate effort 7 of 10',exact:true}).click();
 await expect(row.locator('.workout-reps')).toHaveValue('10');
 await expect(dialog.locator('#workoutSave')).toHaveClass(/\bprimary\b/);
 await expect(row.locator('.workout-load')).toHaveValue('27.5');
 await expect(dialog.locator('#workoutRestStart')).toHaveText('Pause rest');
 await page.clock.fastForward(20000);
 await expect(dialog.locator('#workoutRestTime')).toHaveText('1:10');
 expect(await logs(page)).toEqual([]);

 await dialog.getByRole('button',{name:'Save for later',exact:true}).click();
 await page.reload();
 await page.locator('[data-app=workouts]').click();
 await expect(page.locator('#workoutResumeSummary')).toContainText('1 set');
 await page.locator('#workoutResume').click();
 await expect(row.locator('.workout-reps')).toHaveValue('10');
 await expect(dialog.locator('#workoutRestTime')).toHaveText(/1:0[7-9]|1:10/);
 await dialog.getByRole('button',{name:'Show all sets',exact:true}).click();
 await expect(row).toHaveCount(3);
 await expect(row.first().locator('.workout-effort')).toHaveValue('7');
 await expect(row.first().locator('.workout-reps')).toHaveValue('13');
 await dialog.getByRole('button',{name:'Log one set at a time',exact:true}).click();
 await dialog.getByRole('button',{name:'Skip set',exact:true}).click();
 await expect(row.getByLabel('Seconds for Side plank set 1',{exact:true})).toHaveValue('35');
 await dialog.getByRole('button',{name:'Rate effort 6 of 10',exact:true}).click();
 await expect(dialog.locator('#workoutSetProgress')).toHaveText('2 of 3 sets logged');
 await dialog.getByRole('button',{name:'Save completed sets',exact:true}).click();
 await expect(dialog).toBeHidden();
 await expect(page.locator('#workoutResume')).toBeHidden();
 expect((await logs(page))[0].entries.map(entry=>entry.sets)).toEqual([
  [{reps:13,load:25,effort:7}],
  [{reps:35,load:0,effort:6,unit:'seconds'}]
 ]);
});

test('Prior values follow the active set and only explicitly logged unrated sets are saved',async({page})=>{
 await startRoutine(page,{previous:true});
 const dialog=page.locator('#workoutDialog');
 const current=dialog.locator('.workout-set:visible');
 await expect(current.locator('.workout-set-previous')).toContainText('11 reps at 22.5 lb');
 await expect(current.locator('.workout-load')).toHaveValue('25');
 await current.locator('.workout-reps').fill('13');
 await dialog.getByRole('button',{name:'Log set',exact:true}).click();
 await expect(current.locator('.workout-set-previous')).toContainText('9 reps at 22.5 lb');
 await expect(dialog.locator('#workoutSetMeter')).toHaveAttribute('value','1');
 await dialog.getByRole('button',{name:'Show all sets'}).click();
 await expect(current.first().locator('.workout-set-state')).toHaveText('Logged');
 await expect(current.first().locator('.workout-effort')).toHaveValue('');

 await current.nth(1).locator('.workout-effort').selectOption('8');
 await dialog.getByRole('button',{name:'Undo log for set 2 of Dumbbell floor press'}).click();
 await expect(current.nth(1).locator('.workout-effort')).toHaveValue('');
 await current.last().locator('.workout-reps').fill('0');
 await dialog.getByRole('button',{name:'Save completed sets'}).click();
 await expect(dialog).toBeHidden();
 expect((await logs(page))[0].entries).toEqual([
  {exerciseId:'dumbbell-floor-press',sets:[{reps:13,load:25,completed:true}]}
 ]);
});

test('Discarding a workout explicitly removes the unfinished draft without a history entry',async({page})=>{
 await startRoutine(page);
 const dialog=page.locator('#workoutDialog');
 await dialog.getByRole('button',{name:'Rate effort 6 of 10',exact:true}).click();
 page.once('dialog',confirm=>confirm.accept());
 await dialog.getByRole('button',{name:'Discard draft',exact:true}).click();
 await expect(dialog).toBeHidden();
 await page.reload();
 await page.locator('[data-app=workouts]').click();
 await expect(page.locator('#workoutResume')).toBeHidden();
 expect(await logs(page)).toEqual([]);
});

test('The next set starts at the weight you just used and shows it as today’s set',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{
  localStorage.setItem('hearth-guest','1');
  if(localStorage.getItem('hearth-workouts-device'))return;
  localStorage.setItem('hearth-workouts-device',JSON.stringify({profile:{equipment:['dumbbells']},sessions:[],templates:[{
   id:'carry',name:'Carry',entries:[{exerciseId:'dumbbell-floor-press',sets:[{reps:10,load:''},{reps:10,load:''},{reps:8,load:30}]}]}]}));
 });
 await page.route('**/api/google/status',route=>route.fulfill({json:{configured:false,connected:false}}));
 await page.goto('/');
 await page.locator('[data-app=workouts]').click();
 await page.locator('#workoutLibraryTab').click();
 await page.locator('[data-template-action=start]').click();
 const dialog=page.locator('#workoutDialog');
 await dialog.getByLabel('Weight in pounds for Dumbbell floor press set 1').fill('25');
 await dialog.locator('[data-rate-set="7"]').click();
 const set2=dialog.locator('[data-workout-set="1"]');
 await expect(dialog.getByLabel('Weight in pounds for Dumbbell floor press set 2')).toHaveValue('25');
 await expect(set2.locator('.workout-set-previous')).toHaveText('Set 1 today10 reps at 25 lb · 7/10 effort');
 // A weight you planned or typed for a later set is kept.
 await expect(dialog.getByLabel('Weight in pounds for Dumbbell floor press set 3')).toHaveValue('30');
});
