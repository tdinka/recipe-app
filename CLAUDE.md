# Family Recipe Box

Self-hosted household recipe app: recipe management, weekly meal planning, and grocery lists, in a private household-based environment with optional public sharing.

## About the owner
- Tsega (he/him) is an experienced builder; keep explanations short. Explain what you're doing in plain language, keep steps concrete and sequential, and say clearly when Tsega needs to do something himself (e.g. in GitHub Desktop or on Railway).

## Stack
- Next.js 14 (App Router, TypeScript) + Tailwind CSS
- PostgreSQL on Railway, managed with Prisma
- Auth: NextAuth (credentials provider), household-based with invite codes. Sign-in is a 6-digit one-time code sent by email (no passwords, Dec 2026): `src/lib/login-code.ts` holds the rules, `src/lib/email.ts` sends through Resend (`RESEND_API_KEY`, optional `EMAIL_FROM`). Without the key, local dev prints the code in the terminal; production cannot sign anyone in. `User.passwordHash` is unused and kept only for rollback
- Anthropic API for recipe import (vision + text extraction), model `claude-sonnet-5`
- Unsplash API for recipe photos (attribution fields are required)
- Hosting: Railway, live at https://recipes.tsegadinka.com (main address since Dec 2026; `NEXTAUTH_URL` points here). The original recipe-app-production-3766.up.railway.app still works. DNS for tsegadinka.com is at Squarespace Domains (CNAME `recipes` + TXT `_railway-verify.recipes`)
- Repo: GitHub `recipe-app`; local folder `~/Projects/recipe-app`

## Shipped features
- Recipe import: URL (schema.org JSON-LD, microdata, plain-text fallbacks), screenshot/photo via vision, and paste-text path for sites that block fetches (Allrecipes, NYT Cooking)
- Categorization, tagging, search; category/tag parsing handles comma-joined strings
- Weekly meal plan calendar
- Grocery list with ingredient aggregation and serving scaling (½×, 1×, 2×; 3× removed Dec 2026 to keep it simple)
- Metric / US switch on the recipe page ("As written", "Metric", "US" chips under Ingredients; `src/lib/units.ts`): display only, remembered per device in `localStorage`, nothing saved changes. Weights stay weights (grams <-> ounces, never grams -> cups; Tsega owns a kitchen scale), volumes convert (ml <-> cups/tbsp/tsp, in-between amounts as "3/4 cup + 1 1/2 tbsp"), ranges like "60-80 ml" convert and scale too. The one density-based exception runs the other way: in Metric, cups/tablespoons of a short list of baking staples (flours, sugars, butter, honey, cocoa, oats, rice; `CUP_GRAMS` in `units.ts`) show as "about 60 g", spoon measures are left alone, and oven temperatures in the steps convert too. Also applies in cook mode. The ingredient reader understands amounts written without a space ("120g flour"); recipes saved before that are re-read on display (`reparsed`)
- Captions that list ingredients with no dish name or steps still import (the reader names the dish; "Untitled recipe" as a last resort)
- Public read-only sharing via tokenized links: `/share/[token]`, `/share/[token]/[recipeId]`
- Image proxy route `/api/image-proxy` (fixes cross-origin image blocking). It is outside the login wall and checks for itself: signed-out visitors only get pictures of recipes in a household with sharing on (so share links show pictures)
- Settings page: household name, invite code, share-link toggle
- Backfill routes for cooking times and messy category data
- Mobile: bottom tab bar (Today, Recipes, + Add, Plan, Groceries; Settings is the gear in the header), home-screen install (Recipe Box + family Groceries list link)
- Today page (`/today`, the home screen): tonight's dinner from the meal plan, the week at a glance, favorites, recently added
- Cook mode (`src/components/CookMode.tsx`): full-screen, one step at a time, tap-to-start timers found in the step text, keeps the screen on
- AI: "What can I make?" ideas, 👍/👎 ratings, favorites filter
- Grocery import from a text or screenshot ("Add from a text or screenshot" on the list): `src/lib/grocery-import.ts` reads items, quantities and stores with Claude, `GroceryImport.tsx` shows them for review before anything is added
- "I'm out" ingredient swaps (recipe page): each ingredient has an "I'm out" button; `src/lib/substitutions.ts` asks Claude for up to 3 replacements that fit that recipe (strict tool use, or the reply sometimes arrives malformed), `IngredientSwap.tsx` is the picker. The chosen swap is a temporary overlay saved on the recipe row (`Recipe.swapsJson` + `swapsSavedAt`, rules in `src/lib/recipe-swaps.ts`, saved through `/api/recipes/[id]/swaps`), so it follows the household across devices and is ignored after 24 hours: it shows in the ingredient list, on the steps that use it, and in cook mode, and is cleared by "Done cooking", "Back to original now", or Undo. The saved recipe is never changed
- Public demo (`/demo`, "Try the demo" on the login page): one click signs anyone in to the "Demo Kitchen" household, no password. `src/lib/demo.ts` holds all of it. A hidden "Demo template" household stores a snapshot of Tsega's content (taken with the "Public demo" card in Settings, which only Tsega's household sees); Demo Kitchen is wiped and re-copied from it once a day (Pacific time) and after each deploy, triggered by the first demo visit or the grocery-alerts cron. Meal plan dates slide forward by whole weeks so the demo always has a current week. AI features in the demo share a limit of 20 uses a day (`DEMO_AI_DAILY_LIMIT`, counted in memory)
- Design system (Nov 2026 redesign): shared classes in `globals.css` (`.btn-primary` is the one main action per screen, `.btn-secondary`, `.chip`/`.chip-on`, `.card`, `.sheet`, `.page-title`). Brick = actions, ink = selected, forest = checked/done

## In progress: family grocery list tool
- Shared by web link, anyone in the family can add items; very simple UX
- Items auto-sorted by grocery section, with quantities; default store Vons, alternates Trader Joe's, Costco, Amazon
- Check off while shopping; purchased items go straight to an archive for easy re-add
- One always-on running list; shared secret link, no login; no prices in v1; in-store view filtered by store, then section; live sync within a few seconds
- Recipe/meal-plan ingredients added manually (only what isn't already in the pantry/fridge)
- Phone push notifications (home-screen app) to Tsega only when items are added

## iPhone app (share menu)
- `ios-share-test/` is the native iPhone app "Recipe Box" (began as a throwaway share-menu test in Dec 2026; the folder and Xcode project keep their old names). It is separate from the website and is not deployed by Railway. Since Dec 13, 2026 it is the whole of Recipe Box in one app: `App/Browser.swift` shows the website full screen in a web view that keeps the sign-in (the normal emailed 6-digit code), opens links to other sites in Safari, and shows the site's confirm/alert pop-ups (a web view shows none unless the app does it, so "Delete recipe?" would silently do nothing without this). Phone alerts for the grocery list are not built in the app (Tsega: hold off, Dec 13, 2026); web push does not work inside a web view.
- Instagram import, two ways, both using `Shared/PostReader.swift`, which reads the post's caption on the phone itself because Instagram refuses the website's server and a plain fetch returns no caption: (1) the share menu ("Recipe Box" in Instagram's share sheet, `ShareExt/`) reads the post and opens the app with a `recipebox://add?sharedUrl=…&sharedText=…&sharedImage=…` link, which the app turns into the site's `/recipes/new?…` page; (2) pasting an Instagram or TikTok link into Add a recipe inside the app: the page (`askAppToReadPost` in `src/app/recipes/new/page.tsx`) sends `{type: "readPost", url}` to the app through `window.webkit.messageHandlers.recipeBox`, the app reads the post and reloads the page with the same `shared…` parameters. In a normal browser that bridge does not exist and the old "can't be imported directly" message shows. TikTok is untested.
- The post's picture is sent as `sharedImage` and becomes the recipe's image; it comes from Instagram's embed view (`/p/<code>/embed/captioned/`), because the cover in the page tags is small and has a play button drawn on it. Many posts have no embed view (it says the post is unavailable); for those the app uses a clean but small 240px square found on the post's page, and only falls back to the play-button cover if that is missing too.
- Bundle IDs: `com.tsegadinka.recipebox` and `com.tsegadinka.recipebox.share`, on Tsega's paid Apple Developer team `DPPSVQQSMZ` (enrolled as an individual on Dec 13, 2026; the former free Personal Team kept the same Team ID). Xcode's own windows can keep calling it "Personal Team" and refuse to upload until Xcode is restarted or the account is signed in again; `xcodebuild` on the command line is not affected.
- App Store Connect: the app entry is named "Tsega's Recipe Box" ("Recipe Box" was taken; the phone still shows "Recipe Box"), SKU `recipebox-ios`, Apple ID 6846822639. TestFlight has an internal group "Family" with automatic distribution and Tsega as the only tester. It is not on the App Store and has not been through App Review.
- Two Apple IDs: the developer account (Xcode, App Store Connect) is one Apple ID and Tsega's iPhone (App Store, TestFlight) uses another, which is why the first TestFlight invitation never showed on the phone. To put TestFlight on the phone, the phone's Apple ID must first be invited as an App Store Connect user and accept (the invitation email never reached that address when tried on Dec 13, 2026); only then can it be added under TestFlight > Family > Testers. On Dec 13, 2026 uploads also started failing with "App Store Connect access for DPPSVQQSMZ is required": the developer Apple ID needs signing in again in Xcode > Settings > Accounts (Tsega does this). The only build on TestFlight is the first, sharing-only one.
- Release: `ios-share-test/release.sh DPPSVQQSMZ` archives and uploads a new build to TestFlight; the Family group gets it automatically. TestFlight builds expire after 90 days: the first build was uploaded Dec 13, 2026, so upload a fresh one before about Mar 10, 2027. App Store Connect's sign-in does not load in Claude's built-in browser; use Claude in Chrome, where Tsega is signed in.
- On Tsega's iPhone: installed directly from the Mac on Dec 13, 2026 with a development build signed by the paid team (`xcodebuild ... -configuration Release -destination 'id=<phone id>' -allowProvisioningUpdates build`, then `xcrun devicectl device install app`). That copy works until Dec 13, 2027. The one-app version (website inside the app) was installed this way later the same day; Tsega confirmed that evening that the share menu in Instagram opened the app and the import worked. Both App Store Connect invitations (the phone's Apple ID and Tsega's Gmail) were deleted later on Dec 13, 2026 at Tsega's request, so the developer Apple ID is the only user again. The TestFlight invitation email never arrived at Tsega's Apple ID address, so TestFlight is set up but unused; it only matters for updates away from the Mac or for other family members.
- The app icon is the website's own icon at 1024px (`/app-icon/box/1024`), saved in `App/Assets.xcassets`.
- The site address is the `RECIPE_BOX_ORIGIN` build setting (live site by default; pass `RECIPE_BOX_ORIGIN=http://localhost:3000` to `xcodebuild` to test against the local preview). Tested in the iPhone 18 Pro simulator against the local preview (demo sign-in, sign-in kept after a restart, pasting an Instagram link in Add a recipe). Tsega confirmed on Dec 13, 2026 that sharing from inside the Instagram app worked on his iPhone with the earlier version that opened Safari; the share menu opening the app itself was confirmed on the phone later that day.

## Backlog (not now)
- Instagram recipes that are only spoken in the video: the share-menu import reads the written caption only. Picking up spoken recipes would mean transcribing the video's audio, with its own running cost. Tsega set this aside on Dec 10, 2026 as not important for now.

## Workflow
- Git: Claude commits and pushes every finished change to `main` (Tsega asked for this on Dec 9, 2026; before that Tsega did it in GitHub Desktop). Only push work that has been tested, fetch first in case another session pushed, and afterwards say in plain language what went live.
- Deploy: pushing to `main` on GitHub deploys automatically on Railway (takes a few minutes; confirmed Oct 2026). Check the recipe-app service's Deployments list (Railway project "vivacious-gratitude") for "Deployment successful". Environment variable changes on Railway still need "Apply changes".
- One-time data migrations are built as API backfill routes with a matching Settings UI card, following the existing batched pattern.

## Gotchas (important)
- Use `prisma db push`. NEVER `prisma migrate dev`: the DB was set up with db push, and migrate dev will try to reset it.
- Adding a non-nullable column to a table with rows: (1) add as nullable, (2) backfill via `prisma db execute --file`, (3) make required and push again.
- Back up `.env` and any local database files before doing file-management work; they've been lost before.
- Double-check Railway env var names exactly (a `NETAUTH_SECRET` typo once caused silent failures).
- Auth middleware covers routes broadly; new public routes (like `/share`) must be excluded from the NextAuth middleware matcher or they hit a login wall.
- Demo safety: any new route that calls Claude must check `demoAiBlocked(householdId)` first, and anything that alerts, emails or joins households must exclude the demo (`isDemoHousehold` / `isDemoOrTemplate`). The demo's ids are fixed (`demo-household`, `demo-template`), so no schema change was needed.
- Instagram picture links stop working after about 5 days. When a recipe is saved with one, `src/lib/stored-image.ts` keeps a copy in the `StoredImage` table (keyed by a fingerprint of the link; `Recipe.imageUrl` still holds the original link) and `/api/image-proxy` serves the copy. Not done for the demo household. Any new place that shows recipe images must go through `proxiedImageUrl`.
- Push subscriptions belong to a household (`PushSubscription.householdId`): send alerts with `sendPushToHousehold` in `src/lib/push.ts`, never to every saved phone. The grocery-alerts cron sends one alert per household.
- Next.js 14.2.x: `useSearchParams` + `Suspense` + `force-dynamic` in a Server Component causes a stack overflow. Workaround: parse `window.location.search` directly.
- `export const dynamic = "force-dynamic"` is silently ignored in Client Components.
