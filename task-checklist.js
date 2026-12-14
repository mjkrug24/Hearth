const maxSteps=16,maxLabel=120;

export function normalizeTaskChecklist(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>maxSteps)throw Error('Use up to '+maxSteps+' checklist steps.');
 const seen=new Set();
 return value.map(step=>{
  const id=step?.id,label=typeof step?.label==='string'?step.label.trim():'';
  if(typeof id!=='string'||!id||id.length>64||seen.has(id)||!label||label.length>maxLabel||typeof step.done!=='boolean'){
   throw Error('Give each step a label of 1 to '+maxLabel+' characters.');
  }
  seen.add(id);
  return {id,label,done:step.done};
 });
}

export function taskChecklist(item){
 try{return normalizeTaskChecklist(item?.checklist);}catch{return [];}
}

export function makeTaskChecklist(text,previous=[]){
 const labels=text.split(/\r?\n/).map(label=>label.trim()).filter(Boolean);
 if(labels.length>maxSteps)throw Error('Use up to '+maxSteps+' checklist steps.');
 const sameLabels=new Map();
 for(const step of previous){
  const key=step.label.toLowerCase();
  if(!sameLabels.has(key))sameLabels.set(key,[]);
  sameLabels.get(key).push(step);
 }
 return normalizeTaskChecklist(labels.map(label=>{
  const saved=sameLabels.get(label.toLowerCase())?.shift();
  return {id:saved?.id||crypto.randomUUID(),label,done:saved?.done||false};
 }));
}
