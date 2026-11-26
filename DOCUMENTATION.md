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
13. [Recently added: log delete fix, yearly calendar, coach recipe invites in chat](#13-recently-added-log-delete-fix-yearly-calendar-coach-recipe-invites-in-chat)
14. [Recently added: WhatsApp-style chat dates & suggesting recipes in group chat](#14-recently-added-whatsapp-style-chat-dates--suggesting-recipes-in-group-chat)
15. [Recently added: security audit fixes](#15-recently-added-security-audit-fixes)
16. [Running & building](#16-running--building)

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

`src/main/index.ts` is the Electron main process: it starts the Express server *before* opening the window, proxies the USDA and Spoonacular API keys server-side (so they never ship to the browser bundle), and exposes an IPC channel (`pick-image`) for a native "choose a photo" file dialog, bridged to the renderer via `src/preload/index.ts`'s `contextBridge`. It binds to `127.0.0.1` by default (LAN access is an explicit opt-in — see §15) and rate-limits its own API routes.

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
│     │  ├─ GroupChat.tsx       Group-wide chat tab inside GroupPage, incl. recipe suggestions — see §9, §14
│     │  ├─ MenuCard.tsx        Recipe card (grid view)
│     │  ├─ RecipeDetail.tsx    Full recipe view modal
│     │  ├─ RecipeForm.tsx      Add/edit recipe form, with USDA ingredient search + video link
│     │  ├─ MacroBadge.tsx      Small colored macro pill (used in RecipeDetail)
│     │  ├─ TrayBar.tsx         Bottom "shopping tray" bar (meal planner)
│     │  ├─ SplashScreen.tsx    One-off startup animation (currently unused by App.tsx)
│     │  ├─ DailyLogView.tsx    "My Log" — food diary, log-a-meal flow — see §10
│     │  ├─ LogCalendar.tsx     Yearly GitHub-style activity heatmap for the log — see §13
│     │  ├─ CoachDashboard.tsx  Coach's client grid + requests + own code — see §10
│     │  ├─ ClientDetail.tsx    Coach's read-only view of one client's log + messages — see §10
│     │  ├─ MessageThread.tsx   Reusable 1:1 chat UI (coach ↔ client), incl. recipe invites — see §10, §13
│     │  └─ SendToClientModal.tsx  Coach picks a client to push a recipe to — see §10
│     ├─ lib/
│     │  ├─ macroTargets.ts     Shared BMR/TDEE/macro-target calculator (Profile, Log, Dashboard)
│     │  ├─ logStatus.ts        Per-day gray/green/yellow status for the log calendar — see §13
│     │  ├─ chatDates.ts        WhatsApp-style "Today"/"Yesterday"/date chat separators — see §14
│     │  ├─ duration.ts         Formats minutes as "35 min" / "1 hr 15 min" (recipe total time)
│     │  └─ youtube.ts          Converts a YouTube URL to an embeddable player URL
│     └─ store/                 All data hooks — see §6
│        ├─ supabase.ts         Supabase client singleton (null if env vars missing)
│        ├─ myProfile.ts        Account-based single profile (used by App.tsx today)
│        ├─ profile.ts          Legacy single-ProfileData localStorage hook — unused
│        ├─ userProfiles.ts     Legacy multi-profile hook (device-local) — unused by App.tsx
│        ├─ recipes.ts          Solo-mode recipes (Electron API or localStorage)
│        ├─ groupStore.ts       Group mode: Supabase-backed recipe sync + realtime
│        ├─ groupAdmin.ts       Group mode: membership, roles, join requests — see §9
│        ├─ groupMessages.ts    Group-wide chat, incl. recipe suggestions — see §9, §14
│        ├─ savedRecipes.ts     "Saved" collection (localStorage solo / Supabase group)
│        ├─ recommendedRecipes.ts  Spoonacular-powered recommendations, 7-day cache
│        ├─ coachStore.ts       Coach↔client linking + coach recipe sharing — see §10
│        ├─ foodLog.ts          Daily food-log entries (self or, for a coach, a client's) — see §10
│        └─ coachMessages.ts    1:1 coach↔client messaging — see §10
├─ supabase/
│  ├─ groups_v2.sql             Full schema/RLS/RPC functions for the Groups v2 system — see §9, §12
│  ├─ group_chat.sql            group_messages table + RLS for the Chat tab — see §9, §12
│  ├─ coach_mode.sql            Full schema/RLS/RPC functions for Coach Mode — see §10, §12
│  ├─ recipe_time.sql           Adds recipes.total_time_minutes — see §7, §12
│  ├─ saved_recipes.sql         saved_recipes table + real (no longer wide-open) RLS — see §15, §12
│  └─ security_hardening.sql    Closes 3 RLS gaps + adds abuse/size bounds — see §15, §12
├─ api/                         Vercel serverless functions (web build only) — see §15
│  ├─ food-search.ts            USDA proxy, mirrors main/index.ts's /api/food-search
│  └─ spoonacular-search.ts     Spoonacular proxy, mirrors main/index.ts's /api/spoonacular-search
```

A few files (`ProfileSelect.tsx`, `GroupSelect.tsx`, `profile.ts`, `userProfiles.ts`, `SplashScreen.tsx`) are **not imported by `App.tsx`** — they're earlier iterations of features that were later replaced (multi-profile-per-device → one account-linked profile; a dedicated group-picker screen → group actions eventually landing in `GroupPage.tsx`, see §9). They still compile and are harmless, but if you're looking for "the real thing," `App.tsx`'s import list is the source of truth for what's actually wired up.

## 5. Data model

All shared shapes live in [`types/index.ts`](src/renderer/src/types/index.ts):

- **`Recipe`** — name, description, image, category, servings, `Ingredient[]`, and denormalized macro totals (`totalCalories/Protein/Carbs/Fat`, computed once at save time, not recalculated live). In group mode it also carries `creatorId/creatorName/creatorAvatar` so the UI can show who added it. `videoUrl` is an optional instructional video link (§10). `totalTimeMinutes` is an optional estimated total time to make the dish (prep + cook), formatted via [`lib/duration.ts`](src/renderer/src/lib/duration.ts).
- **`Ingredient`** — per-ingredient amount/unit/macros, populated either manually or via the USDA search-and-fill in `RecipeForm.tsx`.
- **`UserProfile`** — `id`, `name`, `avatar` (base64 data URI), `profileData` (fitness inputs), `favorites` (recipe IDs), `accountType` (`'normal' | 'coach' | 'admin'`), `coachCode` (shareable link code, set for `'coach'` and `'admin'` accounts — §10).
- **`ProfileData`** — the raw inputs to the BMR/TDEE calculator: gender, age, height, current weight/body-fat, goal weight/body-fat, timeframe, activity level.
- **`Group`** — `id`, 6-character `code`, `name`, `description`, `maxMembers` (slot cap, `null` = unlimited), `leaderId`.
- **`GroupMember`** — a `UserProfile` plus `role` (`'leader' | 'co_leader' | 'member'`) and `joinedAt`.
- **`JoinRequest`** — a pending/resolved request to join a group: `groupId`, `userId`, `status`, timestamps, plus denormalized `name`/`avatar` for display.
- **`GroupMessage`** — one message in a group's shared chat thread: `groupId`, `senderId`, `body`, `sentAt`, and an optional `sharedRecipe` — a `Recipe` snapshot a member suggested into the conversation (§14).
- **`MealSlot`** — `'breakfast' | 'lunch' | 'dinner' | 'snack'`.
- **`FoodLogEntry`** — one logged food-diary item: `userId`, `logDate`, `mealSlot`, `name`, macros, `loggedAt` (§10).
- **`CoachLink`** / **`CoachLinkRequest`** — an accepted or pending coach↔client pairing (`coachId`, `clientId`, status, timestamps) (§10).
- **`CoachMessage`** — one 1:1 chat message between a coach and a client: `coachId`, `clientId`, `senderId`, `body`, `sentAt`, `readAt`, and an optional `sharedRecipe` — a full `Recipe` snapshot the coach attached, rendered as an "invite" the client can Accept (§13).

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

**Coach Mode (§10) is orthogonal to all three of the above.** Whether you're solo or in a group, your account is separately `'normal'`, `'coach'`, or the QA-only `'admin'` (`UserProfile.accountType`), and a normal (or admin) account can independently be linked to one coach. None of this affects which of A/B/C you're in — the coach-related hooks (`coachStore.ts`, `foodLog.ts`, `coachMessages.ts`) are instantiated directly inside `MainApp` using `activeProfile.id`, not threaded through the Solo/Group routing.

## 7. Feature guides

### Browsing & filtering recipes
The main grid (`MainApp` in `App.tsx`) filters an in-memory `recipePool` by: text search (name/description), category, "dominant macro" (whichever of protein/carbs/fat contributes the most calories, computed by `dominantMacro()`), and favorites-only. In group mode there's an extra "My Recipes vs. Group Recipes" toggle. All of this lives in the "Filters" popup (`showFilters`).

### Adding/editing a recipe
`RecipeForm.tsx` opens as a modal. Ingredients can be typed manually or looked up: typing an ingredient name triggers a debounced call to `/api/food-search` (Electron) which proxies USDA FoodData Central, returning matches you can pick to auto-fill calories/protein/carbs/fat per 100g, which the form then scales by amount. Recipe-level totals are computed once on save and stored on the `Recipe` object (not recalculated on the fly elsewhere). An optional video link (`videoUrl`) can be attached too — see §10. An optional **total time** (minutes, next to Servings) captures how long the whole dish takes start to finish, prep included — e.g. chopping vegetables, not just active cook time. When set, it shows as a small clock chip: on `MenuCard.tsx`, right-aligned directly above the Add button (grouped with the macros row via `.bottomGroup` so it doesn't float in the middle of the card under the panel's `space-between` layout); on `RecipeDetail.tsx`, next to the category tag. `lib/duration.ts`'s `formatDuration()` renders it as `"35 min"` or `"1 hr 15 min"`.

Recipes you don't own — Spoonacular-recommended ones and ones your coach sent you — never show Edit/Delete (`MenuCard.tsx`/`RecipeDetail.tsx` gate those buttons on `!isRecommended && !isFromCoach`); they can only be viewed and saved.

### The tray (meal planner)
Clicking the `+` on a `MenuCard` adds it to an in-memory `tray` (a `Record<recipeId, quantity>` in `MainApp`'s local state — **not persisted**, resets on reload). `TrayBar.tsx` renders the running list at the bottom of the screen with a running calorie total.

### Saved recipes
Any recipe (including recommended ones) can be bookmarked via `savedRecipes.ts`. In solo mode this is a `localStorage` list; in group mode it's a Supabase `saved_recipes` table with realtime sync, and — since multiple members can save the same recipe — the hook builds a `saversMap` so the UI can show a stack of "who saved this" avatars.

### Recommended recipes
Powered by Spoonacular (`recommendedRecipes.ts`). On first load it fires 9 parallel category/macro searches (breakfast, lunch, dinner, snack, dessert, drink, high-protein, high-carb, high-fat), deduplicates, and caches the combined list in `localStorage` for **7 days** to stay within Spoonacular's free-tier daily point budget. These recipes are tagged `creatorId: '__recommended__'` so the UI shows the MacroMenu logo instead of a user avatar and disables edit/delete on them.

### Profile & macro target calculator
`Profile.tsx` is both the identity editor (name/avatar) and the fitness-goal form. Right under the name field it also shows the account's raw id (tap to copy) — mainly useful for manually granting the admin test role (§10) via Supabase, since that's done by `id`, not email. The actual macro math lives in [`lib/macroTargets.ts`](src/renderer/src/lib/macroTargets.ts)'s `calcMacroTargets()`:
- **BMR** via the Mifflin-St Jeor equation
- **TDEE** = BMR × activity multiplier
- A **daily calorie target** that bridges current → goal weight/body-fat over the chosen timeframe, using ~7700 kcal/kg for fat tissue and ~2500 kcal/kg for lean tissue, floored at 1200 kcal/day
- **Protein** at 2.2 g/kg of lean mass, **fat** at 25% of calories, **carbs** filling the remainder

This used to be duplicated in a `GroupMembers.tsx` modal so every member's targets could be shown at a glance; that modal was retired when the Groups page (§9) took over member management — `GroupPage.tsx`'s member list shows names/roles, not macro targets, so each member still checks their own goals via the Profile modal. The calculation itself was extracted to `macroTargets.ts` once Daily Log and the Coach Dashboard (§10) needed the exact same numbers, so there's now exactly one implementation, imported by all three.

### Groups: the "Groups" page
Reachable via the header's Groups button (a `Users` icon, badged with a pending-request count for leaders/co-leaders). Create a group, or request to join one by code and wait for approval — see §9 for the full roles/requests system this replaced the old one-tab "Group Sharing" section with. Once you're in a group, opening this button lands you straight on the **Chat** tab (see below) rather than a static info screen — Overview/Requests/Settings are one tap away.

### Group chat
Every group gets a shared realtime chat thread — the **Chat** tab in `GroupPage.tsx`, rendered by `GroupChat.tsx` and backed by [`store/groupMessages.ts`](src/renderer/src/store/groupMessages.ts). It's the tab that opens by default when you're already in a group. Messages from other members show their avatar and name on their own line above the bubble (WhatsApp/Telegram-style); your own messages don't repeat your name. New messages arrive via a realtime `INSERT` subscription and are appended directly to the list rather than re-fetching the whole thread. A centered date pill (Today/Yesterday/full date) separates messages whenever the conversation crosses a calendar day. A red recipe icon next to the input lets any member suggest a recipe into the conversation — see §14.

### My Log (daily food diary)
Reachable via the header's clipboard icon, `DailyLogView.tsx` is a per-day log of what you actually ate, grouped into Breakfast/Lunch/Dinner/Snack, with date navigation and a running total vs. your `Profile.tsx` macro targets. Logging an entry either picks from your own/coach/saved recipes (macros copied in automatically) or accepts freeform numbers. A calendar icon next to the day arrows opens a GitHub-style yearly activity heatmap (`LogCalendar.tsx` — see §13) for jumping straight to any day instead of stepping through one at a time. See §10 — this is the data source the Coach Dashboard reads for a client.

### Coach Dashboard & recipe sharing
Coach **and admin** accounts (§10) get an extra header button (dumbbell icon, badged with pending link requests) opening `CoachDashboard.tsx`: your shareable coach code, incoming client link requests, and a grid of linked clients showing target-vs-actual-today at a glance. Clicking a client opens `ClientDetail.tsx` — their full daily log (read-only) plus a message thread. From your own recipes, a **Send to Client** button (`MenuCard.tsx`) opens `SendToClientModal.tsx` to push a snapshot to one linked client; they see it under a **From Coach** filter with a distinguishing badge. A coach can also suggest a recipe directly inside the message thread itself — see §13.

### Settings menu
`Settings.tsx` — reachable via the gear icon in the header — houses: **Edit Profile** (opens the Profile modal — see §8), a **Coach** section for normal **and admin** accounts (enter a coach's code to request linking, see pending/linked status, unlink — §10), backup/restore (exports/imports recipes + profiles as a JSON file, solo mode's "portable data" story since group data already lives in Supabase), a service-worker update check, and Sign Out. Group management (members, requests, roles, leaving/deleting a group) lives entirely in the Groups page now, not here — see §9.

### Account / Auth
`AuthScreen.tsx` handles Supabase email/password sign-up and sign-in, plus (§10) the Normal/Coach/Admin account-type choice at signup. See §8 for the specific bug that used to make sign-up misbehave and how it's fixed now.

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
- [`store/groupAdmin.ts`](src/renderer/src/store/groupAdmin.ts) — `useGroupMembership(groupId, authUserId)` loads the current group, its members (with roles), pending requests (if you're an admin), and your own outstanding requests (for the "no group yet" view); all three stay live via realtime subscriptions on `group_members`/`group_join_requests`. Every mutation (`createGroup`, `requestToJoin`, `acceptRequest`, `promote`, `kick`, `transferLeadership`, `updateSettings`, `deleteGroup`, `leaveGroup`, …) is a thin `supabase.rpc(...)` wrapper, all routed through a shared `callRpc()` helper that logs the Postgres error on failure instead of discarding it (see the RLS recursion bug below — this is what made that bug findable).
- [`components/GroupPage.tsx`](src/renderer/src/components/GroupPage.tsx) — the full-screen page itself, opened from the Groups button in the header (badged with a pending-request count when you're an admin). Two states: a landing view (create/join + your request status) when you're not in a group, and Overview/Requests/Chat/Settings tabs when you are (Requests only shown to leaders/co-leaders), defaulting to the **Chat** tab. The Overview tab combines the group-info card (name, code, slot count, a small "✕" to leave — disabled with an explanation for the leader, who must transfer first) directly with the member list below it; these used to be two separate tabs and were merged since neither needed much space on its own.
- [`components/GroupChat.tsx`](src/renderer/src/components/GroupChat.tsx) + [`store/groupMessages.ts`](src/renderer/src/store/groupMessages.ts) — the Chat tab (see §7's "Group chat" entry for the UI). Schema in [`supabase/group_chat.sql`](supabase/group_chat.sql), which reuses the `is_group_member()` helper added for the RLS-recursion fix below rather than re-deriving membership itself.
- `groupStore.ts` was trimmed down to just `useGroupRecipes` — recipe sync didn't change.
- `Profile.tsx`'s old "Group Sharing" tab and `Settings.tsx`'s old "Group" section (View Members / Copy Code / Leave Group) were removed — all superseded by the Groups page.
- The old `GroupMembers.tsx` modal was deleted; its "member + their macro targets" view didn't carry over role information, so `GroupPage.tsx`'s member list replaces it with names/roles instead.

**A follow-up bug: the Groups page closing itself right after you joined/created a group.** `showGroupPage` originally lived as local state inside `MainApp` — but creating a group, or entering one after a request got accepted, changes `groupId`, and `App.tsx` picks between rendering `<SoloApp>` and `<GroupApp>` based on that value. Since those are different component functions, React fully remounts everything under them, including `MainApp`, which silently reset `showGroupPage` back to `false` — so the Groups modal would close itself at exactly the moment you'd want it open to see the group you just joined. Fixed by lifting `showGroupPage` up into `App()`, which never unmounts across that swap.

**A more serious bug: group creation/loading failing outright.** `group_members`'s own `select` RLS policy queried `group_members` to decide whether a row was visible — a self-reference that Postgres can fail to resolve ("infinite recursion detected in policy for relation group_members"), and since `groupAdmin.ts`'s reads never checked the returned `error` (they just left `group` as `null` if the query came back empty), the failure was completely silent — the UI just showed "You're no longer a member of this group" right after creating one, with no clue why. Fixed two ways: `groupAdmin.ts` now logs every read/write error instead of discarding it, and `groups_v2.sql` gained `is_group_member(p_group_id, p_user_id)`, a `security definer` function that checks membership without going back through `group_members`'s own RLS, breaking the self-reference. `groups.members_select_group` and `group_members.members_select_members` both call it now instead of inlining the same self-referencing `exists (...)` subquery.

**Setup required:** run [`supabase/groups_v2.sql`](supabase/groups_v2.sql) and [`supabase/group_chat.sql`](supabase/group_chat.sql) (in that order) once in the Supabase SQL editor before using Group mode — the former drops the old `profiles` table and creates everything Groups v2 (including the chat tab's dependency, `is_group_member()`) needs; the latter adds the `group_messages` table the Chat tab reads and writes. See §12 for what each contains. If your project already ran an older copy of `groups_v2.sql` before the RLS-recursion fix above, re-running the whole file will fail on the `create table` statements (they already exist) — you only need the new `is_group_member()` function plus the two `drop policy`/`create policy` statements for `members_select_group` and `members_select_members`, which are safe to run on their own.

## 10. Recently added: Coach Mode

**The ask.** A second account type — Coach — that can link to multiple clients (mirroring the code+approval pairing pattern from Groups v2, §9, but for a directional 1-coach-to-many relationship instead of a peer group), see each client's real daily macro intake, push their own recipes directly to a client, and message a linked client 1:1.

**The prerequisite nothing else provided: a real food diary.** Before this, MacroMenu had no concept of "what did I actually eat" — the tray is meal-planning scratch state that resets on reload. "Target vs. actual today" and a "detailed daily log" are meaningless without genuine logged data, so this shipped a full log-a-meal flow (`DailyLogView.tsx` / `store/foodLog.ts`) as the foundation everything else reads from — including for solo/normal accounts with no coach at all, since it's just a useful feature on its own.

**Account type is chosen once, at signup.** `AuthScreen.tsx` shows a Normal/Coach/Admin picker only in signup mode (§8's account creation flow is otherwise unchanged) and stashes the choice in `localStorage['macromenu_pending_account_type']`; `myProfile.ts`'s `createProfile()` reads and clears it when the profile row is actually created, generating a 6-char shareable `coach_code` (same shape as a group invite code) if the choice was `'coach'` or `'admin'`. There's currently no in-app way to change account type after signup — see the next paragraph for the Supabase-side way to do it for an existing account.

**A third account type, `'admin'`, exists purely for QA.** It's not a role with elevated database privileges — it's a `UserProfile.accountType` value that makes the UI treat the account as *both* a coach and a normal client at once: `isCoach` in `App.tsx` (which gates the Coach Dashboard button and Send-to-Client) is true for `'coach'` **or** `'admin'`, and `Settings.tsx`'s "link to a coach" section shows for `'normal'` **or** `'admin'`. That means one admin login can open the Coach Dashboard *and* use Settings to request-link itself to another coach account, exercising both sides of the relationship without juggling two separate test logins. To grant it to an existing account (found via Supabase → Authentication → Users, or from the id now shown under the name in the Profile modal — see §7):
```sql
update public.user_profiles
set
  account_type = 'admin',
  coach_code = coalesce(coach_code, upper(substr(md5(random()::text), 1, 6)))
where id = '00000000-0000-0000-0000-000000000000';  -- the real user id
```
This requires `user_profiles.account_type`'s check constraint to already allow `'admin'` (it does in the current `coach_mode.sql`; older installs need the patch in §12) and `request_coach_link()` to accept a `coach_code` belonging to an `'admin'` account, not just `'coach'` — also already true in the current file.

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
- `Settings.tsx` gained a "Coach" section (normal and admin accounts) for entering a coach's code / seeing link status / unlinking.

**Setup required:** run [`supabase/coach_mode.sql`](supabase/coach_mode.sql) once in the Supabase SQL editor (after `groups_v2.sql`) before using any of this. See §12.

## 11. Environment variables

Copy `.env.example` to `.env` (see [`.env.example`](.env.example)):

| Variable | Used by | Purpose |
|---|---|---|
| `USDA_KEY` | Electron proxy (`main/index.ts`) / Vercel function (`api/food-search.ts`) | Ingredient macro lookup in `RecipeForm.tsx` |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | `store/supabase.ts` | Enables accounts + Group mode. Leave blank to run fully offline/local — the whole auth layer (§6-A) is skipped |
| `SPOONACULAR_KEY` | Electron proxy / Vercel function (`api/spoonacular-search.ts`) | Recommended recipes |
| `MACROMENU_ALLOW_LAN` | Electron main process | Off by default (binds to `127.0.0.1`). Set to `1` to bind to `0.0.0.0` so another device on the same network (e.g. a kitchen tablet) can reach the app — only do this on a trusted network. See §15 |

Every key above except the Supabase pair is read **server-side only** — `USDA_KEY`/`SPOONACULAR_KEY` never get a `VITE_`-prefixed client twin anymore. They used to (`VITE_USDA_KEY`/`VITE_SPOONACULAR_KEY`), as a workaround for the web/Vercel build having no backend to proxy through; that shipped both keys inside the browser bundle, where anyone could extract them from the network tab and reuse them outside the app. §15 replaced that with `api/food-search.ts`/`api/spoonacular-search.ts`, two Vercel serverless functions that mirror the Electron Express proxy, so the web build now has a real backend too and never needs a client-exposed key. `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are the one pair that's *meant* to be public — Supabase's anon key is safe to expose as long as Row Level Security is correct (see §12).

## 12. Supabase schema reference

Only needed if you're wiring up Supabase. Five groups of tables:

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
```

Note there's no insert/update policy shown here anymore — `security_hardening.sql` (§15) removes the two that originally existed (`upsert_own_profile`/`update_own_profile`) and funnels every write through an `upsert_profile()` RPC instead, specifically because a plain `using (auth.uid() = id)` update policy can't restrict *which columns* change, only *which row* — see §15 for why that mattered.

**Group membership/recipe tables** (§6-C, §9) — the original `groups`/`recipes` tables (from `groupStore.ts`'s original schema, since replaced) plus everything Groups v2 needs are all defined in [`supabase/groups_v2.sql`](supabase/groups_v2.sql), which **is** checked into the repo — run it once in the Supabase SQL editor. It:
- Drops the old flat `profiles` table.
- Adds `leader_id`/`description`/`max_members` columns to `groups`.
- Creates `group_members` (one row per `(group, user)`, with a `role`) and `group_join_requests` (the pending-approval queue).
- Locks `groups`/`group_members`/`group_join_requests`/`recipes` down with RLS policies keyed on actual group membership (`auth.uid()` via `group_members`), replacing the old fully-open `using (true)` policies. `groups`/`group_members`'s own membership checks go through `is_group_member(p_group_id, p_user_id)`, a `security definer` helper — calling it directly instead of inlining a self-referencing `exists (...)` subquery on `group_members` is what avoids the RLS-recursion bug described in §9.
- Defines every RPC function referenced by `groupAdmin.ts` (`create_group`, `request_to_join_group`, `accept_join_request`, `kick_member`, `transfer_leadership`, …) as `security definer`, and enables realtime on `group_members`/`group_join_requests`.

**Group chat table** (§9) — [`supabase/group_chat.sql`](supabase/group_chat.sql), run after `groups_v2.sql` since its RLS policies call that file's `is_group_member()`. Just one table, `group_messages` (`group_id`, `sender_id`, `body`, `sent_at`, plus an optional `shared_recipe` jsonb column for suggested recipes — see §14), with plain RLS (`select`/`insert` both gated on `is_group_member`, no RPC needed since posting a message isn't a privileged action) and realtime enabled.

**Coach Mode tables** (§10) — also checked into the repo, in [`supabase/coach_mode.sql`](supabase/coach_mode.sql); run it once, after `groups_v2.sql`. It:
- Adds `account_type` (`'normal' | 'coach' | 'admin'`) and `coach_code` to `user_profiles`, plus a `select` policy letting a coach and their linked clients read (never write) each other's basic profile.
- Creates `coach_links` and `coach_link_requests` (mirroring `group_members`/`group_join_requests`'s shape, but with no roles or slots), `food_logs` (the daily diary — RLS lets you touch only your own rows, plus a second `select` policy letting a coach read a linked client's; also set to `replica identity full` so realtime `DELETE` events carry the full old row — see §13), `coach_shared_recipes` (a coach pushing a recipe snapshot to one client), and `coach_messages` (1:1 chat, insert-gated on an active `coach_links` row existing, with an optional `shared_recipe` jsonb column for the in-chat recipe-invite feature — see §13).
- Defines the four link-request RPC functions (`request_coach_link`, `accept_coach_link`, `decline_coach_link`, `cancel_coach_link_request`) as `security definer`; everything else (logging a meal, sending a recipe, messaging, unlinking) is a plain RLS-checked table operation — see §10 for why those didn't need RPCs the way Groups' did. `request_coach_link` matches a code against `account_type in ('coach', 'admin')`, not just `'coach'`, so the admin test role (§10) can be linked to the same way.
- Adds a `video_url` column to `recipes` (group-mode recipe video links) and enables realtime on `coach_link_requests`/`coach_links`/`food_logs`/`coach_shared_recipes`/`coach_messages`.

**Recipe total time** (§7) — [`supabase/recipe_time.sql`](supabase/recipe_time.sql), the smallest of the migrations: one `alter table public.recipes add column if not exists total_time_minutes integer;`. No RLS or realtime changes — it rides along on `recipes`' existing policies and publication membership.

**If your project ran an older copy of either file** (before the RLS-recursion fix, the admin account type, or the §13 changes existed), re-running the whole file will error on the `create table` statements. These small standalone patches cover catching up an existing database — all are safe to run on their own and idempotent (`create or replace function`, `drop policy if exists`, `add column if not exists`):
```sql
-- 1. RLS recursion fix (see §9) — needed if groups_v2.sql predates is_group_member()
create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql security definer stable as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;

drop policy if exists "members_select_group" on public.groups;
create policy "members_select_group" on public.groups for select
  using (public.is_group_member(id, auth.uid()));

drop policy if exists "members_select_members" on public.group_members;
create policy "members_select_members" on public.group_members for select
  using (public.is_group_member(group_id, auth.uid()));

-- 2. Admin account type (see §10) — needed if coach_mode.sql predates it
alter table public.user_profiles
  drop constraint if exists user_profiles_account_type_check;
alter table public.user_profiles
  add constraint user_profiles_account_type_check
  check (account_type in ('normal', 'coach', 'admin'));

create or replace function public.request_coach_link(p_coach_code text)
returns void
language plpgsql security definer as $$
declare v_coach_id uuid;
begin
  select id into v_coach_id from public.user_profiles
    where coach_code = upper(trim(p_coach_code)) and account_type in ('coach', 'admin');
  if v_coach_id is null then raise exception 'Invalid coach code'; end if;
  if v_coach_id = auth.uid() then raise exception 'Cannot link to yourself'; end if;
  if exists (select 1 from public.coach_links where coach_id = v_coach_id and client_id = auth.uid()) then
    raise exception 'Already linked to this coach';
  end if;
  insert into public.coach_link_requests (coach_id, client_id) values (v_coach_id, auth.uid())
  on conflict (coach_id, client_id) where (status = 'pending') do nothing;
end; $$;

-- 3. food_logs: full replica identity (see §13) — needed if coach_mode.sql
--    predates it. Without this, realtime DELETE events on food_logs don't
--    carry the row's user_id, so filtered subscriptions never see them.
alter table public.food_logs replica identity full;

-- 4. coach_messages: recipe-attachment column (see §13) — needed if
--    coach_mode.sql predates chat-based recipe invites
alter table public.coach_messages
  add column if not exists shared_recipe jsonb;
```

**Saved recipes table** (§15) — [`supabase/saved_recipes.sql`](supabase/saved_recipes.sql), now checked into the repo (it previously wasn't — see §15 for why that mattered). Creates `saved_recipes` if it doesn't already exist, and replaces whatever policy was there with real checks: `select` scoped to `is_group_member(group_id, auth.uid())`, `insert`/`update`/`delete` scoped to `profile_id = auth.uid()`.

**Security hardening** (§15) — [`supabase/security_hardening.sql`](supabase/security_hardening.sql), run after `groups_v2.sql`, `coach_mode.sql`, `group_chat.sql`, and `saved_recipes.sql`. Closes three RLS gaps that had shipped silently in earlier feature work, plus adds abuse/storage bounds that had none before:
- Drops `user_profiles`' old insert/update policies and replaces them with `upsert_profile()`, a `security definer` RPC that only honors `account_type`/`coach_code` the first time a row is created — closes a path where a signed-in user could self-grant `coach`/`admin` status by calling `.update()` directly.
- Drops `coach_messages`' old `recipient_marks_read` update policy and replaces it with `mark_thread_read()`, a narrow RPC that can only ever set `read_at` — closes a path where a message recipient could rewrite `body`/`shared_recipe` on a message they received.
- Adds a `before insert or update` trigger on `recipes`, `enforce_recipe_creator()`, that pins `creator_id`/`creator_name`/`creator_avatar` to whoever's actually acting and ignores whatever those three columns are set to on an update — every other column stays freely editable by any group member (unchanged collaborative behavior), but authorship can no longer be spoofed.
- Adds length/size `check` constraints on `group_messages.body`/`coach_messages.body` (4000 chars), `recipes.description` (10000 chars) and `recipes.image`/`coach_shared_recipes.recipe_data`/`coach_messages.shared_recipe`/`group_messages.shared_recipe`/`saved_recipes.recipe_data` (~3MB each) — previously only enforced as a client-side `maxLength`, trivially bypassed via a direct API call.

> `groups_v2.sql`, `group_chat.sql`, `coach_mode.sql`, `recipe_time.sql`, `saved_recipes.sql`, and `security_hardening.sql` are the six schema files that are authoritative and versioned — `user_profiles`' base table definition above is still reconstructed from what the code reads/writes (not a migration file itself), though its write path is now governed entirely by `security_hardening.sql`'s `upsert_profile()` RPC rather than a direct policy.

## 13. Recently added: log delete fix, yearly calendar, coach recipe invites in chat

**The delete button in "My Log" didn't visibly remove an entry.** `foodLog.ts`'s `deleteEntry` fired the Supabase delete but never touched local state directly — the entry list only refreshed via a realtime `postgres_changes` subscription filtered on `user_id=eq.*`. Postgres only ships primary-key columns in a `DELETE` event's `old` record unless a table has `replica identity full`; `food_logs` didn't, so that filter could never match a delete and the event silently never arrived (the row really was gone from the database — navigating to a different day and back proved it, since that path calls a direct reload instead of waiting on realtime). **Fixed** two ways: `deleteEntry` now checks the delete's `error` and filters the entry out of local state itself on success, so it's correct independent of realtime; and `supabase/coach_mode.sql`'s `food_logs` table now sets `replica identity full`, so every other subscriber (the year-calendar heatmap below included) also gets live delete updates, not just the single-day list.

**A GitHub-style yearly activity heatmap for the log.** Stepping through the log one day at a time was too slow to get a sense of a whole month or year. A calendar icon next to the day-nav arrows in `DailyLogView.tsx` (arrows still work exactly as before — this is additive) opens `LogCalendar.tsx`: one square per day of the *current calendar year*, laid out exactly like GitHub's own contribution graph (weeks as columns, Sun–Sat rows, month labels along the top). Colors come from a new pure function, [`lib/logStatus.ts`](src/renderer/src/lib/logStatus.ts)'s `getDayStatus()`:
- **Gray** — no entries logged that day, or logged but under target with nothing over.
- **Green** — every macro (calories/protein/carbs/fat) is within ±10% of that day's target.
- **Yellow** — any macro is more than 10% over its target.

A new hook, `useFoodLog`'s sibling `useYearFoodLog(userId, year)` in `foodLog.ts`, fetches the whole year's `food_logs` rows in one query and reduces them client-side into a `{ [logDate]: MacroSums }` map — targets themselves don't vary by day, so `calcMacroTargets()` (§7) is computed once and reused for all 365 cells. Clicking a day jumps `DailyLogView` straight to that date. The calendar always shows the year you're in right now, not a window around whichever date you'd navigated to with the arrows — if you'd stepped into a previous year via the arrows before opening it, no cell will be highlighted as "selected" since that date is out of the shown range.

**A coach can suggest one of their own recipes directly inside the chat, not just via "Send to Client."** Previously the only way to get a recipe to a client was the card-level **Send to Client** button (§10) — sending it straight into their "From Coach" filter tab with no further interaction. Now `MessageThread.tsx` (the same 1:1 chat component used by both `DailyLogView`'s client-side view and `ClientDetail`'s coach-side view) supports attaching a recipe to a message:
- **Attach** — a paperclip button next to the message input, shown only on the coach's side (when a `myRecipes` prop with at least one recipe is supplied — `App.tsx` passes the coach's own recipes through `CoachDashboard.tsx` → `ClientDetail.tsx` → `MessageThread.tsx`). Opens a small search-and-pick list, styled after the existing recipe picker in `DailyLogView.tsx`'s log-a-meal form. Picking one stages it as a removable chip above the input; sending the message carries it along.
- **Invite bubble** — any message with a `sharedRecipe` attached renders as a distinct card instead of a plain text bubble: the recipe's name and a one-line macro summary, plus (on the recipient's side) a signature row with the coach's avatar and name — reusing identity props (`otherPartyName`/`otherPartyAvatar`) `MessageThread.tsx` already receives, no new identity field needed on the `Recipe` snapshot itself.
- **Accept** — reuses the *existing* saved-recipes mechanism (`savedRecipes.ts`'s `saveRecipe()`/`isSaved()`, the same one a "From Coach" recipe already uses today) rather than a new table. Clicking Accept stamps the snapshot `creatorId: '__coach__', creatorName, creatorAvatar` — the exact shape `sendRecipeToClient()` already produces in `coachStore.ts` — and saves it, so it shows up under the Saved filter tab with the same "From Coach" badge and the same non-editable gate (`!isRecommended && !isFromCoach` in `MenuCard.tsx`/`RecipeDetail.tsx`) an ordinarily-sent recipe gets. Already-accepted invites show a disabled "Added ✓" state instead of the Accept button. `App.tsx` wires `isSaved`/`onSaveRecipe` through `DailyLogView.tsx` down to `MessageThread.tsx` on the client's viewing path only — the coach's own path (`ClientDetail.tsx`) never passes them, since a coach never needs to "accept" their own suggestion.

`store/coachMessages.ts`'s `sendMessage()` gained a second, optional `recipe?: Recipe` parameter — when present, it's given a **fresh `crypto.randomUUID()`** as its `id` before being inserted into the message's new `shared_recipe` jsonb column, mirroring how `useCoachRecipes()` already overwrites a share's `id` for the same reason: so the same authored recipe sent to multiple clients, or resent to the same one, never collides in anyone's saved-recipes list.

**Setup required:** the `food_logs replica identity full` line and the `coach_messages.shared_recipe` column both live in `supabase/coach_mode.sql` now, so a fresh run of that file picks them up automatically. If your project already ran `coach_mode.sql` before this change, use standalone patches 3 and 4 in §12's patch block instead of re-running the whole file — both are safe, idempotent, one-line changes.

## 14. Recently added: WhatsApp-style chat dates & suggesting recipes in group chat

**Date separators in both chat surfaces.** Neither `GroupChat.tsx` nor `MessageThread.tsx` showed which day a message was sent on — only a time-of-day stamp on each bubble. Both now insert a centered pill (`Today` / `Yesterday` / a full date like `August 12, 2026`) whenever consecutive messages cross a local calendar-day boundary, matching WhatsApp's convention. The day-boundary check and date formatting live in one new shared file, [`lib/chatDates.ts`](src/renderer/src/lib/chatDates.ts) — `isSameLocalDay(a, b)` and `formatDateSeparator(iso)` — rather than being duplicated in each chat component, since both needed the exact same logic simultaneously. Each message list is rendered as `messages.map((m, idx) => ...)`, wrapped in a `React.Fragment`, with the separator shown when `idx === 0 || !isSameLocalDay(messages[idx - 1].sentAt, m.sentAt)`.

**Suggesting a recipe in the group chat.** The 1:1 coach chat could already attach a recipe (§13); group chat couldn't. `GroupChat.tsx` gained a red button (a plate/utensils icon) next to the message input — shown whenever the caller has at least one pickable recipe — that opens a compact search-and-pick list. Unlike the coach-chat flow, picking a recipe here sends it **immediately** (no staged chip, no caption step): the point is a quick, low-friction "what about this?" dropped into a group discussion, not a formal invite. The recipe pool offered is `recipes` (every member's recipes — the group's whole shared list) plus `savedStore.savedRecipes` (§7's Saved collection), deduplicated the same way `DailyLogView.tsx`'s `pickableRecipes` already combines multiple recipe sources — built once in `App.tsx` and passed down through `GroupPage.tsx` as a `pickableRecipes` prop.

Each suggested message renders as a small clickable card instead of a text bubble — a thumbnail (`recipe.image`, or the same 🍽️ placeholder `MenuCard.tsx` shows for recipes with no photo — "the icon of the recipe, same as in the main menu"), the recipe's name, and its calorie count. Clicking the card opens the full `RecipeDetail` modal via a new `onViewRecipe` prop (`App.tsx` wires this to the existing `setViewRecipe` state, the same one `MenuCard.tsx` and `MessageThread.tsx`'s invite bubbles already use). There's no separate "Accept" step here the way the coach-chat invite has one — a suggested recipe is already part of the group's shared recipe list (that's what makes it visible to every member in the first place), so the chat message is purely a pointer into a discussion, not a hand-off of ownership.

`store/groupMessages.ts`'s `sendMessage()` gained the same optional second parameter as `coachMessages.ts`'s: `sendMessage(body: string, recipe?: Recipe)`. Unlike the coach-chat version, the recipe snapshot is **not** given a fresh id at send time — nothing downstream keys off a group-chat suggestion's id the way saved-recipes collision-avoidance needed one for coach invites, so the recipe is inserted as-is. `group_messages` gained a nullable `shared_recipe` jsonb column (`supabase/group_chat.sql`) to carry it; no RLS changes were needed since the existing `is_group_member()`-gated policies already cover every column on the table, including the new one.

**Setup required:** run [`supabase/group_chat.sql`](supabase/group_chat.sql) fresh, or — if your project already ran an older copy — apply this standalone patch in the Supabase SQL editor:
```sql
alter table public.group_messages
  add column if not exists shared_recipe jsonb;
```

## 15. Recently added: security audit fixes

A full repo audit (RLS policies across all four existing schema files, the Electron main process, preload bridge, env/build config) found four Critical/High findings and several Medium/hardening ones. Everything code-addressable is fixed below; a couple of items are inherently manual (see the end of this section).

**`saved_recipes` had completely open RLS.** [`supabase/saved_recipes.sql`](supabase/saved_recipes.sql) (new) — this table was never checked into the repo as a migration; DOCUMENTATION.md's schema reference reconstructed it from what `savedRecipes.ts` reads/writes, and that reconstruction was `using (true) with check (true)`: no restriction at all. Any authenticated client could read, overwrite, or delete any group's saved recipes, or insert a row claiming to be saved by an arbitrary `profile_id`/`profile_name`. Fixed with real checks: `select` requires `is_group_member(group_id, auth.uid())`, `insert`/`update`/`delete` require `profile_id = auth.uid()`.

**A user could self-escalate to `coach`/`admin`.** `user_profiles`' old `update_own_profile` policy was `using (auth.uid() = id)` with no `with check` — and RLS only ever restricts *which rows* you can touch, never *which columns*. Any signed-in user could call `.update({ account_type: 'admin', coach_code: '...' })` on their own row directly and grant themselves coach/admin status, bypassing both the signup-time choice and the manual SQL-editor grant process from §10 entirely. Fixed in [`supabase/security_hardening.sql`](supabase/security_hardening.sql) (new): dropped every direct insert/update policy on `user_profiles` and replaced them with `upsert_profile()`, a `security definer` RPC (the same pattern used everywhere else privileged in this schema) that only honors `account_type`/`coach_code` the first time a row is created — any later call, no matter what it sends, leaves those two columns untouched. `myProfile.ts`'s `save()` now calls `supabase.rpc('upsert_profile', ...)` instead of a direct table `.upsert()`; `createProfile()` and the first-sync self-heal path (§8) both still work unchanged, since the RPC itself decides insert-vs-update, not the caller.

**A coach-chat recipient could tamper with message content, not just mark it read.** Same shape of bug: `coach_messages`' `recipient_marks_read` policy had `using (... and sender_id != auth.uid())` with no `with check`, so a recipient's `.update({ body: '...' })` call succeeded — rewriting what the other party appears to have said, not just flipping `read_at`. Fixed the same way, also in `security_hardening.sql`: dropped the policy, added `mark_thread_read(p_coach_id, p_client_id)`, a narrow RPC that can only ever set `read_at`. `coachMessages.ts`'s `markThreadRead()` now calls that RPC instead of updating the table directly.

**Recipe authorship could be spoofed.** `recipes`' RLS scopes every operation to "any member of this group," with no ownership check — intentional for the shared-kitchen editing model (any member can already edit/delete any teammate's recipe via the existing UI, unrelated to this fix), but it also meant a member could rewrite a recipe's `creator_id`/`creator_name`/`creator_avatar` to impersonate someone else as the author. Fixed narrowly, preserving the collaborative behavior: `security_hardening.sql` adds `enforce_recipe_creator()`, a `before insert or update` trigger that pins those three columns to whoever's actually acting (looked up from their own `user_profiles` row on insert; held unchanged from the old row on update) and ignores whatever the client sent for them. Every other column — name, ingredients, macros, image, and so on — remains freely editable by any group member exactly as before.

**The local Express API had no auth and wide-open CORS, bound to `0.0.0.0`.** `src/main/index.ts` used to call `cors()` with no origin allow-list (defaults to reflecting any origin) while listening on `0.0.0.0:3030` — meaning any other device on the same network, or *any ordinary website visited in a browser on that network*, could `fetch()` `/api/recipes`/`/api/profiles` cross-origin with zero credentials and read or completely overwrite the user's data, or free-ride the USDA/Spoonacular proxy. Fixed three ways:
- The server now binds to `127.0.0.1` by default. LAN access (the kitchen-tablet feature) is an explicit opt-in via `MACROMENU_ALLOW_LAN=1` (see §11) — on, it binds `0.0.0.0` same as before; off (default), other devices simply can't reach it.
- CORS is now only enabled in development (`NODE_ENV=development`, talking to the Vite dev server on port 5173), and scoped to that one origin. In production — local-only or LAN mode — the renderer is always served *by* this same server, so every legitimate request is same-origin and needs no CORS headers at all; omitting them means no other website can read these endpoints' responses cross-origin anymore.
- Added a simple in-memory per-IP rate limiter (`server.use('/api', rateLimit)`, 60 requests/minute) and baseline security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) on every response.

**Electron `webSecurity: false` removed.** It disabled the renderer's same-origin policy and mixed-content checks wholesale — a well-documented Electron anti-pattern that raised the blast radius of everything else on this list. `contextIsolation: true`/`nodeIntegration: false` were already correct right next to it; nothing in the app actually needed `webSecurity` off.

**The web/Vercel build no longer ships API keys in the client bundle.** `VITE_USDA_KEY`/`VITE_SPOONACULAR_KEY` used to exist specifically because static Vercel hosting had no backend to proxy through — so both keys shipped inside the browser bundle, extractable from the network tab or the built JS by anyone, letting them burn the free-tier quota outside the app. [`api/food-search.ts`](api/food-search.ts) and [`api/spoonacular-search.ts`](api/spoonacular-search.ts) (new) are Vercel serverless functions that mirror `main/index.ts`'s Express proxies exactly, giving the web build a real backend too. `RecipeForm.tsx`'s `searchFoods()` and `recommendedRecipes.ts`'s `fetchPage()` dropped their `IS_ELECTRON`/client-key branching entirely and now always call the relative `/api/...` path — served by Express in Electron, by these functions on Vercel. See §11 for the updated env var table.

**No security headers anywhere.** Added a `Content-Security-Policy` and `referrer` meta tag to `index.html` (covers both the Electron-served and Vercel-served paths with one change — `style-src` needs `'unsafe-inline'` since this app's inline `style={{...}}` JSX props and Vite's dev-mode CSS-Module injection both rely on it; `frame-src` allows only `youtube.com`, matching `lib/youtube.ts`'s `toYouTubeEmbedUrl()`, which already strictly validates the hostname before ever producing an embed URL). `vercel.json` gained a `headers` block for `X-Frame-Options`/`X-Content-Type-Options`, since those two have no meta-tag equivalent — the Express server sets them directly instead (see above).

**What's left — not code fixes, flagged for awareness:**
- *Dependency audit* — this environment has no `node_modules` installed, so `npm audit`/`npm outdated` couldn't be run. Do this before release, especially for `electron` (ships its own Chromium, accumulates browser-engine CVEs release-to-release).
- *Code signing* — the packaged `.exe` is still unsigned (`package.json`'s `build.win.signAndEditExecutable: false`). Needs an actual certificate; not something a code change can fix.
- *Spend alerts* — rate limiting (above) bounds abuse from this app's own API, but Supabase/Spoonacular/USDA dashboard-level budget caps and spend alerts are an account-configuration step outside this repo.

## 16. Running & building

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
