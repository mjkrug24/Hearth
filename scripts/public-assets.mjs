// Shared by the local server and the deployment build.
export const publicFiles=[
 'index.html','styles.css','warm.css','workouts.css','calm.css','wide.css','app.js','pocketbase.js','account-backend.js','supabase-client.js',
 'household-store.js','settings-merge.js','quick-add.js','cooking-mode.js','calendar-model.js','calendar-month.js','media-ui.js',
 'recipes.js','recipe-editor.js','recipe-images.js','nutrition.js','workout-model.js','workout-ui.js','exercise-help.js','rest-timer.js','workout-board.js','workout-progress.js','exercise-drawings.js','workout-templates.js','workout-templates-model.js','planning.js','offline.js','sw.js','household-ui.js','today-board.js',
 'household-model.js','shopping-ui.js','walmart-order.js','pantry-model.js','pantry-nutrition-ui.js','nutrition-capture.js','nutrition-label.js','barcode-scanner.js','meal-draft.js','leftovers.js','meal-week.js','backup.js','macro-history.js','column-chart.js','shortcuts.js','timer-alert.js','screen-wake.js','body-weight.js','meal-tools-ui.js',
 'remembered-products.js','pantry-log-ui.js','staple-model.js','staple-ui.js','calendar-availability.js','task-checklist.js','task-checklist-ui.js','sync-details.js','figtree.woff2','young-serif.woff2','font-licenses.txt','manifest.json','icon.svg','favicon.ico',
 'icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png'
];
export const isPublicImage=file=>/^images\/[\w\-\/]+\.(jpg|jpeg|png|webp|svg)$/i.test(file);
