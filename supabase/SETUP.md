# Move Hearth to hosted Supabase

Hearth's backend is selected per deployment. Set up a Vercel Preview first and verify hosted sign-in before switching production. Hosted sign-in uses Supabase Auth and Google. Calendar access still uses the existing Google Calendar OAuth connection.

## Prepare the preview

1. In the Hearth Vercel project, add a new **Supabase** integration and connect it to **Preview**. Use a fresh project. The integration provides `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Set `HEARTH_BACKEND=supabase` for this preview and leave the production value on `pocketbase` for now. [Vercel integration](https://supabase.com/docs/guides/integrations/vercel-marketplace)
2. From the repository root, use an authenticated Supabase CLI session to link the new project and apply the two checked-in migrations. Check the project reference before applying.

   ```powershell
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --dry-run
   npx supabase db push
   ```

   [Database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
3. In Supabase **Authentication**, configure the Google provider. Register the callback URL displayed by Supabase as an authorized redirect URI in Google Cloud. Set the Supabase Site URL to the preview origin and allow `https://YOUR-PREVIEW-HOST/?hearth_auth=*` for redirects. Keep the production Hearth Google Calendar callback registered. To test Calendar OAuth in the preview, set `APP_BASE_URL` to the preview origin there and register its own `/auth/google/callback` URL. [Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Redirect settings](https://supabase.com/docs/guides/auth/redirect-urls)
4. Deploy the preview and sign in. Hearth creates a personal household when an account first connects. For an import, have each household member sign in with the same email address they use in PocketBase and keep the preview households empty until the import. When a member needs email and password sign-in, configure Supabase email confirmation and delivery first and set `HEARTH_EMAIL_AUTH=true` for the preview. [Email delivery setup](https://supabase.com/docs/guides/auth/auth-smtp)

To start with a fresh household, proceed to **Verify and switch** after verifying preview sign-in.

## Import the household

1. Back up PocketBase using its admin interface. Open **Sync details** on the devices used by each member and let pending changes finish before pausing edits to the old household for the final export.
2. Set these variables in the local shell running the import. Use the exact household ID from the PocketBase `hearth_households` collection. Keep the PocketBase admin token and Supabase secret key in the shell. The app uses a separate publishable key.

   | Variable | Value |
   | --- | --- |
   | `HEARTH_PB_URL` | Existing PocketBase URL |
   | `HEARTH_PB_ADMIN_TOKEN` | Admin authentication token from the source server |
   | `HEARTH_PB_HOUSEHOLD_ID` | ID of the household to migrate |
   | `SUPABASE_URL` | New hosted project URL |
   | `SUPABASE_SECRET_KEY` | Administrative key from that hosted project |

3. Run the export and read-only plan. Use the plan's confirmation value with the apply command after reviewing the destination and counts.

   ```powershell
   New-Item -ItemType Directory -Force .hearth-migration
   node scripts/migrate-pocketbase.mjs export .hearth-migration/household.json
   node scripts/migrate-pocketbase.mjs plan .hearth-migration/household.json
   node scripts/migrate-pocketbase.mjs apply .hearth-migration/household.json CONFIRMATION_FROM_PLAN
   ```

   Keep the export private. It contains household records and each selected member's personal settings, food logs, workouts, and Hearth calendar events. Account passwords, tokens, invitation codes, and edits queued only in a browser stay with the source. Hearth links the imported personal data to verified destination accounts with matching emails. The importer can replace blank personal households and rejects a destination with household data already in use.

To export from the PocketBase backup instead, extract the backup's `data.db` in `.hearth-migration/`. With Node.js 24 and `HEARTH_PB_HOUSEHOLD_ID` set, run `node scripts/migrate-pocketbase.mjs export-backup .hearth-migration/household.json .hearth-migration/data.db` and continue with `plan`. Keep the original backup private. The command opens the extracted database read-only and writes the same scoped household export as the online method.

## Verify and switch

For an import, check the preview as each member. Confirm the shared recipes, meal plans, tasks, shopping list, and pantry. Confirm that each user sees their own food logs, workout history, and Hearth events. Hosted sync refreshes open Hearth pages about every 15 seconds.

Set the production origin as the Supabase Site URL and add `https://YOUR-PRODUCTION-HOST/?hearth_auth=*` to the redirect allowlist. Set the verified project's `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in Vercel Production, then set `HEARTH_BACKEND=supabase` and redeploy. Have each user reload and sign in to hosted Hearth. Verify the separately connected Google Calendar in production. For an import, keep the PocketBase backup as a recovery copy. If you need to switch back after people have written new data to Supabase, preserve those new records before changing the production backend flag.

## Local verification

`npm test` covers the hosted client and import script. `npm run test:browser` exercises the hosted browser flow with mocked Supabase responses. To exercise both migrations in an isolated PostgreSQL runtime, run `npm install --no-save --package-lock=false @electric-sql/pglite@0.6.1` followed by `npm run test:supabase`. The test command can also load an existing installation via `HEARTH_PGLITE_MODULE`.
