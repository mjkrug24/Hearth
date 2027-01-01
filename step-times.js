// The times a recipe step mentions, where they stand in its text, and how long to set a timer for. A range ("10–12 min")
// uses its shorter end, so the food is checked early.
const words={a:1,an:1,half:.5,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12,fifteen:15,twenty:20,'twenty-five':25,thirty:30,forty:40,'forty-five':45,fifty:50,sixty:60,ninety:90};
const fractions={'¼':.25,'⅓':1/3,'½':.5,'⅔':2/3,'¾':.75};
const digits='\\d+\\s+\\d\\/\\d|\\d\\/\\d|\\d+\\s*[¼⅓½⅔¾]|[¼⅓½⅔¾]|\\d+(?:\\.\\d+)?',spelled=Object.keys(words).filter(word=>!['a','an','half'].includes(word)).sort((a,b)=>b.length-a.length).join('|');
const number=`(?:${digits}|half\\s+an?|(?:${spelled}|an?)(?=[\\s-]))`,hours='hours?|hrs?|h',minutes='minutes?|mins?',seconds='seconds?|secs?';
const pattern=new RegExp(`(?<![\\w./])(?<first>${number})(?:\\s*(?:-|–|—|to|or)\\s*${number})?(?<half>\\s+and\\s+a\\s+half)?[\\s-]*(?<unit>${hours}|${minutes}|${seconds})\\b(?:(?<halfAfter>\\s+and\\s+a\\s+half)\\b|\\s*(?:,\\s*|and\\s+)?(?<more>\\d+)[\\s-]*(?<moreUnit>${minutes}|${seconds})\\b)?`,'giu');
const longest=24*3600;

function amount(text){
 const value=text.trim().toLowerCase();
 if(/^half\s/.test(value))return .5;
 if(value in words)return words[value];
 return value.replace(/([¼⅓½⅔¾])/g,' $1').trim().split(/\s+/).reduce((sum,part)=>{
  const [top,bottom]=part.split('/');return sum+(fractions[part]??(bottom?Number(top)/Number(bottom):Number(part)));
 },0);
}
const size=unit=>/^h/i.test(unit)?3600:/^m/i.test(unit)?60:1;

export function stepTimes(text){
 const step=String(text||''),found=[];
 for(const match of step.matchAll(pattern)){
  const {first,half,unit,halfAfter,more,moreUnit}=match.groups;
  // "A second layer" and "one second" are words, not timers.
  if(size(unit)===1&&!/^\d/.test(first))continue;
  const length=Math.round((amount(first)+(half||halfAfter?.5:0))*size(unit)+(more&&size(moreUnit)<size(unit)?Number(more)*size(moreUnit):0));
  if(length>=5&&length<=longest)found.push({start:match.index,end:match.index+match[0].length,text:match[0],seconds:length});
 }
 return found;
}
export function durationText(total){
 const parts=[[Math.floor(total/3600),'hr'],[Math.floor(total/60)%60,'min'],[total%60,'sec']];
 return parts.filter(([value])=>value).map(([value,unit])=>value+' '+unit).join(' ');
}
// 30:00, or 1:15:00 from an hour up.
export function clockText(total){
 const two=value=>String(value).padStart(2,'0'),h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;
 return (h?h+':':'')+two(m)+':'+two(s);
}
