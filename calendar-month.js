// Calendar month view that scrolls endlessly: a window of whole weeks around the focused month
// grows as you approach either end. The month in view drives the title, mini calendar and dimming.
import {dateKey,parseDay,addDays,pad,eventsByDay} from './calendar-model.js';

export function createMonthView({state,$,events,chip,taskChips,tasks,esc,renderMini,monthTitle,updateCalendarRegion,decorateTimedEvents,sync}){
 const monthKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1),addMonths=(d,n)=>new Date(d.getFullYear(),d.getMonth()+n,1);
 const MONTH_STEP=3,MONTH_MAX=36;
 let monthWin=null,monthFocus='',monthScrollPending=false,monthSyncTimer=0;
 function monthWindowDates(){const first=monthWin.start,last=new Date(first.getFullYear(),first.getMonth()+monthWin.months,0),dates=[];for(let d=addDays(first,-first.getDay()),end=dateKey(addDays(last,6-last.getDay()));dateKey(d)<=end;d=addDays(d,1))dates.push(d);return dates;}
 function monthWindowRange(){if(!monthWin)return null;const dates=monthWindowDates();return {from:dateKey(dates[0]),to:dateKey(dates[dates.length-1])};}
 // All-day and multi-day events first, then by start time.
 const dayOrder=(a,b)=>Number(!!b.allDay)-Number(!!a.allDay)||String(a.time||'').localeCompare(String(b.time||''));
 // A day with more than its cell holds shows what fits and "+N more", which opens that day.
 // Reads are batched before writes so a long month lays out once, then only full days are adjusted.
 function fitCells(grid){
  for(const more of grid.querySelectorAll('.more-events'))more.remove();
  for(const item of grid.querySelectorAll('.chip-overflow'))item.classList.remove('chip-overflow');
  const items=cell=>[...cell.querySelectorAll(':scope>.event-chip,:scope>.cal-task')];
  const full=[...grid.querySelectorAll('.day-cell')].filter(cell=>cell.childElementCount>2&&cell.scrollHeight>cell.clientHeight+1);
  for(const cell of full){
   const list=items(cell),more=document.createElement('button');
   more.type='button';more.className='more-events';more.dataset.dayView=cell.dataset.newDay;more.textContent='+1 more';cell.append(more);
   let hidden=0;
   for(let i=list.length-1;i>0&&cell.scrollHeight>cell.clientHeight+1;i--){list[i].classList.add('chip-overflow');hidden++;more.textContent='+'+hidden+' more';}
   if(!hidden){more.remove();continue;}
   more.setAttribute('aria-label',`Show all ${list.length} items on ${parseDay(cell.dataset.newDay).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}`);
  }
 }
 function renderMonth(){
  const focus=addMonths(state.date,0);
  if(!monthWin||monthKey(focus)!==monthFocus){monthWin={start:addMonths(focus,-MONTH_STEP),months:MONTH_STEP*2+1};monthFocus=monthKey(focus);monthScrollPending=true;}
  const dates=monthWindowDates(),today=dateKey(new Date()),byDay=eventsByDay(events(),dateKey(dates[0]),dateKey(dates.at(-1)));
  const due=new Map();for(const t of tasks())if(t.due)(due.get(t.due)||due.set(t.due,[]).get(t.due)).push(t);
  return `<div class="month month-infinite"><div class="weekdays">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(s=>`<span>${s}</span>`).join('')}</div><div class="month-grid" data-start="${dateKey(dates[0])}">${dates.map(d=>{const key=dateKey(d),month=key.slice(0,7),first=d.getDate()===1;return `<div class="day-cell ${key===today?'today':''} ${first?'month-start':''}" data-new-day="${key}" data-month="${month}"><button class="day-num ${month!==monthFocus?'dim':''}" data-new-day="${key}" aria-label="${esc(d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric'}))}, create event">${first?esc(d.toLocaleDateString(undefined,{month:'short'}))+' ':''}${d.getDate()}</button>${(byDay.get(key)||[]).slice().sort(dayOrder).map(e=>chip(e,key)).join('')}${due.has(key)?taskChips(key,due.get(key)):''}</div>`;}).join('')}</div></div>`;}
 // Sizes week rows so about five fit, then restores or sets the scroll position.
 function layoutMonth(anchor){
  const content=$('#calendarContent'),grid=content.querySelector('.month-grid');if(!grid||!content.clientHeight)return;
  const header=content.querySelector('.weekdays')?.offsetHeight||32,row=Math.max(96,Math.floor((content.clientHeight-header)/5));
  grid.style.gridAutoRows=row+'px';grid.dataset.row=row;
  fitCells(grid);
  const cellTop=key=>{const cell=grid.querySelector(`.day-cell[data-new-day="${key}"]`);return cell?cell.getBoundingClientRect().top-content.getBoundingClientRect().top:null;};
  if(anchor&&!monthScrollPending){const top=cellTop(anchor.key);if(top!==null)content.scrollTop+=top-anchor.top;}
  else if(monthScrollPending){
   const top=cellTop(monthFocus+'-01');if(top===null)return;
   const target=content.scrollTop+top-header;content.scrollTop=target;
   // While the page is still loading it may not scroll yet; the month stays pending until it is really in view.
   monthScrollPending=Math.abs(content.scrollTop-target)>row;
  }
 }
 // The week row a little below the header decides which month is in focus. Its Saturday names the month, so the week
 // holding the 1st, where a month opens, counts as that month even when it starts on a Friday or Saturday.
 function monthAnchor(){const content=$('#calendarContent'),grid=content.querySelector('.month-grid');if(!grid||monthScrollPending)return null;const header=content.querySelector('.weekdays')?.offsetHeight||32,row=+grid.dataset.row||100,index=Math.max(0,Math.floor((content.scrollTop+row*.5)/row)),key=dateKey(addDays(parseDay(grid.dataset.start),index*7));const cell=grid.querySelector(`.day-cell[data-new-day="${key}"]`);return cell?{key,top:cell.getBoundingClientRect().top-content.getBoundingClientRect().top,header,row,index}:null;}
 function onMonthScroll(){
  if(state.view!=='month'||state.app!=='calendar'||!monthWin)return;
  const content=$('#calendarContent'),grid=content.querySelector('.month-grid');if(!grid)return;
  if(monthScrollPending){layoutMonth();return;}
  const row=+grid.dataset.row||100;let grew=false;
  if(content.scrollTop<row*2){monthWin={start:addMonths(monthWin.start,-MONTH_STEP),months:Math.min(MONTH_MAX,monthWin.months+MONTH_STEP)};grew=true;}
  else if(content.scrollTop+content.clientHeight>content.scrollHeight-row*2){const months=monthWin.months+MONTH_STEP,drop=Math.max(0,months-MONTH_MAX);monthWin={start:addMonths(monthWin.start,drop),months:months-drop};grew=true;}
  const anchor=monthAnchor();if(!anchor)return;
  const last=addDays(parseDay(anchor.key),6),focus=monthKey(last);
  if(focus!==monthFocus){monthFocus=focus;if(monthKey(state.date)!==focus){const now=new Date();state.date=monthKey(now)===focus?new Date(now.getFullYear(),now.getMonth(),now.getDate()):addMonths(last,0);}state.mini=addMonths(last,0);$('#periodTitle').textContent=monthTitle(state.date);renderMini();for(const cell of grid.querySelectorAll('.day-cell'))cell.querySelector('.day-num')?.classList.toggle('dim',cell.dataset.month!==focus);}
  if(grew){updateCalendarRegion(content,renderMonth(),{fallback:$('#viewSelect')});layoutMonth(anchor);decorateTimedEvents();clearTimeout(monthSyncTimer);monthSyncTimer=setTimeout(sync,400);}
 }
 let monthScrollFrame=0;
 $('#calendarContent').addEventListener('scroll',()=>{if(!monthScrollFrame)monthScrollFrame=requestAnimationFrame(()=>{monthScrollFrame=0;onMonthScroll();});},{passive:true});
 // Lay out again when the calendar is shown or resized; the first render can happen while it is hidden.
 new ResizeObserver(()=>{if(state.view==='month'&&$('#calendarContent .month-grid'))layoutMonth(monthScrollPending?null:monthAnchor());}).observe($('#calendarContent'));

 return {
  render:renderMonth,layout:layoutMonth,anchor:monthAnchor,range:monthWindowRange,
  // Forget the scroll window so the next render centres on state.date again.
  reset(){monthWin=null;monthFocus='';},
  get pending(){return monthScrollPending;},
 };
}
