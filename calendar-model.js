export const pad = n => String(n).padStart(2, '0');
export const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const isDateKey = value => {if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;};
export const parseDay = s => new Date(s + 'T00:00:00');
export const addDays = (d,n) => { const copy=new Date(d); copy.setDate(copy.getDate()+n); return copy; };
export const clock = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// Short day names for lists: Today, Tomorrow, Yesterday, then "Fri, Sep 18" (with the year when it differs).
export function friendlyDay(key,todayKey=dateKey(new Date())){
 if(!isDateKey(key))return '';
 const offset=Math.round((parseDay(key)-parseDay(todayKey))/86400000);
 if(offset===0)return 'Today';if(offset===1)return 'Tomorrow';if(offset===-1)return 'Yesterday';
 return parseDay(key).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',...(key.slice(0,4)!==todayKey.slice(0,4)?{year:'numeric'}:{})});
}
// "Sep 14 – 20", "Sep 28 – Oct 4"; the year appears only when the range crosses into a new one.
export function dateRange(start,end,locale){const format=new Intl.DateTimeFormat(locale,{month:'short',day:'numeric'});return format.formatRange?format.formatRange(start,end):format.format(start)+' – '+format.format(end);}
export const minute = s => Number(s.slice(0,2))*60+Number(s.slice(3,5));
// When an event's start moves, its end moves by the same amount so the event keeps its length.
// Works in calendar days and clock minutes, so daylight-saving changes don't shift the end by an hour.
// Returns null when either start is incomplete, leaving the end alone.
export function shiftEnd(from,to,end){
 const valid=s=>s&&isDateKey(s.date)&&/^\d{2}:\d{2}$/.test(s.time||'');
 if(!valid(from)||!valid(to)||!isDateKey(end?.endDate))return null;
 const days=Math.round((parseDay(to.date)-parseDay(from.date))/864e5),moved=minute(to.time)-minute(from.time);
 if(!/^\d{2}:\d{2}$/.test(end.end||''))return {endDate:dateKey(addDays(parseDay(end.endDate),days)),end:end.end||''};
 const total=minute(end.end)+moved,carry=Math.floor(total/1440),clockMinutes=total-carry*1440;
 return {endDate:dateKey(addDays(parseDay(end.endDate),days+carry)),end:pad(Math.floor(clockMinutes/60))+':'+pad(clockMinutes%60)};
}
export const escapeHTML = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeColor = c => /^#[0-9a-f]{6}$/i.test(c||'') ? c : '#1967d2';
export function normalizeEvent(e) {
  if(e.allDay) return {...e,endDate:e.endDate||dateKey(addDays(parseDay(e.date),1))};
  if(e.startDateTime && e.endDateTime) {
    const a=new Date(e.startDateTime),b=new Date(e.endDateTime);
    return {...e,date:dateKey(a),time:clock(a),endDate:dateKey(b),end:clock(b)};
  }
  return {...e,endDate:e.endDate||e.date};
}
export function occursOn(e,day) {
  if(e.allDay) return e.date<=day && e.endDate>day;
  const start=new Date(e.date+'T'+e.time), end=new Date((e.endDate||e.date)+'T'+e.end);
  return start<addDays(parseDay(day),1)&&end>parseDay(day);
}
// Events grouped by the days they fall on between first and last (date keys), in their
// original order. Checking each event once keeps long month windows fast.
export function eventsByDay(events,first,last) {
  const days=new Map();
  for(const e of events){
    const end=e.endDate||e.date;if(!isDateKey(e.date)||end<first||e.date>last)continue;
    for(let d=parseDay(e.date<first?first:e.date);;d=addDays(d,1)){
      const key=dateKey(d);if(key>last||key>end)break;
      if(occursOn(e,key))(days.get(key)||days.set(key,[]).get(key)).push(e);
    }
  }
  return days;
}
export function segment(e,day) {
  if(!occursOn(e,day)||e.allDay)return null;
  const start=e.date<day?0:minute(e.time),end=e.endDate>day?1440:minute(e.end);
  return {event:e,start,end};
}
// Connected groups of overlapping events share equal-width lanes.
export function layoutEvents(events,day) {
  const parts=events.map(e=>segment(e,day)).filter(Boolean).sort((a,b)=>a.start-b.start||b.end-a.end);
  let group=[],until=-1; const result=[];
  const flush=()=>{const lanes=[];for(const part of group){let lane=lanes.findIndex(end=>end<=part.start);if(lane<0)lane=lanes.length;lanes[lane]=part.end;part.lane=lane;}for(const part of group)result.push({...part,lanes:lanes.length});group=[];};
  for(const part of parts){if(part.start>=until){flush();until=-1;}group.push(part);until=Math.max(until,part.end);}flush();return result;
}
export function monthDates(date) {
  const first=new Date(date.getFullYear(),date.getMonth(),1),start=addDays(first,-first.getDay());
  const rows=Math.ceil((first.getDay()+new Date(date.getFullYear(),date.getMonth()+1,0).getDate())/7);
  return Array.from({length:rows*7},(_,i)=>addDays(start,i));
}
