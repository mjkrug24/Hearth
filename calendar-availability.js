import {clock,dateKey,isDateKey,occursOn,parseDay,segment} from './calendar-model.js';

const dinner={start:17*60,end:20*60};
const training={start:6*60,end:21*60};

function openWindows(events,date,hours,now){
 const currentMinute=now.getHours()*60+now.getMinutes()+Math.ceil((now.getSeconds()+now.getMilliseconds()/1000)/60);
 const start=date===dateKey(now)?Math.max(hours.start,currentMinute):hours.start;
 const end=hours.end;
 if(start>=end)return [];
 const busy=[];
 for(const event of events){
  if(event.transparency==='transparent'||['workingLocation','birthday'].includes(event.eventType))continue;
  if(event.allDay){if(occursOn(event,date))return [];continue;}
  const part=segment(event,date);
  if(!part||part.end<=start||part.start>=end)continue;
  busy.push({start:Math.max(start,part.start),end:Math.min(end,part.end)});
 }
 busy.sort((a,b)=>a.start-b.start);
 let cursor=start;
 const free=[];
 for(const event of busy){
  if(event.start>cursor)free.push({start:cursor,end:event.start});
  cursor=Math.max(cursor,event.end);
 }
 if(cursor<end)free.push({start:cursor,end});
 return free;
}

export function dinnerAvailability(events,dates,now=new Date()){
 return new Map(dates.map(date=>[date,Math.max(0,...openWindows(events,date,dinner,now).map(slot=>slot.end-slot.start))]));
}

export function nextWorkoutTime(events,date,duration,now=new Date()){
 if(!isDateKey(date)||date<dateKey(now)||!Number.isFinite(duration)||duration<=0)return null;
 for(const window of openWindows(events,date,training,now)){
  const start=Math.ceil(window.start/5)*5;
  if(start+duration>window.end)continue;
  const startTime=parseDay(date),endTime=parseDay(date);
  startTime.setMinutes(start);endTime.setMinutes(start+duration);
  return {time:clock(startTime),end:clock(endTime)};
 }
 return null;
}
