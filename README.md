# Hearth

Calendar and household workspace with a warm cream/forest-green theme and coordinated dark mode. Uses Google Calendar directly and supports hosted Supabase or PocketBase for cross-device sync. See [Move Hearth to hosted Supabase](supabase/SETUP.md) for the preview, import, and cutover steps. No AI service is used.

## Run and verify

Requires Node 22+.

1. Copy .env.example to .env and configure your OAuth credentials.
2. Run `npm install`, then `npm start`.
3. Open http://localhost:3000.

The local server and Vercel use the same API handlers. Public files are explicitly allowlisted locally; secrets and server source cannot be downloaded. The service worker caches the app shell, built-in recipe images, and recipe-picture controls. Shopping and pantry item pictures (`images/items`, from the CC0 Ingredient Atlas) are saved the first time each is shown; `food-pictures.js` picks one from the item's name. Open Hearth online after an update to refresh this cache; remote picture search and video links require a connection.

Tests:

- `npm run check`: check application JavaScript syntax; Vercel runs this before deployment.
- `npm run build`: check syntax and generate `public/` with the browser files and images from the local server's allowlist. The output folder is generated and should not be committed.
- `npm test`: calendar math, timezone normalization, pagination, event writes, cookie encryption, request-origin checks, and PocketBase client integration.
- `npx playwright install chromium`, then `npm run test:browser`: desktop/mobile browser workflows, login card, and timeline geometry using mocked Google and PocketBase responses. No test changes a real calendar.
- `npm run icons`: render the SVG master into favicon, Apple touch, regular, and maskable app icons.
- `npm run screenshots`: start an isolated local preview on port 3108 and capture all seven destinations plus meal and pantry sections at desktop, tablet, and phone sizes in both themes under `test-results/screenshots/`. All API calls and household data in these screenshots are fixtures.

On Windows PowerShell with script execution disabled, use `npm.cmd` and `npx.cmd`.

## Vercel

Deploy the repository with the Other framework preset. `vercel.json` sets the build command to `npm run build` and the output directory to `public`. The build checks JavaScript syntax and copies the public assets into that directory; Vercel deploys the root `api/` handlers separately as functions. Configure Production environment variables:

| Key | Value |
| --- | --- |
| APP_BASE_URL | https://hearth.krugcloud.com |
| GOOGLE_CLIENT_ID | Google web OAuth client ID |
| GOOGLE_CLIENT_SECRET | Current Google client secret |
| TOKEN_ENCRYPTION_KEY | Stable random secret, at least 32 characters |

Google OAuth authorized redirect URI: https://hearth.krugcloud.com/auth/google/callback

When changing the public domain, add its exact callback URL to the existing Google OAuth web client, set Vercel's Production `APP_BASE_URL` to that domain's origin, then redeploy. Start Google sign-in again from the new domain. Updating only the Google redirect setting is insufficient: Hearth also uses `APP_BASE_URL` to validate calendar writes. Starting sign-in on one domain and returning to another loses the host-only OAuth state cookie and can cause an invalid-state error.

Enable the Google Calendar API and configure the Google consent screen in Google Cloud. For hosted Supabase, use the same Google OAuth client in Supabase and the Hearth environment. Register the Supabase callback on that client, and use the Hearth origin for `APP_BASE_URL` on each deployment that enables Calendar. Changing environment values requires a new deployment.

Tokens are encrypted in HttpOnly cookies (Secure on HTTPS). The server refreshes Google access tokens as needed. A hosted Calendar cookie is scoped to the signed-in Hearth account. The cookie lasts up to 180 days. If Google revokes access or the grant expires, sign in with Google again to restore it.

## Media activity

Media shortcuts are available immediately. Request status and Continue Watching use server-side service credentials and are visible to the verified Hearth account selected by `MEDIA_OWNER_EMAIL`. In Vercel, set these variables for Production and redeploy. Locally, use `.env`.

| Key | Value |
| --- | --- |
| `MEDIA_OWNER_EMAIL` | The email used to sign in to Hearth |
| `MEDIA_REQUESTS_API_KEY` | The Overseerr or Seerr API key from Settings → General |
| `MEDIA_REQUESTS_URL` | Optional request server origin. Defaults to `https://request.krugcloud.com` |
| `MEDIA_REQUESTS_USER_ID` | Optional Overseerr or Seerr user ID to limit the feed to that person's requests. Without this value the configured Hearth account sees recent server requests |
| `MEDIA_PLEX_URL` | Reachable HTTPS Plex Media Server address, with no `/web` suffix |
| `MEDIA_PLEX_TOKEN` | Authentication token for the Plex account whose viewing progress should appear |

Store both tokens as server secrets. Requests open their media pages, and Continue Watching opens the corresponding Plex detail page. Each feed handles service outages independently. [Requests API](https://docs.seerr.dev/api/get-all-requests/) · [Plex API](https://developer.plex.tv/pms/) · [Finding a Plex token](https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/)

## Security

The Security page arms and disarms UniFi Protect and shows camera pictures, through Home Assistant. Hearth's server holds the Home Assistant key and only touches the alarms and cameras listed here. Until every required value is set, the page says it isn't connected. In Vercel, mark the token and PIN as sensitive, set these for Production only, and redeploy.

| Key | Value |
| --- | --- |
| `HOME_ASSISTANT_URL` | The HTTPS address, such as the Nabu Casa remote address |
| `HOME_ASSISTANT_TOKEN` | A long-lived access token for a separate, non-administrator Home Assistant user |
| `SECURITY_PIN` | 4 to 10 digits, asked for when disarming |
| `SECURITY_OWNER_EMAIL` | The email used to sign in to Hearth. Defaults to `MEDIA_OWNER_EMAIL` |
| `SECURITY_ALARMS` | Names and entities, such as `Away=alarm_control_panel.nvr_away, Night=alarm_control_panel.nvr_night` |
| `SECURITY_CAMERAS` | Names and entities, such as `Front Doorbell=camera.front_doorbell` |

Cameras play live where Home Assistant offers WebRTC for them, and otherwise show a new picture every ten seconds. Hearth's server makes the introduction (`live-video.js` in the page, `live` in `api/_lib/security.js`); the video goes from the house to the page directly, or through Nabu Casa's relay when away. It pauses after ten minutes without a touch. Browsers play H.264 most reliably, so a camera that connects but shows only pictures may be sending another format.

Wrong PINs lock disarming for five minutes after five tries. The count is kept in the database (`hearth_private.pin_attempts`), so every copy of the server shares it; if the database can't be reached, each copy falls back to its own count and the alarm can still be turned off. `/api/security` shares the `/api/media` function because the hosting plan allows twelve.

## Notifications

Each phone or computer turns notifications on for itself in **Settings → Notifications**: when the alarm goes off, and a morning summary of tasks due and food to use today or tomorrow. On an iPhone, Hearth must be added to the Home Screen first. They need hosted Supabase and no Vercel variables.

- The database wakes `/api/notify` every 30 seconds with `pg_cron` and `pg_net`, only while a device wants notifications. The key it sends is made inside the database (`hearth_private.notify_config`), and so is the pair that signs notifications, on first use. The address it calls is in `20261231000001_notification_schedule.sql`; change it there if Hearth moves.
- Alarm notices use the same Home Assistant settings as Security, go to devices signed in as `SECURITY_OWNER_EMAIL`, and can be up to a minute late. They add to UniFi Protect's own alerts and don't replace them.
- Everything is marked as sent in the same step that hands it out, so it arrives once. Phones that no longer accept notifications are removed.
- `/api/notify` shares the `/api/media` function because the hosting plan allows twelve.

## Clock screen

**Settings → Clock screen** shows a clock and the month, with dots on days that have events, after a device has been left alone. Event names never show. It is off until chosen, separately on each device, keeps that device's screen on, dims from 10 PM to 6 AM, and gives way when the alarm needs attention on a device with Spoken alerts on.

## Personal pages

**Settings → Personal pages** makes the wall display show someone's own tasks and nutrition for 45 seconds when a UniFi Protect camera recognizes their face. It is off until chosen, on each device separately, and stays away while the display is in use, on Security, during an alarm, and from 10 PM to 6 AM.

- Turning it on shows an address. In Protect, add a **Webhook → Custom Webhook** action with that address (POST, default content) to an automation for **Person → Known Face**.
- Names in Protect are matched to the people in Settings, by full name or a first name only one person has.
- `/api/seen/…` passes the names to `hearth_face_seen`, which sends them over a private Supabase Realtime channel that only the household's account can listen to. Who was seen, and when, is not stored. Needs hosted Supabase; `/api/seen` shares the `/api/media` function.
- To go back to how Hearth was before this: remove the webhook action in Protect, redeploy the `before-personal-pages` branch, then run `supabase/undo/20270101000002_face_pages.sql`.

## Calendars

- All accessible Google calendars are listed, grouped by ownership and colored using Google calendar metadata. Visibility persists on the device; hiding all calendars shows no events. Each calendar's color control appears on row hover or keyboard focus; it stays visible on touch devices.
- In the month view a day lists all-day events first, then by start time. A day with more than its cell holds shows what fits and **+N more**, which opens that day.
- Events load for the selected month plus adjacent weeks. Schedule (titled **Next 6 months**) covers today through the next 180 days, and names each event’s calendar only when you have more than one. All result pages are fetched.
- Sync refreshes while the app is open, every minute, and on navigation. This is foreground polling, not background push sync.
- Timed events use the device timezone. All-day dates keep their original date boundaries. Week/day provide 24 hours, separate all-day rows, overlapping-event lanes, and overnight segments.
- Writes preserve the original calendar, use PATCH to leave unrelated Google fields intact, and use ETags to detect concurrent changes. Failed saves/deletes leave the event intact.
- Recurring-event edits apply only to the selected occurrence. Read-only and special Google event types open as details; the Google link exposes advanced features.
- Changing an event’s start date or time moves its end by the same amount, so the event keeps its length (an end past midnight moves to the next day).
- **Duplicate** in an open event starts a new event with the same title, times, location, notes and reminder, on the same calendar when you can write to it (read-only events copy to your default calendar). It doesn't repeat; pick a new date and save.
- Sharing controls are available for owned calendars. They update Google ACL permissions without sending a notification email. The recipient may need to subscribe through Google before that calendar appears in their list.
- Local events are never uploaded automatically. The old title-based demo cleanup was removed because it could delete legitimate events.

Google API references: [event pagination](https://developers.google.com/workspace/calendar/api/v3/reference/events/list), [patch semantics](https://developers.google.com/workspace/calendar/api/v3/reference/events/patch), [calendar sharing](https://developers.google.com/workspace/calendar/api/v3/reference/acl/insert).

## Hearth accounts and household storage

Hearth can use hosted Supabase or PocketBase 0.40.4 for household data and personal preferences. With hosted Supabase, **Sign in with Google** can also grant access to Google Calendar in the same flow. Navigation stays local to each device.

- Sign in from the Hearth account button. Everyone at home signs in with the same account; add each person by name in **Settings → People in your household** to keep their tasks, food, targets and weight apart. The app no longer offers invitation codes, though the server functions behind them remain.
- Hosted Hearth defaults to Google sign-in for the Hearth account. Enable email authentication after configuring email delivery. PocketBase accounts use the PocketBase sign-in and password recovery flows.
- Reads require household membership. Direct collection writes are locked; authenticated hooks validate and transact changes. Personal events and settings remain owner-only.
- Persistent operation IDs and database receipts make lost responses safe to retry. Concurrent changes reject the entire operation with a refresh-and-review message.
- Queues and caches are separated by server URL and user ID. Sign-out retains pending edits and restores separate device lists. Changing server URLs clears authentication.
- **Sync details** shows pending household operations and personal settings separately. Retry the first pending operation or retry personal settings. You can undo an unsent operation or discard a rejected conflict along with changes to the same collection that depend on it. Unconfirmed operations keep their original ID so a retry can recover the result without applying the change twice.
- Personal sync merges independent food logs and preferences across devices. If two devices change the same entry or setting, **Sync details** shows both versions. The choice applies to the listed conflicts, and separate edits are merged. Unconfirmed saves retain their original operation ID through a reload.
- The hosted Supabase schema includes these version checks. For PocketBase, install the updated hooks and reload Hearth on each device. Clients or servers using the older settings protocol still allow a later full settings save to overwrite earlier changes.
- Device lists stay local until **Import device lists** is selected. Matching IDs are skipped. Meals offers a recipe-only import. Local calendar events are not included in list import.
- Empty remote lists replace cached lists. Real-time notifications trigger snapshot refreshes, with foreground polling as a fallback.

The installed app offers shortcuts on its icon (long-press on a phone, right-click on a desktop): **Shopping list**, **Food log**, and **Calendar**. Each opens `/#shopping`, `/#food-log`, or `/#calendar`, which also work as bookmarks and load offline. On Android, the installed app also appears in the **Share** menu: sharing a recipe page opens **Import a recipe** with its link filled in, and sharing other text opens **Quick Add** with it, online or offline.

When a new version of Hearth is deployed, an open app shows **Hearth was updated** with a **Reload** button instead of reloading on its own, so nothing typed is lost. An installed app checks for a new version when it returns to the foreground, at most every 30 minutes.

**Settings → Download a backup** saves a JSON file with this account's household lists, meals and recipes, personal food log, targets, body weight, favorites and workouts, and local calendar events. It never includes sign-in tokens or the sync queue. **Restore from a backup** reads such a file and adds only what is missing: items, food log entries, workouts and local events whose ids are not already in Hearth, plus favorites and deleted-recipe choices. Anything already here stays exactly as it is and nothing is removed; targets and the workout profile are restored only when none are set. A shared household accepts only UUID item ids, so older ids are skipped there and counted in the confirmation. Hearth no longer has a Workouts page, but workouts saved before it was removed stay in the account and in backups.

## Everyday workflows

The main navigation has five destinations: **Home**, **Calendar**, **Tasks**, **Meals**, and **Shopping**. It sits along the top on wide screens and as a bottom bar on tablets and phones; five is as many as a phone's bar fits comfortably, which is why Recipes stays inside Meals. The highlighted tab names the page, so pages have no repeated title, and Home is titled with today's date. **Tasks** has its own page, and its tab shows how many tasks are due today or overdue. It has a column for you, one for each other person, and one for the household; **Add a person** (or **Settings → People in your household**) adds someone by name without an account of their own (`task-people.js`). Tap a task to open it; the buttons at the top postpone it, skip it, or give it to someone else. Tasks with a due date also appear on that day in the calendar's month, week, and day views, where they can be checked off. **Schedule** lists open tasks on their due day, with overdue ones under today. Clicking a day and choosing **Save as task** adds a task due that day. **Shopping** holds what to buy and the pantry, because items move between them: checked groceries are put away in the pantry, and **Used up** or **Buy again** puts a pantry item back on the list. From 1200px both show side by side; narrower screens switch with tabs and reopen the last one used. About 280 basic foods (meat, eggs, dairy, produce, grains, oils, spices) have built-in calories and macros from the USDA's Standard Reference database (`food-nutrition.js`, raw or dry weights). They fill recipe totals, **Log eaten** in the pantry, and **Log another food**, which asks how much; a label you enter always replaces them. Every item has a picture chosen from its name (`food-pictures.js`); **Edit → Use my own photo** replaces it for that food in both lists. **Media** is the play button in the header.

- **Calendar** keeps the all-day row in Week and Day to three lines: a busier day shows two and **+N more**, which opens the row (and scrolls a very long one) until you move to another week or day. Finished tasks give up their place first.
- **Home** is the **Today** page and opens on first visit; later visits remember the last destination. **Today’s plan** is one timeline of today’s calendar events and meals with their cooking actions. **To do** lists tasks due today or overdue. Side cards summarize nutrition, shopping, and the next two days of cooking; the nutrition card also shows the calories of meals still planned today (one serving each, until they are logged) and what is left of the target after them. The cards open the food log and the Shopping list directly. On wide screens (1100px and up) **The week ahead** replaces the cooking card: the next seven days with their events, tasks and meals, a **Plan a meal** link on days without one, and dates that open that day in the calendar. On wide screens **To do** and **Shopping** share the column between Today's plan and Nutrition: tasks take the room first, items to buy fill what is left without making the row taller, and **+N more** marks what did not fit (`fitCards` in `today-board.js`).
- **Calendar** retains month/week/day/schedule, search, Google sharing, recurrence, overlap handling, dragging, and offline operations. Background refresh preserves the focused event occurrence, scroll position, and an open color palette when its calendar remains available.
- **Tasks** groups work into Overdue, Today, Later, and Completed. Assignment, priority, and recurrence are available during creation. Postponing preserves the original recurring schedule; completing or skipping advances it once. Monthly chores retain their original day across shorter months. Optional rotation advances through selected household members.
- **Meals** opens on **Today**, with meals for the selected date, uncooked plans through the following two days (shown only when there are some), calorie/macro progress, and personal food logs. **Week** contains the responsive plan; **Recipes** contains search, cook-time/favorite/pantry/use-soon filters, recommendations, and custom recipes. Planned meals retain recipe snapshots even when the source recipe is edited or deleted. Unresolvable legacy meals ask for a replacement recipe before calculations.
- **Shopping** groups groceries by editable aisle. New items are placed by name and unit: canned and bottled goods and staples such as peanut butter, broth or black pepper go to **Dry goods**, and things that aren't food, such as paper towels and soap, to **Other**, which comes last (`food-aisles.js`). The pantry is grouped the same way, with its sort order applied within each category. Change an item's **Category** by opening it. Names show with a capital letter, and each row shows what to buy in a store size (1 half gallon) with what recipes need underneath (2 cups). To change the size, open the item and choose **Buy as**; Hearth suggests the size you last bought. Putting it away stocks the pantry in an amount to cook from (8 cups). Select a matching unpurchased item as you type to add to its quantity. Below that, **Bought before** offers matching pantry items and checked-off groceries that aren't on the list; picking one fills its name and usual unit so you only enter the amount. A checked item stays in place, crossed out, for a few seconds so the rows under your finger don't shift and a mis-tap can be unticked where it is; then it moves into **Purchased**, which keeps its open state and focus during background refresh. **Put away purchased items** previews quantities and transfers confirmed purchases once. Something bought whole for part of a recipe (half an onion) is put away as the whole item, with the recipe's amount shown beneath it. In a recipe, **Recipe options → Print recipe** prints just that recipe: its ingredients for the servings you chose, the method and the nutrition. **Print** prints the items still to buy, grouped by aisle with a box to tick, and **Print** in **Week** prints every day's meals as a two-column list for the fridge; navigation, buttons and photos are left off the page. The ☰ menu beside **Clear checked** holds **Copy list** and **Print**. **Copy list** copies the items still to buy, grouped by aisle with amounts and notes, as plain text for a message or another app. On phones and tablets the button is **Share list** and opens the share sheet, so you can send the list by message or email.
- **Add to Walmart cart** opens Walmart with the list in your cart, through Walmart's own add-to-cart link (`walmart-cart.js`); you review and pay there. That link needs a product number for each item, so Hearth remembers which product you buy for each food: use the **Send to Hearth** bookmark, copy a whole order or My Items page from walmart.com and press **Use what I copied**, or paste one product's link. The bookmark is dragged to the bookmarks bar once; clicked on an order, it reads the products there (those with a quantity) and opens Hearth with them in the address after `#`, which isn't sent to any server. Hearth asks before remembering them and can put the same order in the pantry. Quantities come from the size in the product's title and can be changed, with 0 leaving an item out. The choices sync as `walmartProducts`. Hearth can't see the cart, and pressing twice adds everything twice.
- **Shopping** and **Pantry** are separate tabs under Shopping. Each row is one compact line, with the amount on the right; tap it to open the item, with its actions (move to pantry, find at Walmart, log eaten, delete) above the fields. A pantry item also has **Used up**, which sets the amount to zero (keeping its nutrition) and adds the item back to the shopping list unless it is already there; it can be undone in Recent food changes. On phones and tablets, quantity, unit and notes (and in Pantry, amount, unit and expiration) appear once you start typing an item, and stay visible until it is added; notes expand on demand. Pantry search narrows the list by ingredient name. Sorting defaults to soonest expiration, with undated stock after dated stock and empty stock last; alphabetical sorting is also available. Optional expiration dates surface items dated within seven days, including past dates. **Put away purchased items** fills a typical keep-by date for fresh food (for example milk about a week, chicken two days, spinach five days), kept on the short side and marked **Estimate · check the package** until you change it; shelf-stable, canned and frozen items are left blank. **Import Walmart order** (in the Pantry heading, and in **Add to Walmart cart** once an order arrives) reads an order copied from its page in the Walmart app or on walmart.com, or from its invoice. Each product is found by its **Qty**; prices, savings, statuses, totals and the buyer's details are left out. Amounts come from the title: counted things are counted (eggs by the egg, cans in a 4 pack, produce sold each, multipacks), bread goes by the loaf, and the rest goes by package size, with fluid ounces, quarts and gallons turned into tablespoons or cups so recipes can use them; a tray sold by weight range uses the price paid over the price per pound, or the middle of the range. Walmart offers no way for other apps to read order history, so the order is pasted. Products then open in the put-away review, named for the food in the title (Great Value Greek Plain Nonfat Yogurt becomes Greek yogurt), or for a food name already used in the pantry, list or recipes when it is the same food (White eggs are eggs, Chocolate milk is not milk); each name can be changed in the review. A grocery for that food comes off the list. Household goods such as paper towels are listed last at 0 and are added only if given an amount. Once saved, if the pantry has everything for any recipe, the message says how many and offers **Show recipes**, which opens Recipes filtered to **Can make now**. Cooking confirmation and **Already cooked** preview editable deductions, use earliest-expiring compatible stock first, report shortages, and never deduct below zero.

Shopping generation previews required quantities, pantry stock, already-listed groceries, and proposed additions. Ingredients already on the list or at home fold into an **Already on your list or at home** section (still editable to buy extra); when nothing is missing, the review says so and its button reads **Done**. Purchased groceries count toward shopping needs until transferred. Matching ingredients can use compatible weight units or compatible volume units. Count and package units require a matching unit. When the same food is also at home or listed in a unit that cannot be counted, such as a bottle of olive oil against tablespoons, the review names it and how much there is, for example "Olive oil: there is also 1 bottle at home, which can't be counted in tbsp. Check it by hand." Weight and volume count as the same stock for common foods with a known cup weight (spinach, cheese, rice, flour, yogurt, butter and about 80 others, in nutrition.js), so 10 oz of spinach at home covers a recipe calling for 2 cups, and cooking deducts it in ounces; other foods keep weight and volume apart. A pantry or grocery name also counts toward a recipe ingredient it ends with, so Penne pasta covers pasta and Brown rice covers rice, unless the extra words make a different food (chocolate milk, peanut butter, cream cheese, sweet potato, bell pepper; the list is in household-model.js). Each ingredient uses stock of its own name first, so nothing is counted twice. Meal drafts and shopping use the planned day for pantry availability, with overdue meals using today. Cooking uses today and keeps deductions in the pantry lot's stored unit. Recipe directions describe their original serving count alongside a scaled ingredient list.

With more than one person in the household, **Macros & food log** has a column for each with their own targets, progress and foods, and Home's Nutrition card shows everyone. Wherever food is logged (the form, a recipe, a recent food, the scanner or the pantry), **Who ate it?** picks one or more people; each gets the whole amount, and taking it from the pantry deducts it once per person. Editing an entry can move it to someone else. Tabs under the log choose whose weekly chart, body weight and targets show, and whose targets rank recipes; each device remembers that person and starts new entries with them. Entries carry a `person` name, and those without one belong to the account's owner (`nutrition-people.js`). Other people's targets and weights sync as `peopleTargets` and `peopleWeights`.

Meals has personal daily calorie, protein, carbohydrate, and fat targets (until they are set, **Daily targets** reads "Not set" and the food log offers **Set targets**), a dated food log, and recipe suggestions ranked against the remaining macro grams. **+ Log food** beside the Macros & food log heading opens the form for a food or meal that was not planned and jumps to it. Its name field suggests foods you have logged before; choosing one fills its latest protein, carbs, fat, calories and source into the fields you left empty, and says which day they came from. Logging a serving is explicit; marking a planned household meal cooked only updates the shared plan and pantry. Logged amounts are saved as snapshots, so later recipe edits do not rewrite past intake. Custom recipes can store per-serving macros, and the eight built-in recipes show approximate per-serving values based on their listed ingredients. Review brands, weights, cooking oil, and actual portions when logging. Optional calorie fields accept values from food labels or a recipe. When left blank, Hearth calculates kilocalories from macros (4 kcal/g protein, 4 kcal/g carbohydrate, 9 kcal/g fat), including the daily calorie target. Portion changes scale both macros and entered calories; daily totals combine entered and calculated values. The free-text meal balance tool remains an ingredient-category checklist and does not calculate macros.

When the selected day has no food logged and the day before does, the food log offers **Copy yesterday's food**, which adds the same foods to this day. Copies aren't counted as servings eaten from a planned meal.

**Body weight** in the food log records one weight per day, in pounds, for the selected date; saving again that day updates it. It shows your latest weight, the change since your first weigh-in in the 30 days before it, and a line of those weigh-ins placed by date. Hover the line for a weigh-in, or open **Show as table** to see or delete entries. Body weights sync with your other personal data and are included in backups.

Under the macro meters, **Last 7 days** charts calories for the week ending on the selected date against your calorie target; hover or focus a day for its calories and protein, or open **Show as table**. Its subtitle gives the average calories and protein over the days you logged food, so a missed day doesn't pull the average down.  dates, and macro values, repeating a recent food, and undoing the last removal. The **Today** date selector also lets you review earlier days and their food logs. **Week** shows seven columns on desktop and a seven-day selector with one day at a time on phones and tablets. **Recipes** contains search, filters, and recommendations. Home uses compact summaries and direct actions for meals, macros, tasks, and shopping. Calendar keeps **Add event** in its toolbar; task completion and entry remain visible while secondary task actions live in a menu. Sections, dates, filters, and scroll positions survive tab switching during the session. Reloading starts Meals on Today. Background refreshes preserve unfinished forms, including macro targets and recipe logging. Changing accounts clears personal drafts and closes editors.

Planning automatically adds missing ingredients to shopping, pooling uncooked plans and subtracting pantry stock and groceries already listed, including purchases awaiting transfer. The meal and groceries save together, including offline. Shopping shows which meals use an ingredient. When there is a surplus, use **N no longer needed** to confirm reductions to tracked meal quantities. Manually entered and older untracked quantities are treated as personal shopping. Editing an item's name, quantity, or unit makes the new quantity manual.

Use **Plan 3 days** in Meals to fill open breakfast, lunch, and dinner slots. Choose which slots to plan, cook time, and servings. Review suggestions based on pantry quantities, upcoming expirations, favorites, and your macro targets. Swap or skip any suggestion or choose a counted batch of leftovers. Confirm once to save the plan, leftover reservations, and shopping shortfalls together. Existing meals without a saved slot are treated as dinner and can be updated in the plan editor.

**Recent food changes** in Meals and Shopping shows the meal state and quantity changes recorded on this device. Undo reverses the latest eligible plan, pantry transfer, shopping addition, or cooking confirmation together after checking the affected rows. Undo keeps portions already logged. If a recipe or planned serving count changes during cooking, reopen the meal to review the new amounts.

Custom recipes can calculate nutrition per serving from ingredient quantities and package labels or reference data you enter. Hearth converts within mass or volume units and flags unmatched units or missing values for review. An entered recipe total takes precedence. Recipes and food logs show the nutrition source and identify calculated calorie values.

Use **Nutrition label** when putting away purchases or adding or editing a pantry item. **Use camera** reads a barcode or an English Nutrition Facts label. If the live scan stalls, frame the label and tap **Capture label** inside the camera view. **Upload label photo** reads a saved image. Hearth reads label images on your device and lets you review the values before saving. Barcode lookup sends the code to Open Food Facts when Hearth has no saved package match. [Open Food Facts](https://world.openfoodfacts.org/)

To log something you just ate, tap **+ Add → Scan food you ate**. The camera opens straight away (or type the number under the barcode); check the amount in servings, slices or weight, then tap **Log eaten** or **Log and scan another**. If the product isn't found, fill in its label once and Hearth remembers it for your next scan. This adds to your own food log and doesn't change the pantry.

After a barcode scan, leave **Remember this package** checked to save its nutrition, pantry unit, and amount per package to your account. Future scans reuse those details. Review the quantity and enter the expiration date for each new purchase. Pantry items with complete nutrition offer **Log eaten** for private calorie and macro tracking. Check **Deduct from pantry** if you also want to update household stock.

In **Shopping → Pantry**, open **Pantry staples** to set the minimum amount you want to keep on hand. **Review staple restocks** accounts for stock and groceries already listed, including purchased items. Confirm the amounts to add to the household shopping list.

In a custom recipe, start typing an ingredient name or choose **From pantry**. Selecting an item fills its name and unit and copies complete pantry nutrition into the recipe. A recorded serving equivalence such as one slice weighing 28 g lets a recipe use nutrition listed by weight. The recipe keeps its copy after pantry stock is edited.

In **Meals → Recipes**, choose **Import from link** to read the ingredients, directions, cooking time, and servings from a public page with structured recipe data. Review ambiguous or missing amounts in the usual recipe editor before saving. Saved imports retain the original page link. Pages that block requests or omit structured recipe data can still be entered by hand. On the hosted Supabase app, importing from a link requires signing in to Hearth.

Planned meals lead with **Start cooking**; cooked meals lead with **Log eaten**. Once you've logged a portion the meal shows a check and "You ate 1 serving", and a plain **Log more** button replaces the main action. A secondary menu contains editing, removal, **Already cooked**, and **Move to tomorrow**. The move action advances the meal's planned date by one day while retaining its cooking status, recipe snapshot, and personal food-log history. Recipe editors separate **Plan / Cook / Log eaten** actions. Eaten portions default to one serving and today; known macros appear as an editable summary, and missing macros open their fields automatically. Confirming pantry usage marks a meal cooked once and opens a personal portion log with its saved per-serving macros. Cancel that log if you have not eaten yet. Cooking remains shared household activity; portions eaten belong to your account, with a summary on each planned meal.

For meal prep, open **Meal prep** while planning a recipe (or from a planned meal's menu). Tap the days you will eat it, choose the meal slot and servings per portion, then plan the meal. The batch cooks its own servings plus every portion, so shopping covers it once and the portions need no cooking. **Edit plan** shows the same days: add or drop a day, or clear them all, and only those portions change. The batch cannot be moved after its first portion, and removing it offers to remove its portions too.

When you start cooking a meal prep batch, cooking mode adds **Portioning**: the servings to keep for the cooking day and one container per prepped portion, in date order, each marked Fridge or Freezer.

Cooked food keeps 3–4 days in the fridge, so when a prepped portion falls more than 4 days after cooking, **Meal prep** suggests freezing it on cooking day and thawing it in the fridge the night before. The evening before a frozen portion is due, Home's **To do** reminds you to move it from the freezer to the fridge.

After cooking, choose **Count leftovers** in the meal menu. The **Leftovers** card shows the household portions available to schedule. **Plan leftovers** reserves servings and carries the cooked recipe and nutrition to the new date. Removing the reservation offers a choice to return servings to the original batch. Personal food logs keep their own portions.

The weekly meal draft can check visible calendars to favor quick dinners or leftovers on busy evenings.

Add a **Checklist** to a recurring chore by entering one step per line. Check off steps as you go and complete the chore to start the next occurrence with a fresh checklist. The next occurrence shows who last finished it. Skipping advances the schedule and keeps the previous finisher.

**Quick Add** searches saved recipes and recent foods alongside task, grocery, and event entry. For a grocery or task, press Enter (or **Add**) to save it as typed, for example `Eggs, 12`, `2 cartons of milk`, `chicken thighs 2 lb` or `Call the dentist tomorrow` (a number joined to a name, as in `2% milk`, stays part of it; events read `Friday 3pm`, `at 7` or `noon`); While **Shopping** is selected, text that reads like an event (a time) or a task (a day, or a start such as Call, Pay or Book) offers **Add to Calendar instead** or **Add as a task instead**; Quick Add stays open with a note of what was added, ready for the next one. **Review details** lets you check the name, quantity or date first, and calendar entries always go through review. In **Shopping**, choose **Paste list** and enter one grocery per line, such as `Milk, 2 cartons`. Review the names, quantities, units, and any matches to existing items, then save the list in one step.

Menus and dialogs restore keyboard focus when closed; validation expands any collapsed fields that need attention. Settings writes and refreshes run in order so an in-flight refresh cannot replace a pending local food log.

On phones and tablets, the day strip at the top of **Week** shows a dot for each planned meal (up to three), so empty days stand out. On a computer, drag a meal in **Week** onto another day to move it; on any device, a meal's menu has **Move to tomorrow** and **Edit plan**. A meal-prep batch stays on or before its first prepped portion, and a portion on or after its batch.

Each day in **Week** shows its planned calories and protein under the date, counting one serving of each meal; a **+** after the calories means some meals have no nutrition yet.

Above the days, **Week** shows what the planned meals average per day (one serving of each, over the days that have plans) next to your daily calorie target.

**Clear day** under a day in **Week** removes every meal planned that day after a confirmation. Meal-prep portions and planned leftovers on other days that come from those meals go too, and leftovers borrowed from an earlier cooked batch go back into its count. Undo restores them together.

**Repeat last week** next to the week dates copies the previous week's meals into the week shown, as uncooked plans, and adds their missing ingredients to shopping. Meal-prep portions stay linked to their copied batch. Slots you already planned and days before today are skipped.

In **Recipes**, **Sort** orders the list by best match (the default: your remaining macros, then what's at home), most protein or fewest calories per serving, or quickest to make. The filters show only **Favorites**, recipes you **Can make now** with everything at home, or recipes that **Use soon** what is about to expire. A card that uses pantry food expiring within a week names it, for example "Use soon: Spinach (tomorrow)". The recipe picker for planning has the same menu.

Any recipe can be deleted from **Recipe options**. Deleting a custom recipe removes it for the household; deleting a built-in recipe hides it from Recipes, the meal picker, Quick Add and **Plan 3 days** for your account, synced like favorites. **Restore deleted recipes** under the recipe list brings them back. Planned meals keep their recipe either way.

While adding ingredients, Enter moves from an amount to its name and from a name to the next ingredient, adding a row at the end; Enter on an empty last ingredient moves on to the method. Rows left without a name are skipped when saving, and a named ingredient needs an amount.

Custom recipes can use your own photo: **Upload photo** (on phones this can open the camera), paste a copied picture anywhere in the recipe dialog, or drop an image file on **Recipe picture**. Photos are shrunk to a JPEG of at most 800 pixels and about 66 KB, stored with the recipe, and sync with it. Custom recipe titles can also find illustrative pictures through Wikimedia Commons. Leaving a changed title field starts a search when the recipe has no picture yet. It keeps **Recipe picture** closed so the form doesn't move, and its heading shows how many suggestions were found; **Find pictures from title** repeats the search and opens the section. Choose a thumbnail and save the recipe to retain the picture, author/license credit, and source link. **Remove picture** also requires saving. Search sends the title to Wikimedia Commons and needs an internet connection; an unavailable search does not prevent saving the recipe. The selected remote photo is not included in the offline shell cache.

Built-in estimates use common ingredient weights and [USDA FoodData Central](https://fdc.nal.usda.gov/data-documentation/) reference foods. Rice, pasta, oats, and lentils were treated as dry quantities; cans and salmon fillets required assumed weights. These assumptions can differ substantially from the food used at home. Daily targets are entered by the user; Hearth does not prescribe nutrition goals.

The app does not implement full Google Calendar parity: Google remains the place to manage entire recurring series, attachments, invitations, conference creation, complex reminders, and advanced calendar settings.

## PocketBase installation and upgrade

**Keeping `spectado/pocketbase:0.19.2` on Unraid?** The bundled server scripts now
support that version. Follow [the Unraid installation steps](pocketbase/UNRAID.md)
to mount the two folders without changing your image or data path. Both 0.19.2
and 0.40.4 pass the isolated integration checks.

1. Back up PocketBase's data directory. Test against a restored copy first. This version is verified with **PocketBase 0.40.4**; follow its upgrade instructions if your server is older.
2. Copy both repository directories **pocketbase/pb_migrations** and **pocketbase/pb_hooks** to the server. Start PocketBase with those migration/hook directories, or place them beside the executable under the default names.
3. The additive migration **1789516800_household_sync.js** creates or upgrades collections, locks raw writes, and scopes reads. Existing items with a recorded creator move to a separate household for that creator. Historical broad access is not treated as proof of membership. Use invitation codes to reconnect members.
4. Rows without a recorded creator remain preserved but inaccessible. A superuser must verify ownership and assign a household relation. Review duplicate historical client IDs before rollout. Clients cannot claim orphaned rows.
5. Restart PocketBase to load hooks. Verify GET /api/hearth/snapshot while authenticated and verify unrelated users cannot read each other's items. Migrations replace the old permissive JSON schema as the sole schema source.
6. Deploy the frontend after the backend. Configure HTTPS and permitted origins on the PocketBase host. Browser requests go directly to PocketBase; the open-ended local proxy has been removed.
7. Open Hearth online to refresh the service-worker cache. Device recipe references migrate once; shared meal references gain snapshots when resolvable. Device recipes require explicit import.

The earlier Google/Supabase household queue remains in its original storage key. It is never silently replayed into PocketBase or another account. Resolve or export legacy edits before retiring an older deployment. Legacy API handlers remain for migration compatibility; the current UI uses PocketBase household hooks.

Production deployment and applying migrations to live data remain separate rollout steps.

## New everyday shortcuts

- **+ Add** parses grocery quantities, task dates, or event dates/times into editable fields. Events continue into the full editor for calendar and end-time selection. Times without AM/PM are shown literally in 24-hour form for review.
- **Start cooking** opens large ingredient and method checklists, a timer, and an optional screen-awake control. A step that mentions a time ("roast 15 minutes", "simmer 10–12 min", "bake 1 hour") shows that time as a link that sets the timer (the shorter end of a range; a second tap if another timer is running), and a running timer stays pinned at the top while you scroll. Finishing a planned meal opens the pantry deduction preview; confirmation marks it cooked. When none of its ingredients are in the pantry there is nothing to review, so it is marked cooked straight away (the toast says nothing was deducted) and goes on to logging your portion; ingredients that are missing or short are listed in Recent food changes. When the cooking timer ends, Hearth plays a soft two-note chime and vibrates on devices that support it, while the page is open. Cooking mode has **Keep screen awake**, which keeps the phone from locking while it is open so the chime can play. Timers stop when cooking mode closes and do not send background notifications, so a locked phone may stay silent.

## Product research

These official product descriptions informed the workflow choices:

| Source | Applied in Hearth |
| --- | --- |
| [Paprika](https://www.paprikaapp.com/) | Pantry expiration tracking, useful sorting, and connected recipe/shopping workflows. |
| [AnyList meal planning](https://www.anylist.com/meal-planning) | Quick meal rescheduling through the secondary menu. |
| [MealPrepPro](https://www.mealpreppro.com/) | Separate cooking and eaten portions, batch preparation, and calorie/macro tracking. |
| [Fitbod](https://fitbod.me/) | Equipment-aware suggestions that respond to completed training. |

The additions focus on existing daily workflows: find pantry stock quickly, and move a meal with one action. Hearth keeps its local rules, explicit saves, household/personal boundaries, and existing synchronization; these apps are research references, not connected services.

## Verification

- **npm test**: unit/API tests, queue recovery, account isolation, recipe/inventory/chore logic, and Quick Add parsing.
- **npm run test:browser**: calendar, local/shared households, offline retries, account switching, Quick Add, cooking and leftovers, calories, recipe-picture lookup, pantry filters and meal moves, draft preservation, keyboard focus, and responsive layouts using fixtures.
- **npm run test:pb**: real isolated PocketBase tests for authorization, invitations, receipts, rollback, stale snapshots, and empty lists. Set HEARTH_PB_BIN to a 0.40.4 executable. The Windows default is the downloaded binary under the temporary directory. Tests use a disposable data directory and localhost port 8199, never your configured server.
- **npm run screenshots**: captures desktop/tablet/phone views in both themes under test-results/screenshots/. Cooking browser tests also capture light/dark phone screenshots.
