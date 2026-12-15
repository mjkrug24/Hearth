// Setup steps, technique and demo links shown under each exercise.
import {escapeHTML as esc} from './calendar-model.js';
import {EQUIPMENT} from './workout-model.js';
import {exerciseDrawing} from './exercise-drawings.js';

export function exerciseHelp(exercise,planKey=''){
 const setups={
'chair-squat':'Place a sturdy chair behind you. Lower onto it with your feet planted, then stand up.',
'band-squat':'Stand on the middle of a suitable long band and hold its ends at your shoulders. Squat down and stand back up.',
'goblet-squat':'Hold a dumbbell upright at your chest. Sit down between your hips, then press through your feet to stand.',
'kettlebell-squat':'Hold the kettlebell at your chest with both hands. Lower into a squat, then stand.',
'barbell-squat':'Set up inside a rack with safety bars. Support the bar across your upper back, squat, and stand.',
'leg-press':'Adjust the machine so your back stays supported. Place your feet on the platform, press away, and return slowly.',
'glute-bridge':'Lie on your back with knees bent and feet on the floor. Raise your hips, pause, and lower.',
'band-hip-hinge':'Stand on a long band and hold the ends. With soft knees, send your hips back, then stand tall.',
'dumbbell-hip-hinge':'Hold dumbbells in front of your thighs. Send your hips backward as the weights lower close to your legs, then stand.',
'kettlebell-deadlift':'Place a kettlebell between your feet. Bend at your hips and knees to grip it, stand up, then lower it with control.',
'barbell-deadlift':'Set the bar over midfoot. Brace your trunk, grip the bar, push through your feet to stand, then lower close to your legs.',
'hamstring-curl':'Adjust the seat and pads to fit your legs. Bend your knees against the pad, then straighten them slowly.',
'wall-pushup':'Place your palms on a wall at chest height. Step back, bend your elbows toward the wall, then push away.',
'bench-pushup':'Place your palms on a stable bench. Keep your body in one line, lower your chest, then push up.',
'band-chest-press':'Secure a band behind you at chest height. With a staggered stance, press the handles forward and return slowly.',
'dumbbell-floor-press':'Lie on the floor with knees bent, holding dumbbells above your chest. Lower until your upper arms gently touch the floor, then press up.',
'dumbbell-shoulder-press':'Hold dumbbells near shoulder height. Press overhead without leaning back, then lower slowly.',
'barbell-bench-press':'Lie on a bench inside a rack with safeties or a spotter. Lower the bar toward your chest, then press upward.',
'chest-press-machine':'Adjust the seat so handles are near chest height. Keep your back supported, press forward, and return slowly.',
'cable-chest-press':'Set cable handles around chest height. Face away with a staggered stance, press forward, and return slowly.',
'prone-w-raise':'Lie face down with elbows bent into a W. Gently lift your arms a small distance, pause, and lower.',
'band-row':'Sit tall with legs forward and a band secured around your feet. Pull the ends toward your ribs, then reach forward slowly.',
'dumbbell-row':'Support one hand and knee on a stable bench. Pull the dumbbell toward your hip, lower it, then change sides.',
'kettlebell-row':'Support one hand on a stable bench. Pull the kettlebell toward your hip, lower it, then change sides.',
'barbell-row':'Hold the bar and hinge forward with soft knees. Pull toward your lower ribs, then lower without swinging your torso.',
'seated-row-machine':'Adjust the machine and sit with your chest supported if a pad is provided. Pull handles toward your ribs and return.',
'cable-row':'Sit with feet braced and grasp the handle. Pull toward your waist without rocking, then extend your arms slowly.',
'dead-bug':'Lie on your back with arms upward and hips and knees bent. Slowly extend one arm and the opposite leg, return, then alternate.',
'side-plank':'Lie on your side with your elbow below your shoulder. Raise your hips and hold, using bent knees for a shorter lever if needed. Repeat on the other side.',
'bird-dog':'Start on hands and knees. Reach one arm forward and the opposite leg back without rotating, return, then alternate.',
'pallof-press-band':'Secure a band at chest height and stand sideways to it. Hold at your chest, press straight forward without rotating, return, then switch sides.',
'pallof-press-cable':'Set a cable at chest height and stand sideways. Hold the handle at your chest, press straight forward, return, then switch sides.'};
const descriptions={squat:'Bend and straighten your knees and hips to train your legs. Keep your feet supported and move without bouncing.',hinge:'Train the back of your legs and hips. Keep the movement controlled and avoid forcing your lower back.',push:'Push resistance away from your body to train your chest, shoulders, or arms. Keep your wrists comfortable and return slowly.',pull:'Draw the resistance toward you to train your back and arms. Avoid shrugging or jerking the weight.',core:'Keep your trunk steady while you hold a position or move your limbs. Breathe throughout the movement.'};
 const video='https://www.youtube.com/results?search_query='+encodeURIComponent(exercise.name+' exercise proper form tutorial');
 const helpKey=planKey?` data-workout-help="${esc(planKey)}"`:'',videoKey=planKey?` data-workout-video="${esc(planKey)}"`:'',libraryKey=planKey?` data-workout-reference="${esc(planKey)}"`:'';
 return `<details class="exercise-help"><summary${helpKey}>How to do it / videos</summary>`+exerciseDrawing(exercise)+'<p>'+esc(setups[exercise.id]||descriptions[exercise.pattern])+'</p><p><strong>Technique:</strong> '+esc(exercise.cue)+'</p><p><strong>Equipment:</strong> '+esc(exercise.requires.map(id=>EQUIPMENT.find(item=>item.id===id)?.label).join(', '))+'</p><a href="'+esc(video)+'" target="_blank" rel="noopener noreferrer"'+videoKey+'>Find '+esc(exercise.name)+' demo videos</a><br><a href="https://www.acefitness.org/resources/everyone/exercise-library/" target="_blank" rel="noopener noreferrer"'+libraryKey+'>ACE exercise technique library</a></details>';
}
