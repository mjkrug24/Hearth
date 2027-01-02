# Hearth

Vanilla JavaScript PWA. `index.html` owns the shell and static dialogs. `app.js` wires up accounts, Calendar, and workspaces. `household-ui.js` coordinates the household tabs. Start with the relevant files below and follow imports as needed.

| Change | Start here | Browser checks in `tests/` |
| --- | --- | --- |
| Recipe editing, nutrition, photos | `recipe-editor.js`, `nutrition.js`, `recipes.js`, `recipe-images.js` | `recipe-nutrition.spec.js`, `meal-options.spec.js` |
| Recipe link import | `recipe-editor.js`, `api/recipe-import.js`, `api/_lib/recipe-import.js` | `recipe-import.spec.js` |
| Meal plans, cooking, leftovers | `household-ui.js`, `meal-tools-ui.js`, `meal-draft.js`, `leftovers.js`, `meal-week.js`, `cooking-mode.js` | `meal-tools.spec.js`, `household-ui.spec.js` |
| Pantry, groceries, ingredient quantities, Walmart order import | `shopping-ui.js`, `purchase-sizes.js` (store sizes, put-away and pantry amounts), `food-aisles.js` (categories), `walmart-cart.js`, `food-pictures.js`, `food-nutrition.js`, `pantry-model.js`, `staple-model.js`, `household-model.js`, `walmart-order.js` | `shopping-pantry.spec.js`, `grocery-entry.spec.js`, `pantry-shortcuts.spec.js`, `pantry-ingredients.spec.js`, `staple-restock.spec.js`, `walmart-import.spec.js` |
| Food label photos and barcodes | `nutrition-capture.js`, `barcode-scanner.js`, `nutrition-label.js`, `remembered-products.js`, `scan-food-log.js` (Quick Add's scanner), `api/_lib/food-lookup.js` | `barcode-camera.spec.js`, `scan-food-log.spec.js`, `pantry-ingredients.spec.js` |
| Personal food logs, targets, body weight | `household-ui.js`, `nutrition-people.js`, `pantry-log-ui.js`, `nutrition.js`, `macro-history.js`, `body-weight.js` | `nutrition-people.spec.js`, `pantry-food-log.spec.js`, `household-ui.spec.js`, `sync-recovery.spec.js`, `macro-history.spec.js`, `body-weight.spec.js` |
| Home, tasks, Quick Add | `household-ui.js`, `task-people.js`, `today-board.js`, `quick-add.js`, `household-model.js` | `household-ui.spec.js`, `task-columns.spec.js`, `new-workflows.spec.js` |
| Calendar, Google connection | `app.js`, `calendar-month.js`, `calendar-model.js`, `planning.js`, `api/google/`, `api/oauth/` | `ui.spec.js`, `supabase-flow.spec.js` |
| Accounts, storage, sync, backups | `app.js`, `account-backend.js`, `household-store.js`, `offline.js`, `settings-merge.js`, `sync-details.js`, `backup.js` | `sync-recovery.spec.js`, `supabase-flow.spec.js`, `backup.spec.js` |
| Security (alarm, cameras) | `security-ui.js`, `live-video.js`, `alarm-voice.js` (spoken warnings), `api/_lib/security.js` (served by `api/media.js`) | `security.spec.js` |
| Notifications | `notifications-ui.js`, `sw.js`, `api/_lib/notify.js` (served by `api/media.js`), `supabase/migrations/20261231*` | `notifications.spec.js` |
| Clock screen on an idle device | `idle-screen.js` | `idle-screen.spec.js` |
| Personal pages (camera sees someone) | `person-page.js`, `listenForFaces` in `supabase-client.js`, `api/_lib/seen.js` (served by `api/media.js`), `supabase/migrations/20270101000002*` | `person-page.spec.js` |
| Media | `media-ui.js`, `api/media.js` | `media.spec.js` |

`styles.css` covers the shell and Calendar. `warm.css` covers household screens and the shared theme. `calm.css` loads last and holds the current look: theme tokens, navigation, cards, and the Today page.

Browser tests open Tasks and Shopping through `openList` in `tests/navigation.js`: Tasks are a panel on the Calendar page (`#tasksToggle`), and Shopping and Pantry sit under the Shopping tab (`[data-nav=lists]`).

`npm run check` runs the syntax check and ESLint (undefined names, unused code). `tests/accessibility.spec.js` runs axe on every main screen and the common dialogs in both themes. For layout changes, run `npm run screenshots:baseline` before editing and `npm run screenshots:compare` after: captures are pixel-identical between runs, so every listed screen really changed (diff images go to `test-results/screenshot-diffs/`).

Run focused checks with `node --test tests/<area>.test.js` and `npm run test:browser -- tests/<area>.spec.js`. `npm test` runs unit and API tests. `npm run build` generates `public/` from source; it and the local server add `modulepreload` links to `index.html` for every startup module (`scripts/module-preload.mjs`). Include new browser modules in `scripts/public-assets.mjs`; the service worker cache list and version are generated from it. See the README for account and deployment setup.
