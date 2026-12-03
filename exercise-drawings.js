// Original schematic illustrations. The exercise cues and linked demonstrations
// provide the details that a small two-dimensional drawing cannot show.
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const path = (points, extra='') => `<polyline points="${points.map(point=>point.join(',')).join(' ')}" ${extra}/>`;
const line = (x1,y1,x2,y2,extra='') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
const circle = (x,y,r,extra='') => `<circle cx="${x}" cy="${y}" r="${r}" ${extra}/>`;
const gear = content => `<g stroke="var(--green, #46715b)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round">${content}</g>`;
const band = points => gear(path(points,'stroke-dasharray="3 3" stroke-width="2"'));
const dumbbell = (x,y) => gear(line(x-8,y,x+8,y)+line(x-8,y-5,x-8,y+5)+line(x+8,y-5,x+8,y+5));
const kettlebell = (x,y) => gear(circle(x,y-6,4)+`<path d="M${x-6} ${y-1} Q${x-12} ${y+13} ${x} ${y+13} Q${x+12} ${y+13} ${x+6} ${y-1} Z"/>`);
const barbell = (x,y,width=52) => gear(line(x-width/2,y,x+width/2,y)+line(x-width/2+4,y-8,x-width/2+4,y+8)+line(x+width/2-4,y-8,x+width/2-4,y+8));
const bench = (x=23,y=113,width=96) => gear(line(x,y,x+width,y)+line(x+8,y,x+8,142)+line(x+width-8,y,x+width-8,142));
const floor = () => line(12,144,148,144,'stroke="currentColor" stroke-width="1" opacity=".22"');
const person = ({head,body,arms=[],legs=[]}) => {
 const dx=body[0][0]-head[0],dy=body[0][1]-head[1],distance=Math.hypot(dx,dy)||1;
 return `<g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${legs.map((points,index)=>path(points,index?'opacity=".55"':'')).join('')}${path(body)}${line(head[0]+dx/distance*8,head[1]+dy/distance*8,...body[0])}${arms.map((points,index)=>path(points,index?'opacity=".55"':'')).join('')}${circle(head[0],head[1],8,'fill="var(--card, transparent)"')}</g>`;
};
const arrow = (x1,y1,x2,y2) => {
 const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy)||1,ux=dx/length,uy=dy/length;
 return gear(line(x1,y1,x2,y2,'stroke-width="2"')+path([[x2-ux*6+uy*3,y2-uy*6-ux*3],[x2,y2],[x2-ux*6-uy*3,y2-uy*6+ux*3]],'stroke-width="2"'));
};

function squat(equipment,lowered){
 const shoulder=lowered?[67,67]:[76,57],hip=lowered?[56,101]:[76,98],hand=equipment==='barbell'?[79,65]:equipment==='none'?[109,75]:[85,76];
 const body=person({head:lowered?[70,49]:[76,39],body:[shoulder,hip],arms:[[shoulder,[88,85],hand]],legs:lowered?[[hip,[103,102],[93,137],[107,139]]]:[[hip,[78,119],[78,138],[93,139]]]});
 let equipmentDrawing=equipment==='chair'?gear(path([[30,84],[30,109],[63,109]])+line(34,109,34,142)+line(59,109,59,142)):'';
 if(equipment==='band')equipmentDrawing+=band([[93,139],[85,76],[65,73],[79,139]]);
 if(equipment==='dumbbell')equipmentDrawing+=dumbbell(85,76);
 if(equipment==='kettlebell')equipmentDrawing+=kettlebell(85,68);
 if(equipment==='barbell')equipmentDrawing+=barbell(69,66);
 return equipmentDrawing+body+(lowered?arrow(126,102,126,67):'');
}

function hinge(equipment,lowered){
 const shoulder=lowered?[103,77]:[77,56],hip=lowered?[58,96]:[77,98],hand=lowered?[100,119]:[78,103];
 let equipmentDrawing='';
 if(equipment==='band')equipmentDrawing=band([[79,139],hand,[95,139]]);
 if(equipment==='dumbbells')equipmentDrawing=dumbbell(hand[0],hand[1]);
 if(equipment==='kettlebell')equipmentDrawing=kettlebell(hand[0],hand[1]);
 if(equipment==='barbell')equipmentDrawing=barbell(hand[0],hand[1],62);
 return equipmentDrawing+person({head:lowered?[116,65]:[77,38],body:[shoulder,hip],arms:[[shoulder,lowered?[102,98]:[78,80],hand]],legs:[[hip,lowered?[80,116]:[79,118],[78,138],[94,139]]]})+(lowered?arrow(47,81,32,81):'');
}

function bridge(raised){
 const hip=raised?[81,109]:[78,137];
 return person({head:[25,133],body:[[39,137],hip],arms:[[[40,137],[58,139],[74,139]]],legs:[[hip,[109,101],[126,139],[139,139]]]})+(raised?arrow(77,133,77,116):'');
}

function legPress(extended){
 const knee=extended?[103,86]:[96,105],foot=extended?[125,60]:[112,81];
 return gear(path([[28,75],[43,121],[70,121],[81,142]])+line(36,142,142,142)+line(104,78,133,49)+line(111,87,140,58)+line(124,69,148,102))+
 person({head:[31,61],body:[[38,78],[55,116]],arms:[[[38,80],[48,103],[66,116]]],legs:[[[55,116],knee,foot,[foot[0]+7,foot[1]-5]]]})+(extended?arrow(82,76,103,53):'');
}

function hamstringCurl(curled){
 const ankle=curled?[77,136]:[129,105];
 return bench(33,108,66)+gear(line(96,109,ankle[0],ankle[1])+circle(ankle[0],ankle[1],7))+
 person({head:[51,36],body:[[53,54],[57,101]],arms:[[[54,58],[39,84],[44,106]]],legs:[[[57,101],[92,104],ankle,[ankle[0]+12,ankle[1]+2]]]})+(curled?arrow(128,119,112,136):'');
}

function pushup(incline,bent){
 const shoulder=incline?(bent?[96,81]:[84,66]):(bent?[109,63]:[96,52]);
 const foot=[23,140],hip=[shoulder[0]+(foot[0]-shoulder[0])*.44,shoulder[1]+(foot[1]-shoulder[1])*.44];
 const hand=incline?[118,106]:[131,70];
 const elbow=bent?(incline?[96,104]:[111,83]):[(shoulder[0]+hand[0])/2,(shoulder[1]+hand[1])/2];
 return (incline?bench(104,108,38):gear(line(134,23,134,144)))+
 person({head:[shoulder[0]+10,shoulder[1]-15],body:[shoulder,hip],arms:[[shoulder,elbow,hand]],legs:[[hip,foot,[37,140]]]})+(bent?arrow(71,61,88,71):'');
}

function standingPress(equipment,extended){
 const hand=extended?[128,68]:[86,75],elbow=extended?[103,66]:[59,79];
 let equipmentDrawing=equipment==='cable'?gear(line(22,26,22,140)+circle(22,68,5))+gear(line(22,68,...hand)):band([[22,52],[22,68],hand]);
 return equipmentDrawing+person({head:[71,35],body:[[70,53],[70,99]],arms:[[[70,57],elbow,hand]],legs:[[[70,99],[84,120],[94,139],[107,139]],[[70,99],[52,119],[41,139],[54,139]]]})+(extended?arrow(103,49,130,49):'');
}

function floorPress(benchPress,extended){
 const shoulder=benchPress?[49,103]:[49,137],hip=benchPress?[94,103]:[93,137],elbow=extended?[50,74]:[76,shoulder[1]],hand=extended?[50,46]:[76,shoulder[1]-34];
 return (benchPress?bench(19,113,99):'')+
 person({head:[29,shoulder[1]-5],body:[shoulder,hip],arms:[[shoulder,elbow,hand]],legs:benchPress?[[hip,[125,105],[124,138],[137,139]]]:[[hip,[114,110],[137,139],[145,139]]]})+
 (benchPress?barbell(hand[0],hand[1]):dumbbell(hand[0],hand[1]))+(extended?arrow(88,80,88,49):'');
}

function shoulderPress(extended){
 const hands=extended?[[45,25],[109,25]]:[[43,49],[111,49]];
 return person({head:[77,48],body:[[77,65],[77,106]],arms:[[[77,66],extended?[48,54]:[43,79],hands[0]],[[77,66],extended?[106,54]:[111,79],hands[1]]],legs:[[[77,106],[60,121],[56,140],[46,140]],[[77,106],[94,121],[98,140],[108,140]]]})+hands.map(hand=>dumbbell(...hand)).join('')+(extended?arrow(135,61,135,27):'');
}

function machinePress(extended){
 const hand=extended?[125,70]:[87,76];
 return bench(40,108,58)+gear(line(38,47,38,108)+line(140,30,140,141)+path([[140,42],[130,45],hand]))+
 person({head:[59,35],body:[[59,53],[62,101]],arms:[[[59,60],extended?[93,65]:[61,81],hand]],legs:[[[62,101],[105,106],[106,138],[121,139]]]})+(extended?arrow(95,49,123,49):'');
}

function proneW(lifted){
 const hands=lifted?[[35,41],[119,41]]:[[27,74],[127,74]];
 // Overhead view: bent elbows create the W while the torso stays on the floor.
 return `<text x="77" y="17" text-anchor="middle" fill="currentColor" stroke="none" font-size="10" opacity=".65">Top view</text>`+
 person({head:[77,37],body:[[77,54],[77,101]],arms:[[[77,57],[49,82],hands[0]],[[77,57],[105,82],hands[1]]],legs:[[[77,101],[61,119],[57,140]],[[77,101],[93,119],[97,140]]]})+(lifted?circle(35,41,12,'fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2 3"')+circle(119,41,12,'fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2 3"'):'');
}

function seatedRow(equipment,pulled){
 const hand=pulled?[72,90]:[113,79];
 let equipmentDrawing=equipment==='band'?band([[132,137],hand]):gear(line(149,33,149,141)+circle(149,82,5)+line(149,82,...hand));
 if(equipment==='machine')equipmentDrawing+=bench(25,109,53)+gear(path([[106,126],[119,115],[129,129]]));
 const hip=equipment==='machine'?[56,102]:[48,136];
 return equipmentDrawing+person({head:equipment==='machine'?[54,36]:[48,60],body:[equipment==='machine'?[54,54]:[48,78],hip],arms:[[equipment==='machine'?[54,60]:[48,83],pulled?[51,99]:[85,81],hand]],legs:equipment==='machine'?[[hip,[94,105],[119,123],[128,123]]]:[[hip,[94,136],[132,137],[136,126]]]})+(pulled?arrow(113,61,84,61):'');
}

function supportedRow(equipment,pulled){
 const hand=pulled?[79,96]:[73,130];
 return bench(45,111,93)+person({head:[121,61],body:[[105,74],[49,81]],arms:[[[105,75],[113,96],[126,109]],[[100,78],pulled?[73,71]:[84,107],hand]],legs:[[[49,81],[39,112],[25,140],[38,140]],[[49,81],[76,109],[106,109]]]})+(equipment==='kettlebell'?kettlebell(...hand):dumbbell(...hand))+(pulled?arrow(59,124,59,98):'');
}

function barbellRow(pulled){
 const hand=pulled?[83,96]:[106,123];
 return person({head:[119,57],body:[[104,71],[61,96]],arms:[[[104,74],pulled?[76,74]:[105,99],hand]],legs:[[[61,96],[84,115],[77,139],[92,139]]]})+barbell(...hand,62)+(pulled?arrow(130,120,130,92):'');
}

function deadBug(extended){
 return person({head:[25,135],body:[[39,137],[91,137]],arms:[[[43,134],extended?[27,113]:[42,106],extended?[14,95]:[42,77]],[[45,137],[62,105],[63,77]]],legs:[[[91,137],[106,103],[136,104],[142,110]],[[91,137],extended?[120,129]:[103,104],extended?[145,133]:[133,104]]]})+(extended?arrow(121,119,144,125):'');
}

function sidePlank(raised){
 const shoulder=raised?[47,100]:[47,115],hip=raised?[90,120]:[87,140];
 return person({head:[40,82+(raised?0:15)],body:[shoulder,hip],arms:[[shoulder,[43,140],[70,140]],[shoulder,[69,105+(raised?0:15)],hip]],legs:[[hip,[115,raised?132:140],[140,140],[148,139]]]})+(raised?arrow(91,140,91,123):'');
}

function birdDog(extended){
 return person({head:[123,78],body:[[104,91],[59,91]],arms:[[[104,91],[105,115],[105,139],[117,139]],[[103,91],extended?[125,89]:[115,116],extended?[148,89]:[116,138]]],legs:[[[59,91],[57,139],[29,139]],[[59,91],extended?[35,90]:[69,136],extended?[12,89]:[42,138]]]})+(extended?arrow(14,73,41,73)+arrow(124,73,148,73):'');
}

function pallof(equipment,extended){
 // Three-quarter view makes the sideways anchor distinct from the forward press.
 const hand=extended?[122,79]:[93,68];
 return (equipment==='cable'?gear(line(18,34,18,140)+circle(18,68,5)+line(18,68,...hand)):band([[18,44],[18,68],hand]))+
 person({head:[79,34],body:[[79,52],[79,101]],arms:[[[69,57],extended?[96,75]:[73,78],hand],[[89,57],extended?[112,61]:[104,57],hand]],legs:[[[79,101],[59,119],[52,139],[39,139]],[[79,101],[99,120],[106,139],[120,139]]]})+(extended?arrow(111,99,133,100):'');
}

const drawings = {
 'chair-squat':{draw:finish=>squat('chair',!finish),labels:['Touch the chair','Stand tall']},
 'band-squat':{draw:finish=>squat('band',!finish),labels:['Sit back','Stand tall']},
 'goblet-squat':{draw:finish=>squat('dumbbell',!finish),labels:['Lower with control','Stand tall']},
 'kettlebell-squat':{draw:finish=>squat('kettlebell',!finish),labels:['Lower with control','Stand tall']},
 'barbell-squat':{draw:finish=>squat('barbell',!finish),labels:['Lower with control','Stand tall']},
 'leg-press':{draw:legPress,labels:['Knees bent','Press the platform']},
 'glute-bridge':{draw:bridge,labels:['Hips down','Lift the hips']},
 'band-hip-hinge':{draw:finish=>hinge('band',!finish),labels:['Hips back','Stand tall']},
 'dumbbell-hip-hinge':{draw:finish=>hinge('dumbbells',!finish),labels:['Hips back','Stand tall']},
 'kettlebell-deadlift':{draw:finish=>hinge('kettlebell',!finish),labels:['Lower with control','Stand tall']},
 'barbell-deadlift':{draw:finish=>hinge('barbell',!finish),labels:['Lower with control','Stand tall']},
 'hamstring-curl':{draw:hamstringCurl,labels:['Legs extended','Curl the legs']},
 'wall-pushup':{draw:finish=>pushup(false,!finish),labels:['Lean toward wall','Press away']},
 'bench-pushup':{draw:finish=>pushup(true,!finish),labels:['Lower toward bench','Press away']},
 'band-chest-press':{draw:finish=>standingPress('band',finish),labels:['Hands near chest','Press forward']},
 'dumbbell-floor-press':{draw:finish=>floorPress(false,finish),labels:['Elbows near floor','Press upward']},
 'dumbbell-shoulder-press':{draw:shoulderPress,labels:['Weights by shoulders','Press upward']},
 'barbell-bench-press':{draw:finish=>floorPress(true,finish),labels:['Lower toward chest','Press upward']},
 'chest-press-machine':{draw:machinePress,labels:['Handles near chest','Press forward']},
 'cable-chest-press':{draw:finish=>standingPress('cable',finish),labels:['Hands near chest','Press forward']},
 'prone-w-raise':{draw:proneW,labels:['Lie face down','Gently lift the W']},
 'band-row':{draw:finish=>seatedRow('band',finish),labels:['Arms extended','Pull toward ribs']},
 'dumbbell-row':{draw:finish=>supportedRow('dumbbell',finish),labels:['Lower the weight','Pull toward ribs']},
 'kettlebell-row':{draw:finish=>supportedRow('kettlebell',finish),labels:['Lower the weight','Pull toward ribs']},
 'barbell-row':{draw:barbellRow,labels:['Arms extended','Pull toward ribs']},
 'seated-row-machine':{draw:finish=>seatedRow('machine',finish),labels:['Arms extended','Pull toward ribs']},
 'cable-row':{draw:finish=>seatedRow('cable',finish),labels:['Arms extended','Pull toward ribs']},
 'dead-bug':{draw:deadBug,labels:['Arms and knees up','Extend opposite limbs']},
 'side-plank':{draw:sidePlank,labels:['Forearm on floor','Lift and hold']},
 'bird-dog':{draw:birdDog,labels:['Hands and knees','Reach opposite limbs']},
 'pallof-press-band':{draw:finish=>pallof('band',finish),labels:['Anchor to your side','Press and resist turning']},
 'pallof-press-cable':{draw:finish=>pallof('cable',finish),labels:['Anchor to your side','Press and resist turning']},
};

/** Return an accessible, theme-aware SVG, or no diagram for an unknown exercise. */
export function exerciseDrawing(exercise){
 const drawing=drawings[exercise?.id||exercise?.exerciseId];
 if(!drawing)return '';
 const name=escape(exercise.name||'Exercise');
 return `<svg class="exercise-drawing" viewBox="0 0 340 181" width="340" height="181" role="img" aria-label="${name}: ${escape(drawing.labels.join(', then '))}. Simplified movement drawing." focusable="false" xmlns="http://www.w3.org/2000/svg" style="display:block;width:100%;max-width:420px;height:auto;margin:8px auto;color:inherit"><title>${name} movement drawing</title>${[false,true].map((finish,index)=>`<g transform="translate(${index*180} 0)">${floor()}${drawing.draw(finish)}<text x="80" y="168" fill="currentColor" font-family="inherit" font-size="10.5" text-anchor="middle">${escape(drawing.labels[index])}</text></g>`).join('')}<path d="M165 79h10m-4-4 4 4-4 4" stroke="currentColor" stroke-width="1.5" fill="none" opacity=".4"/></svg>`;
}
