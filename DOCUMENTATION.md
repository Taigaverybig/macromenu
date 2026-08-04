# MacroMenu — Codebase Guide

A complete walkthrough of how MacroMenu is built, how its features work, and how to run it. This is the reference doc for the project — read top to bottom once, then use the table of contents to jump back in later.

## Table of contents

1. [What MacroMenu is](#1-what-macromenu-is)
2. [Tech stack](#2-tech-stack)
3. [How the app runs (Electron vs. Web/PWA)](#3-how-the-app-runs-electron-vs-webpwa)
4. [Project structure](#4-project-structure)
5. [Data model](#5-data-model)
6. [The three storage modes](#6-the-three-storage-modes)
7. [Feature guides](#7-feature-guides)
8. [Recently added: one-time account setup](#8-recently-added-one-time-account-setup)
9. [Recently added: Groups v2 — roles, slots & join requests](#9-recently-added-groups-v2--roles-slots--join-requests)
10. [Recently added: Coach Mode](#10-recently-added-coach-mode)
11. [Environment variables](#11-environment-variables)
12. [Supabase schema reference](#12-supabase-schema-reference)
13. [Running & building](#13-running--building)

---

## 1. What MacroMenu is

MacroMenu is a recipe manager with built-in macro (protein/carb/fat/calorie) tracking, presented like a fast-food menu. You add recipes with ingredients, the app computes nutrition totals, and you can browse/filter/add-to-tray like ordering food. On top of that it has a personal fitness profile (BMI/TDEE-style calorie & macro targets) and an optional **group mode** so a household or gym-buddy group can share one recipe list in real time.

It ships as three things from one codebase:
- An **Electron desktop app** (Windows portable `.exe`)
- A **Progressive Web App** (installable in a browser, works on phones/tablets)
- The same code also runs as a plain **local network web app** (Electron hosts an Express server on the LAN so a tablet in the kitchen can open `http://<your-ip>:3030`)

## 2. Tech stack

| Layer | Tech |
|---|---|
| UI | React 18 + TypeScript, CSS Modules, Tailwind (utility classes in a few components) |
| Icons | `lucide-react` |
| Desktop shell | Electron 31 |
| Local backend (Electron only) | Express, serving a REST API + static files, backed by `electron-store` (a JSON file in AppData) |
| Cloud backend (optional) | Supabase (Postgres + Auth + Realtime) — powers accounts and Group mode |
| External recipe/nutrition data | USDA FoodData Central (ingredient macro lookup), Spoonacular (recommended recipes) |
| Build | Vite (renderer), `tsc` (Electron main process), `electron-builder` (packaging) |

## 3. How the app runs (Electron vs. Web/PWA)

The renderer code (`src/renderer/src`) is the same regardless of host. It detects its environment at runtime:

```ts
const IS_ELECTRON = /Electron/.test(navigator.userAgent)
```

- **In Electron**: recipes/profiles are read and written through the local Express API (`http://localhost:3030/api/...`), which persists them via `electron-store` to a JSON file in the OS AppData folder. This is what lets a tablet on the same Wi-Fi hit the Electron machine's IP and see the same data.
- **In a browser/PWA** (no Electron host detected): the same hooks fall back to `localStorage`, so the app still works standalone, e.g. hosted on Vercel.

This split lives in [`store/recipes.ts`](src/renderer/src/store/recipes.ts) and [`store/userProfiles.ts`](src/renderer/src/store/userProfiles.ts) — look at `fetchRecipes`/`persistRecipes` for the exact branching.

`src/main/index.ts` is the Electron main process: it starts the Express server *before* opening the window, proxies the USDA and Spoonacular API keys server-side (so they never ship to the browser bundle), and exposes an IPC channel (`pick-image`) for a native "choose a photo" file dialog, bridged to the renderer via `src/preload/index.ts`'s `contextBridge`.

## 4. Project structure

```
macromenu/
├─ src/
│  ├─ main/index.ts            Electron main process + Express API + IPC
│  ├─ preload/index.ts         contextBridge — exposes window.api.pickImage()
│  └─ renderer/src/
│     ├─ App.tsx               Root component: auth gate → group routing → main UI
│     ├─ main.tsx               React entry point
│     ├─ types/index.ts        All shared TypeScript interfaces
│     ├─ components/
│     │  ├─ AuthScreen.tsx      Email/password sign in & sign up (Supabase Auth)
│     │  ├─ SetupProfile.tsx    First-run "Who are you?" name/avatar form
│     │  ├─ ProfileSelect.tsx   Legacy multi-profile picker — no longer wired into App.tsx
│     │  ├─ Profile.tsx         Edit identity + fitness goals (no longer handles groups — see GroupPage)
│     │  ├─ Settings.tsx        Settings modal: edit profile, backup, updates, sign out
│     │  ├─ GroupSelect.tsx     (legacy) create/join/solo picker, superseded by GroupPage.tsx
│     │  ├─ GroupPage.tsx       Full-screen group ("clan") management — see §9
│     │  ├─ GroupChat.tsx       Group-wide chat tab inside GroupPage — see §9
│     │  ├─ MenuCard.tsx        Recipe card (grid view)
│     │  ├─ RecipeDetail.tsx    Full recipe view modal
│     │  ├─ RecipeForm.tsx      Add/edit recipe form, with USDA ingredient search + video link
│     │  ├─ MacroBadge.tsx      Small colored macro pill (used in RecipeDetail)
│     │  ├─ TrayBar.tsx         Bottom "shopping tray" bar (meal planner)
│     │  ├─ SplashScreen.tsx    One-off startup animation (currently unused by App.tsx)
│     │  ├─ DailyLogView.tsx    "My Log" — food diary, log-a-meal flow — see §10
│     │  ├─ CoachDashboard.tsx  Coach's client grid + requests + own code — see §10
│     │  ├─ ClientDetail.tsx    Coach's read-only view of one client's log + messages — see §10
│     │  ├─ MessageThread.tsx   Reusable 1:1 chat UI (coach ↔ client) — see §10
│     │  └─ SendToClientModal.tsx  Coach picks a client to push a recipe to — see §10
│     ├─ lib/
│     │  ├─ macroTargets.ts     Shared BMR/TDEE/macro-target calculator (Profile, Log, Dashboard)
│     │  └─ youtube.ts          Converts a YouTube URL to an embeddable player URL
│     └─ store/                 All data hooks — see §6
│        ├─ supabase.ts         Supabase client singleton (null if env vars missing)
│        ├─ myProfile.ts        Account-based single profile (used by App.tsx today)
│        ├─ profile.ts          Legacy single-ProfileData localStorage hook — unused
│        ├─ userProfiles.ts     Legacy multi-profile hook (device-local) — unused by App.tsx
│        ├─ recipes.ts          Solo-mode recipes (Electron API or localStorage)
│        ├─ groupStore.ts       Group mode: Supabase-backed recipe sync + realtime
│        ├─ groupAdmin.ts       Group mode: membership, roles, join requests — see §9
│        ├─ groupMessages.ts    Group-wide chat (realtime, one thread per group) — see §9
│        ├─ savedRecipes.ts     "Saved" collection (localStorage solo / Supabase group)
│        ├─ recommendedRecipes.ts  Spoonacular-powered recommendations, 7-day cache
│        ├─ coachStore.ts       Coach↔client linking + coach recipe sharing — see §10
│        ├─ foodLog.ts          Daily food-log entries (self or, for a coach, a client's) — see §10
│        └─ coachMessages.ts    1:1 coach↔client messaging — see §10
├─ supabase/
│  ├─ groups_v2.sql             Full schema/RLS/RPC functions for the Groups v2 system — see §9, §12
│  ├─ group_chat.sql            group_messages table + RLS for the Chat tab — see §9, §12
│  └─ coach_mode.sql            Full schema/RLS/RPC functions for Coach Mode — see §10, §12
```

A few files (`ProfileSelect.tsx`, `GroupSelect.tsx`, `profile.ts`, `userProfiles.ts`, `SplashScreen.tsx`) are **not imported by `App.tsx`** — they're earlier iterations of features that were later replaced (multi-profile-per-device → one account-linked profile; a dedicated group-picker screen → group actions eventually landing in `GroupPage.tsx`, see §9). They still compile and are harmless, but if you're looking for "the real thing," `App.tsx`'s import list is the source of truth for what's actually wired up.

## 5. Data model

All shared shapes live in [`types/index.ts`](src/renderer/src/types/index.ts):

- **`Recipe`** — name, description, image, category, servings, `Ingredient[]`, and denormalized macro totals (`totalCalories/Protein/Carbs/Fat`, computed once at save time, not recalculated live). In group mode it also carries `creatorId/creatorName/creatorAvatar` so the UI can show who added it. `videoUrl` is an optional instructional video link (§10).
- **`Ingredient`** — per-ingredient amount/unit/macros, populated either manually or via the USDA search-and-fill in `RecipeForm.tsx`.
- **`UserProfile`** — `id`, `name`, `avatar` (base64 data URI), `profileData` (fitness inputs), `favorites` (recipe IDs), `accountType` (`'normal' | 'coach'`), `coachCode` (shareable link code, only set for coach accounts — §10).
- **`ProfileData`** — the raw inputs to the BMR/TDEE calculator: gender, age, height, current weight/body-fat, goal weight/body-fat, timeframe, activity level.
- **`Group`** — `id`, 6-character `code`, `name`, `description`, `maxMembers` (slot cap, `null` = unlimited), `leaderId`.
- **`GroupMember`** — a `UserProfile` plus `role` (`'leader' | 'co_leader' | 'member'`) and `joinedAt`.
- **`JoinRequest`** — a pending/resolved request to join a group: `groupId`, `userId`, `status`, timestamps, plus denormalized `name`/`avatar` for display.
- **`GroupMessage`** — one message in a group's shared chat thread: `groupId`, `senderId`, `body`, `sentAt`.
- **`MealSlot`** — `'breakfast' | 'lunch' | 'dinner' | 'snack'`.
- **`FoodLogEntry`** — one logged food-diary item: `userId`, `logDate`, `mealSlot`, `name`, macros, `loggedAt` (§10).
- **`CoachLink`** / **`CoachLinkRequest`** — an accepted or pending coach↔client pairing (`coachId`, `clientId`, status, timestamps) (§10).
- **`CoachMessage`** — one 1:1 chat message between a coach and a client: `coachId`, `clientId`, `senderId`, `body`, `sentAt`, `readAt` (§10).

## 6. The three storage modes

MacroMenu can operate in three combinations, chosen automatically based on what's configured and what the user has done:

### A. Solo, no Supabase configured
`VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are empty → `supabase` (in `store/supabase.ts`) is `null`. There's no login step at all — `App.tsx`'s auth gate is skipped, and profile/recipes live purely in `localStorage` (or the Electron `electron-store` file). This is the "one profile per device" mode the `SetupProfile.tsx` comment refers to.

### B. Solo, with a Supabase account
When Supabase env vars are set, `AuthScreen.tsx` gates the app behind email/password sign-in. Once authenticated, [`store/myProfile.ts`](src/renderer/src/store/myProfile.ts) is the profile source of truth:
- The profile is cached in `localStorage` under `macromenu_profile_<authUserId>` for instant offline load.
- It's also mirrored to a Supabase `user_profiles` table row keyed by the Supabase Auth user ID, so signing in on a *different* device loads the same name/avatar/goals automatically — no per-device setup needed.
- Recipes still use the plain solo `recipes.ts` store (Electron API / localStorage) — recipes are **not** account-synced in solo mode, only the profile is.

### C. Group mode
Set once a user creates, or is *accepted into*, a group (a `groups` row + 6-char invite code — see §9, every group requires approval to join). `groupId` (a UUID, or the literal string `'solo'`) is cached in `localStorage['macromenu_group_id']`. In this mode:
- Recipes come from [`groupStore.ts`](src/renderer/src/store/groupStore.ts)'s `useGroupRecipes`, backed by a Supabase `recipes` table, live-synced via Supabase Realtime subscriptions (`postgres_changes`) so every member sees adds/edits/deletes instantly.
- Membership, roles, and requests come from [`groupAdmin.ts`](src/renderer/src/store/groupAdmin.ts)'s `useGroupMembership` — see §9. The user's own identity is still the account profile from `myProfile.ts`; group membership only stores a role, and display info (name/avatar/goals) is looked up live from `user_profiles` — there's no separate group-scoped profile copy to keep in sync anymore.

`App.tsx` picks between `SoloApp` and `GroupApp` purely based on `groupId`, and both ultimately render the same `MainApp` with different data sources plugged in as props — that's why recipe filtering, the tray, favorites, etc. all look and behave identically regardless of mode.

**Coach Mode (§10) is orthogonal to all three of the above.** Whether you're solo or in a group, your account is separately either `'normal'` or `'coach'` (`UserProfile.accountType`), and a normal account can independently be linked to one coach. None of this affects which of A/B/C you're in — the coach-related hooks (`coachStore.ts`, `foodLog.ts`, `coachMessages.ts`) are instantiated directly inside `MainApp` using `activeProfile.id`, not threaded through the Solo/Group routing.

## 7. Feature guides

### Browsing & filtering recipes
The main grid (`MainApp` in `App.tsx`) filters an in-memory `recipePool` by: text search (name/description), category, "dominant macro" (whichever of protein/carbs/fat contributes the most calories, computed by `dominantMacro()`), and favorites-only. In group mode there's an extra "My Recipes vs. Group Recipes" toggle. All of this lives in the "Filters" popup (`showFilters`).

### Adding/editing a recipe
`RecipeForm.tsx` opens as a modal. Ingredients can be typed manually or looked up: typing an ingredient name triggers a debounced call to `/api/food-search` (Electron) which proxies USDA FoodData Central, returning matches you can pick to auto-fill calories/protein/carbs/fat per 100g, which the form then scales by amount. Recipe-level totals are computed once on save and stored on the `Recipe` object (not recalculated on the fly elsewhere). An optional video link (`videoUrl`) can be attached too — see §10.

Recipes you don't own — Spoonacular-recommended ones and ones your coach sent you — never show Edit/Delete (`MenuCard.tsx`/`RecipeDetail.tsx` gate those buttons on `!isRecommended && !isFromCoach`); they can only be viewed and saved.

### The tray (meal planner)
Clicking the `+` on a `MenuCard` adds it to an in-memory `tray` (a `Record<recipeId, quantity>` in `MainApp`'s local state — **not persisted**, resets on reload). `TrayBar.tsx` renders the running list at the bottom of the screen with a running calorie total.

### Saved recipes
Any recipe (including recommended ones) can be bookmarked via `savedRecipes.ts`. In solo mode this is a `localStorage` list; in group mode it's a Supabase `saved_recipes` table with realtime sync, and — since multiple members can save the same recipe — the hook builds a `saversMap` so the UI can show a stack of "who saved this" avatars.

### Recommended recipes
Powered by Spoonacular (`recommendedRecipes.ts`). On first load it fires 9 parallel category/macro searches (breakfast, lunch, dinner, snack, dessert, drink, high-protein, high-carb, high-fat), deduplicates, and caches the combined list in `localStorage` for **7 days** to stay within Spoonacular's free-tier daily point budget. These recipes are tagged `creatorId: '__recommended__'` so the UI shows the MacroMenu logo instead of a user avatar and disables edit/delete on them.

### Profile & macro target calculator
`Profile.tsx` is both the identity editor (name/avatar) and the fitness-goal form. The actual math lives in [`lib/macroTargets.ts`](src/renderer/src/lib/macroTargets.ts)'s `calcMacroTargets()`:
- **BMR** via the Mifflin-St Jeor equation
- **TDEE** = BMR × activity multiplier
- A **daily calorie target** that bridges current → goal weight/body-fat over the chosen timeframe, using ~7700 kcal/kg for fat tissue and ~2500 kcal/kg for lean tissue, floored at 1200 kcal/day
- **Protein** at 2.2 g/kg of lean mass, **fat** at 25% of calories, **carbs** filling the remainder

This used to be duplicated in a `GroupMembers.tsx` modal so every member's targets could be shown at a glance; that modal was retired when the Groups page (§9) took over member management — `GroupPage.tsx`'s Members tab shows names/roles, not macro targets, so each member still checks their own goals via the Profile modal. The calculation itself was extracted to `macroTargets.ts` once Daily Log and the Coach Dashboard (§10) needed the exact same numbers, so there's now exactly one implementation, imported by all three.

### Groups: the "Groups" page
Reachable via the header's Groups button (a `Users` icon, badged with a pending-request count for leaders/co-leaders). Create a group, or request to join one by code and wait for approval — see §9 for the full roles/requests system this replaced the old one-tab "Group Sharing" section with.

### My Log (daily food diary)
Reachable via the header's clipboard icon, `DailyLogView.tsx` is a per-day log of what you actually ate, grouped into Breakfast/Lunch/Dinner/Snack, with date navigation and a running total vs. your `Profile.tsx` macro targets. Logging an entry either picks from your own/coach/saved recipes (macros copied in automatically) or accepts freeform numbers. See §10 — this is the data source the Coach Dashboard reads for a client.

### Coach Dashboard & recipe sharing
Coach accounts (§10) get an extra header button (dumbbell icon, badged with pending link requests) opening `CoachDashboard.tsx`: your shareable coach code, incoming client link requests, and a grid of linked clients showing target-vs-actual-today at a glance. Clicking a client opens `ClientDetail.tsx` — their full daily log (read-only) plus a message thread. From your own recipes, a **Send to Client** button (`MenuCard.tsx`, coach accounts only) opens `SendToClientModal.tsx` to push a snapshot to one linked client; they see it under a **From Coach** filter with a distinguishing badge.

### Settings menu
`Settings.tsx` — reachable via the gear icon in the header — houses: **Edit Profile** (opens the Profile modal — see §8), a **Coach** section for normal accounts (enter a coach's code to request linking, see pending/linked status, unlink — §10), backup/restore (exports/imports recipes + profiles as a JSON file, solo mode's "portable data" story since group data already lives in Supabase), a service-worker update check, and Sign Out. Group management (members, requests, roles, leaving/deleting a group) lives entirely in the Groups page now, not here — see §9.

### Account / Auth
`AuthScreen.tsx` handles Supabase email/password sign-up and sign-in, plus (§10) the Normal/Coach account-type choice at signup. See §8 for the specific bug that used to make sign-up misbehave and how it's fixed now.

## 8. Recently added: one-time account setup

**The problem.** With Supabase accounts enabled, `SetupProfile.tsx` ("Who are you?") is meant to run exactly once per account — after that, your name/avatar/goals should follow you to any device you sign into. In practice it kept reappearing on a second sign-in.

**Root cause.** `AuthScreen.tsx`'s sign-up handler treated the mere presence of `data.user` (returned by `supabase.auth.signUp()`) as proof of being logged in. But if the Supabase project requires email confirmation (the default), `signUp()` returns a `user` object with **no `session`** until the email link is clicked. The app was letting people "in" anyway, they'd fill out `SetupProfile`, and [`myProfile.ts`](src/renderer/src/store/myProfile.ts)'s `save()` function would try to upsert the profile to the `user_profiles` table — which silently failed (no `.catch`/error handling anywhere), because Postgres Row-Level-Security policies keyed on `auth.uid()` reject writes from a client with no real access token. The profile only ever existed in that browser's `localStorage`. The next time the person actually authenticated (a real session, possibly on another device or after clearing storage), Supabase had no row for them, so `SetupProfile` showed up again.

**The fix** (three changes, all still in place):
1. **`AuthScreen.tsx`** now only calls `onSignedIn()` when `data.session` is actually present. On sign-up without a session, it shows *"Account created — check your email to confirm it, then sign in"* instead of faking a logged-in state.
2. **`myProfile.ts`**'s `save()` now logs any Supabase upsert error instead of swallowing it, and the profile-fetch effect self-heals: if Supabase has no row for the account but this device already has a cached profile (a leftover from before this fix, or a network blip), it re-pushes that cached profile to Supabase automatically instead of prompting `SetupProfile` again.
3. **Settings → "Edit Profile"** is a new entry point (`Settings.tsx`, wired in `App.tsx`) that opens the existing `Profile.tsx` modal, so name/avatar/goals can always be changed later without ever re-triggering the first-run screen. `SetupProfile.tsx` itself is unchanged — it already required a non-empty name before "Get Started" would submit, so the mandatory first-fill-in behavior was already correct.

**Net result:** "Who are you?" now shows once per real account, ever. Editing your identity afterward happens through Settings → Edit Profile.

## 9. Recently added: Groups v2 — roles, slots & join requests

**The ask.** Upgrade Group mode from "everyone who has the code is an equal member" into a Clash-Royale-clan-style system: a dedicated full-page Groups screen, private groups that require the leader's (or a co-leader's) approval to join, an optional member slot cap, and roles — leader (creator), co-leader (promoted by the leader), member.

**Why the old `profiles` table had to go.** The original group-membership table used the account's own id as its primary key. That meant a user could only ever have *one* row in `profiles` at a time — joining a second group silently overwrote the first group's row. Harmless when every member was equal, but incompatible with real per-group roles. It's been dropped and replaced by `group_members` (one row per `(group, user)`, carrying a `role`), joined against the existing `user_profiles` table for display info, so there's no group-scoped copy of name/avatar/goals to keep in sync anymore.

**How join requests work.** There's no "public, instant-join" tier — every group requires the invite code *and* approval. `request_to_join_group` (a Postgres function) resolves the code to a group and inserts a `group_join_requests` row; a leader/co-leader calls `accept_join_request` or `decline_join_request`. Accepting checks the slot cap and inserts the `group_members` row atomically, so two simultaneous accepts can't overfill a capped group.

**Why privileged actions are Postgres functions, not client table writes.** `groups`/`group_members`/`group_join_requests` have almost no direct insert/update RLS policies — accept/decline, promote/demote, kick, transfer leadership, edit settings, and delete all go through `security definer` functions (see [`supabase/groups_v2.sql`](supabase/groups_v2.sql)) that check the caller's role via `group_members` before acting. A client-side "only show the button if you're the leader" check is just UI — the database is what actually enforces it here.

**What changed in code:**
- [`store/groupAdmin.ts`](src/renderer/src/store/groupAdmin.ts) — `useGroupMembership(groupId, authUserId)` loads the current group, its members (with roles), pending requests (if you're an admin), and your own outstanding requests (for the "no group yet" view); all three stay live via realtime subscriptions on `group_members`/`group_join_requests`. Every mutation (`createGroup`, `requestToJoin`, `acceptRequest`, `promote`, `kick`, `transferLeadership`, `updateSettings`, `deleteGroup`, `leaveGroup`, …) is a thin `supabase.rpc(...)` wrapper.
- [`components/GroupPage.tsx`](src/renderer/src/components/GroupPage.tsx) — the full-screen page itself, opened from the new Groups button in the header (badged with a pending-request count when you're an admin). Two states: a landing view (create/join + your request status) when you're not in a group, and Overview/Members/Requests/Chat/Settings tabs when you are, with buttons conditionally rendered based on your role.
- [`components/GroupChat.tsx`](src/renderer/src/components/GroupChat.tsx) + [`store/groupMessages.ts`](src/renderer/src/store/groupMessages.ts) — the Chat tab: one shared realtime thread all members of a group post to (not the 1:1 coach/client `MessageThread.tsx` — a separate, later addition once groups themselves needed a way for members to talk directly). New messages are appended from the realtime payload instead of re-fetching the whole thread. Schema in [`supabase/group_chat.sql`](supabase/group_chat.sql), which reuses the `is_group_member()` helper added for the RLS-recursion fix below rather than re-deriving membership itself.
- `groupStore.ts` was trimmed down to just `useGroupRecipes` — recipe sync didn't change.
- `Profile.tsx`'s old "Group Sharing" tab and `Settings.tsx`'s old "Group" section (View Members / Copy Code / Leave Group) were removed — all superseded by the Groups page.
- The old `GroupMembers.tsx` modal was deleted; its "member + their macro targets" view didn't carry over role information, so the Members tab in `GroupPage.tsx` replaces it with names/roles instead.

**Setup required:** run [`supabase/groups_v2.sql`](supabase/groups_v2.sql) once in the Supabase SQL editor before using Group mode again — it drops the old `profiles` table and creates everything Groups v2 needs. See §12 for what it contains.

## 10. Recently added: Coach Mode

**The ask.** A second account type — Coach — that can link to multiple clients (mirroring the code+approval pairing pattern from Groups v2, §9, but for a directional 1-coach-to-many relationship instead of a peer group), see each client's real daily macro intake, push their own recipes directly to a client, and message a linked client 1:1.

**The prerequisite nothing else provided: a real food diary.** Before this, MacroMenu had no concept of "what did I actually eat" — the tray is meal-planning scratch state that resets on reload. "Target vs. actual today" and a "detailed daily log" are meaningless without genuine logged data, so this shipped a full log-a-meal flow (`DailyLogView.tsx` / `store/foodLog.ts`) as the foundation everything else reads from — including for solo/normal accounts with no coach at all, since it's just a useful feature on its own.

**Account type is chosen once, at signup.** `AuthScreen.tsx` shows a Normal/Coach picker only in signup mode (§8's account creation flow is otherwise unchanged) and stashes the choice in `localStorage['macromenu_pending_account_type']`; `myProfile.ts`'s `createProfile()` reads and clears it when the profile row is actually created, generating a 6-char shareable `coach_code` (same shape as a group invite code) if the choice was `'coach'`. There's currently no way to change account type after signup.

**Linking mirrors Groups' request/approve pattern, not its role system.** A client calls `request_coach_link(code)`; the coach accepts or declines via `accept_coach_link`/`decline_coach_link`. Unlike Groups there are no roles or slot limits here — a coach either has a client linked or doesn't — so `coach_links`/`coach_link_requests` (see `supabase/coach_mode.sql`) are much simpler tables than `group_members`/`group_join_requests`. Either party can unlink directly (a plain RLS-checked delete, no RPC needed — unlinking isn't a privileged action the way accepting a request is).

**Why food logs and shared recipes don't need RPC functions.** Groups v2 needed `security definer` functions for actions like accepting a join request, because those checks span *other people's* rows (verifying the caller's role before letting them act on someone else's data). Logging a meal or sending a recipe is simpler: "insert a row you're allowed to insert" is exactly what RLS `with check` clauses are for — `own_food_log` lets you touch only your own `user_id`, `coach_sends_to_own_client` checks a `coach_links` row exists before allowing the insert. The one exception is reading: `coach_reads_client_food_log` is a second, additive `select` policy that lets a coach read (never write) a linked client's log.

**Recipe sharing is a snapshot, not a live link.** `sendRecipeToClient()` (`store/coachStore.ts`) copies the full `Recipe` object into a `coach_shared_recipes.recipe_data` jsonb column, stamping `creatorId: '__coach__'` plus the coach's name/avatar first — the same "denormalize at write time" approach `saved_recipes.recipe_data` already used. That means it works regardless of whether the coach's own recipe lives in local storage (solo mode) or Supabase (group mode), and editing the coach's original afterward doesn't retroactively change copies already sent. Received recipes show up client-side via `useCoachRecipes()` under a new **From Coach** filter (`RecipeSource` gained a `'coach'` value alongside `'my' | 'recommended' | 'saved'`), tagged with a `Dumbbell` badge exactly like `'__recommended__'` recipes get the app-logo badge — and, like recommended recipes, they can be saved but never edited/deleted by the recipient (`MenuCard.tsx`/`RecipeDetail.tsx` check `!isRecommended && !isFromCoach` before showing those buttons).

**What changed in code:**
- [`store/coachStore.ts`](src/renderer/src/store/coachStore.ts) — `useCoachLink` (client side: my coach + my requests), `useCoachClients` (coach side: linked clients + pending requests, plus a `lastActiveAt` per client derived from their most recent `food_logs` row), `useCoachRecipes` (client side: recipes sent to me), and `sendRecipeToClient()`.
- [`store/foodLog.ts`](src/renderer/src/store/foodLog.ts) — `useFoodLog(userId, date)`, deliberately generic: the coach dashboard calls it with a client's id, everyone else calls it with their own. RLS decides what's actually returned either way.
- [`store/coachMessages.ts`](src/renderer/src/store/coachMessages.ts) — `useCoachMessages(coachId, clientId, myUserId)`, realtime message list + send + mark-read.
- [`components/DailyLogView.tsx`](src/renderer/src/components/DailyLogView.tsx), [`CoachDashboard.tsx`](src/renderer/src/components/CoachDashboard.tsx) + [`ClientDetail.tsx`](src/renderer/src/components/ClientDetail.tsx), [`MessageThread.tsx`](src/renderer/src/components/MessageThread.tsx) (reused by both sides), [`SendToClientModal.tsx`](src/renderer/src/components/SendToClientModal.tsx) — see §7's feature-guide entries for what each does.
- [`lib/macroTargets.ts`](src/renderer/src/lib/macroTargets.ts) — `Profile.tsx`'s calculator, extracted so Daily Log and the Coach Dashboard read identical numbers instead of a third copy-paste. [`lib/youtube.ts`](src/renderer/src/lib/youtube.ts) — turns a YouTube watch/share URL into an embeddable one; non-YouTube video links fall back to a plain outbound link since arbitrary sites usually block iframe embedding.
- `RecipeForm.tsx`/`RecipeDetail.tsx` gained the optional `videoUrl` field and its playback UI; `groupStore.ts` was updated to round-trip `video_url` for group-mode recipes (solo-mode and coach-shared recipes needed no changes — they already serialize the whole `Recipe` object, so a new optional field just comes along for free).
- `Settings.tsx` gained a "Coach" section (normal accounts only) for entering a coach's code / seeing link status / unlinking.

**Setup required:** run [`supabase/coach_mode.sql`](supabase/coach_mode.sql) once in the Supabase SQL editor (after `groups_v2.sql`) before using any of this. See §12.

## 11. Environment variables

Copy `.env.example` to `.env` (see [`.env.example`](.env.example)):

| Variable | Used by | Purpose |
|---|---|---|
| `USDA_KEY` / `VITE_USDA_KEY` | Electron proxy / web build | Ingredient macro lookup in `RecipeForm.tsx` |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | `store/supabase.ts` | Enables accounts + Group mode. Leave blank to run fully offline/local — the whole auth layer (§6-A) is skipped |
| `SPOONACULAR_KEY` / `VITE_SPOONACULAR_KEY` | Electron proxy / web build | Recommended recipes |

`VITE_*` variants are the browser-bundled copies (used when building for the web/PWA, since Vite only exposes `VITE_`-prefixed vars to client code); the non-prefixed ones are read server-side by the Electron main process so the key never ships in the bundle.

## 12. Supabase schema reference

Only needed if you're wiring up Supabase. Four groups of tables:

**Account tables** (§6-B, solo mode with login) — inferred from the columns `myProfile.ts` reads/writes; the important part is the RLS policy being keyed to `auth.uid()`, which is exactly what §8's bug hinges on. `coach_mode.sql` (below) later adds `account_type` and `coach_code` columns to this same table:

```sql
create table public.user_profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  name          text not null default '',
  avatar        text,
  profile_data  jsonb,
  favorites     text[] default '{}',
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

alter table public.user_profiles enable row level security;

create policy "select_own_profile" on public.user_profiles
  for select using (auth.uid() = id);
create policy "upsert_own_profile" on public.user_profiles
  for insert with check (auth.uid() = id);
create policy "update_own_profile" on public.user_profiles
  for update using (auth.uid() = id);
```

**Group membership/recipe tables** (§6-C, §9) — the original `groups`/`recipes` tables (from `groupStore.ts`'s original schema, since replaced) plus everything Groups v2 needs are all defined in [`supabase/groups_v2.sql`](supabase/groups_v2.sql), which **is** checked into the repo — run it once in the Supabase SQL editor. It:
- Drops the old flat `profiles` table.
- Adds `leader_id`/`description`/`max_members` columns to `groups`.
- Creates `group_members` (one row per `(group, user)`, with a `role`) and `group_join_requests` (the pending-approval queue).
- Locks `groups`/`group_members`/`group_join_requests`/`recipes` down with RLS policies keyed on actual group membership (`auth.uid()` via `group_members`), replacing the old fully-open `using (true)` policies.
- Defines every RPC function referenced by `groupAdmin.ts` (`create_group`, `request_to_join_group`, `accept_join_request`, `kick_member`, `transfer_leadership`, …) as `security definer`, and enables realtime on `group_members`/`group_join_requests`.

**Coach Mode tables** (§10) — also checked into the repo, in [`supabase/coach_mode.sql`](supabase/coach_mode.sql); run it once, after `groups_v2.sql`. It:
- Adds `account_type`/`coach_code` to `user_profiles`, plus a `select` policy letting a coach and their linked clients read (never write) each other's basic profile.
- Creates `coach_links` and `coach_link_requests` (mirroring `group_members`/`group_join_requests`'s shape, but with no roles or slots), `food_logs` (the daily diary — RLS lets you touch only your own rows, plus a second `select` policy letting a coach read a linked client's), `coach_shared_recipes` (a coach pushing a recipe snapshot to one client), and `coach_messages` (1:1 chat, insert-gated on an active `coach_links` row existing).
- Defines the four link-request RPC functions (`request_coach_link`, `accept_coach_link`, `decline_coach_link`, `cancel_coach_link_request`) as `security definer`; everything else (logging a meal, sending a recipe, messaging, unlinking) is a plain RLS-checked table operation — see §10 for why those didn't need RPCs the way Groups' did.
- Adds a `video_url` column to `recipes` (group-mode recipe video links) and enables realtime on `coach_link_requests`/`coach_links`/`food_logs`/`coach_shared_recipes`/`coach_messages`.

**`saved_recipes` table** (used by `savedRecipes.ts`) — inferred from the columns the code reads/writes, not checked in as a migration:

```sql
create table public.saved_recipes (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid not null,
  profile_name   text not null default '',
  profile_avatar text,
  group_id       uuid references public.groups(id) on delete cascade,
  recipe_id      text not null,
  recipe_data    jsonb not null,
  saved_at       timestamptz default now()
);

alter table public.saved_recipes enable row level security;
create policy "open_saved_recipes" on public.saved_recipes for all using (true) with check (true);
alter publication supabase_realtime add table public.saved_recipes;
```

> The `saved_recipes`/`user_profiles` definitions above aren't checked into the repo as migration files — they're reconstructed here from what the code reads and writes, so treat them as a starting point and adjust to whatever you actually provisioned in your Supabase dashboard. `groups_v2.sql` and `coach_mode.sql` are the two schema files that *are* authoritative and versioned.

## 13. Running & building

```bash
npm install

# Desktop dev (Vite dev server + Electron, hot reload)
npm run dev

# Production build (renderer + Electron main process)
npm run build

# Build then launch the packaged Electron app
npm start

# Build a portable Windows .exe (electron-builder)
npm run pack

# Build just the web/PWA bundle (e.g. for Vercel)
npm run build:web
```
