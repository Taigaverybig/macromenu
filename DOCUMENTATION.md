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
10. [Environment variables](#10-environment-variables)
11. [Supabase schema reference](#11-supabase-schema-reference)
12. [Running & building](#12-running--building)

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
│     │  ├─ MenuCard.tsx        Recipe card (grid view)
│     │  ├─ RecipeDetail.tsx    Full recipe view modal
│     │  ├─ RecipeForm.tsx      Add/edit recipe form, with USDA ingredient search
│     │  ├─ MacroBadge.tsx      Small colored macro pill (used in RecipeDetail)
│     │  ├─ TrayBar.tsx         Bottom "shopping tray" bar (meal planner)
│     │  └─ SplashScreen.tsx    One-off startup animation (currently unused by App.tsx)
│     └─ store/                 All data hooks — see §6
│        ├─ supabase.ts         Supabase client singleton (null if env vars missing)
│        ├─ myProfile.ts        Account-based single profile (used by App.tsx today)
│        ├─ profile.ts          Legacy single-ProfileData localStorage hook — unused
│        ├─ userProfiles.ts     Legacy multi-profile hook (device-local) — unused by App.tsx
│        ├─ recipes.ts          Solo-mode recipes (Electron API or localStorage)
│        ├─ groupStore.ts       Group mode: Supabase-backed recipe sync + realtime
│        ├─ groupAdmin.ts       Group mode: membership, roles, join requests — see §9
│        ├─ savedRecipes.ts     "Saved" collection (localStorage solo / Supabase group)
│        └─ recommendedRecipes.ts  Spoonacular-powered recommendations, 7-day cache
├─ supabase/
│  └─ groups_v2.sql             Full schema/RLS/RPC functions for the Groups v2 system — see §9, §11
```

A few files (`ProfileSelect.tsx`, `GroupSelect.tsx`, `profile.ts`, `userProfiles.ts`, `SplashScreen.tsx`) are **not imported by `App.tsx`** — they're earlier iterations of features that were later replaced (multi-profile-per-device → one account-linked profile; a dedicated group-picker screen → group actions eventually landing in `GroupPage.tsx`, see §9). They still compile and are harmless, but if you're looking for "the real thing," `App.tsx`'s import list is the source of truth for what's actually wired up.

## 5. Data model

All shared shapes live in [`types/index.ts`](src/renderer/src/types/index.ts):

- **`Recipe`** — name, description, image, category, servings, `Ingredient[]`, and denormalized macro totals (`totalCalories/Protein/Carbs/Fat`, computed once at save time, not recalculated live). In group mode it also carries `creatorId/creatorName/creatorAvatar` so the UI can show who added it.
- **`Ingredient`** — per-ingredient amount/unit/macros, populated either manually or via the USDA search-and-fill in `RecipeForm.tsx`.
- **`UserProfile`** — `id`, `name`, `avatar` (base64 data URI), `profileData` (fitness inputs), `favorites` (recipe IDs).
- **`ProfileData`** — the raw inputs to the BMR/TDEE calculator: gender, age, height, current weight/body-fat, goal weight/body-fat, timeframe, activity level.
- **`Group`** — `id`, 6-character `code`, `name`, `description`, `maxMembers` (slot cap, `null` = unlimited), `leaderId`.
- **`GroupMember`** — a `UserProfile` plus `role` (`'leader' | 'co_leader' | 'member'`) and `joinedAt`.
- **`JoinRequest`** — a pending/resolved request to join a group: `groupId`, `userId`, `status`, timestamps, plus denormalized `name`/`avatar` for display.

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

## 7. Feature guides

### Browsing & filtering recipes
The main grid (`MainApp` in `App.tsx`) filters an in-memory `recipePool` by: text search (name/description), category, "dominant macro" (whichever of protein/carbs/fat contributes the most calories, computed by `dominantMacro()`), and favorites-only. In group mode there's an extra "My Recipes vs. Group Recipes" toggle. All of this lives in the "Filters" popup (`showFilters`).

### Adding/editing a recipe
`RecipeForm.tsx` opens as a modal. Ingredients can be typed manually or looked up: typing an ingredient name triggers a debounced call to `/api/food-search` (Electron) which proxies USDA FoodData Central, returning matches you can pick to auto-fill calories/protein/carbs/fat per 100g, which the form then scales by amount. Recipe-level totals are computed once on save and stored on the `Recipe` object (not recalculated on the fly elsewhere).

### The tray (meal planner)
Clicking the `+` on a `MenuCard` adds it to an in-memory `tray` (a `Record<recipeId, quantity>` in `MainApp`'s local state — **not persisted**, resets on reload). `TrayBar.tsx` renders the running list at the bottom of the screen with a running calorie total.

### Saved recipes
Any recipe (including recommended ones) can be bookmarked via `savedRecipes.ts`. In solo mode this is a `localStorage` list; in group mode it's a Supabase `saved_recipes` table with realtime sync, and — since multiple members can save the same recipe — the hook builds a `saversMap` so the UI can show a stack of "who saved this" avatars.

### Recommended recipes
Powered by Spoonacular (`recommendedRecipes.ts`). On first load it fires 9 parallel category/macro searches (breakfast, lunch, dinner, snack, dessert, drink, high-protein, high-carb, high-fat), deduplicates, and caches the combined list in `localStorage` for **7 days** to stay within Spoonacular's free-tier daily point budget. These recipes are tagged `creatorId: '__recommended__'` so the UI shows the MacroMenu logo instead of a user avatar and disables edit/delete on them.

### Profile & macro target calculator
`Profile.tsx` is both the identity editor (name/avatar) and the fitness-goal form. It computes:
- **BMR** via the Mifflin-St Jeor equation
- **TDEE** = BMR × activity multiplier
- A **daily calorie target** that bridges current → goal weight/body-fat over the chosen timeframe, using ~7700 kcal/kg for fat tissue and ~2500 kcal/kg for lean tissue, floored at 1200 kcal/day
- **Protein** at 2.2 g/kg of lean mass, **fat** at 25% of calories, **carbs** filling the remainder

This used to be duplicated in a `GroupMembers.tsx` modal so every member's targets could be shown at a glance; that modal was retired when the Groups page (§9) took over member management — `GroupPage.tsx`'s Members tab shows names/roles, not macro targets, so each member still checks their own goals via the Profile modal.

### Groups: the "Groups" page
Reachable via the header's Groups button (a `Users` icon, badged with a pending-request count for leaders/co-leaders). Create a group, or request to join one by code and wait for approval — see §9 for the full roles/requests system this replaced the old one-tab "Group Sharing" section with.

### Settings menu
`Settings.tsx` — reachable via the gear icon in the header — houses: **Edit Profile** (opens the Profile modal — see §8), backup/restore (exports/imports recipes + profiles as a JSON file, solo mode's "portable data" story since group data already lives in Supabase), a service-worker update check, and Sign Out. Group management (members, requests, roles, leaving/deleting a group) lives entirely in the Groups page now, not here — see §9.

### Account / Auth
`AuthScreen.tsx` handles Supabase email/password sign-up and sign-in. See §8 for the specific bug that used to make this misbehave and how it's fixed now.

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
- [`components/GroupPage.tsx`](src/renderer/src/components/GroupPage.tsx) — the full-screen page itself, opened from the new Groups button in the header (badged with a pending-request count when you're an admin). Two states: a landing view (create/join + your request status) when you're not in a group, and Overview/Members/Requests/Settings tabs when you are, with buttons conditionally rendered based on your role.
- `groupStore.ts` was trimmed down to just `useGroupRecipes` — recipe sync didn't change.
- `Profile.tsx`'s old "Group Sharing" tab and `Settings.tsx`'s old "Group" section (View Members / Copy Code / Leave Group) were removed — all superseded by the Groups page.
- The old `GroupMembers.tsx` modal was deleted; its "member + their macro targets" view didn't carry over role information, so the Members tab in `GroupPage.tsx` replaces it with names/roles instead.

**Setup required:** run [`supabase/groups_v2.sql`](supabase/groups_v2.sql) once in the Supabase SQL editor before using Group mode again — it drops the old `profiles` table and creates everything Groups v2 needs. See §11 for what it contains.

## 10. Environment variables

Copy `.env.example` to `.env` (see [`.env.example`](.env.example)):

| Variable | Used by | Purpose |
|---|---|---|
| `USDA_KEY` / `VITE_USDA_KEY` | Electron proxy / web build | Ingredient macro lookup in `RecipeForm.tsx` |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | `store/supabase.ts` | Enables accounts + Group mode. Leave blank to run fully offline/local — the whole auth layer (§6-A) is skipped |
| `SPOONACULAR_KEY` / `VITE_SPOONACULAR_KEY` | Electron proxy / web build | Recommended recipes |

`VITE_*` variants are the browser-bundled copies (used when building for the web/PWA, since Vite only exposes `VITE_`-prefixed vars to client code); the non-prefixed ones are read server-side by the Electron main process so the key never ships in the bundle.

## 11. Supabase schema reference

Only needed if you're wiring up Supabase. Three groups of tables:

**Account tables** (§6-B, solo mode with login) — inferred from the columns `myProfile.ts` reads/writes; the important part is the RLS policy being keyed to `auth.uid()`, which is exactly what §8's bug hinges on:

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

> The `saved_recipes`/`user_profiles` definitions above aren't checked into the repo as migration files — they're reconstructed here from what the code reads and writes, so treat them as a starting point and adjust to whatever you actually provisioned in your Supabase dashboard. `groups_v2.sql` is the one schema file that *is* authoritative and versioned.

## 12. Running & building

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
