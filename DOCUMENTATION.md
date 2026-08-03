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
9. [Environment variables](#9-environment-variables)
10. [Supabase schema reference](#10-supabase-schema-reference)
11. [Running & building](#11-running--building)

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
│     │  ├─ Profile.tsx         Edit identity + fitness goals + join/create group
│     │  ├─ Settings.tsx        Settings modal: edit profile, backup, updates, sign out
│     │  ├─ GroupSelect.tsx     (legacy) create/join/solo picker, superseded by Profile.tsx's group section
│     │  ├─ GroupMembers.tsx    Modal listing every group member + their macro targets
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
│        ├─ groupStore.ts       Group mode: Supabase-backed recipes + profiles + realtime
│        ├─ savedRecipes.ts     "Saved" collection (localStorage solo / Supabase group)
│        └─ recommendedRecipes.ts  Spoonacular-powered recommendations, 7-day cache
```

A few files (`ProfileSelect.tsx`, `GroupSelect.tsx`, `profile.ts`, `userProfiles.ts`, `SplashScreen.tsx`) are **not imported by `App.tsx`** — they're earlier iterations of features that were later replaced (multi-profile-per-device → one account-linked profile; a dedicated group-picker screen → group actions folded into the Profile modal). They still compile and are harmless, but if you're looking for "the real thing," `App.tsx`'s import list is the source of truth for what's actually wired up.

## 5. Data model

All shared shapes live in [`types/index.ts`](src/renderer/src/types/index.ts):

- **`Recipe`** — name, description, image, category, servings, `Ingredient[]`, and denormalized macro totals (`totalCalories/Protein/Carbs/Fat`, computed once at save time, not recalculated live). In group mode it also carries `creatorId/creatorName/creatorAvatar` so the UI can show who added it.
- **`Ingredient`** — per-ingredient amount/unit/macros, populated either manually or via the USDA search-and-fill in `RecipeForm.tsx`.
- **`UserProfile`** — `id`, `name`, `avatar` (base64 data URI), `profileData` (fitness inputs), `favorites` (recipe IDs).
- **`ProfileData`** — the raw inputs to the BMR/TDEE calculator: gender, age, height, current weight/body-fat, goal weight/body-fat, timeframe, activity level.
- **`Group`** — `id`, 6-character `code`, `name`.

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
Set once a user creates or joins a group (a `groups` row + 6-char invite code). `groupId` (a UUID, or the literal string `'solo'`) is cached in `localStorage['macromenu_group_id']`. In this mode:
- Recipes come from [`groupStore.ts`](src/renderer/src/store/groupStore.ts)'s `useGroupRecipes`, backed by a Supabase `recipes` table, live-synced via Supabase Realtime subscriptions (`postgres_changes`) so every member sees adds/edits/deletes instantly.
- All group members' profiles are visible via `useGroupProfiles` (used by the "View Members" modal to show everyone's macro targets).
- The user's own identity is still the account profile from `myProfile.ts`; it's additionally upserted into the group's `profiles` table (`upsertProfileToGroup`) so other members can see it.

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

The same calculation is duplicated in `GroupMembers.tsx` (so it can show every member's targets without needing each member's browser to compute and store them).

### Groups: create, join, share
From the Profile modal's "Group Sharing" section: **Create** generates a random 6-character code (`generateCode()` in `groupStore.ts`) and a `groups` row; **Join** looks up a group by that code. Either action calls `handleGroupSelect` in `App.tsx`, which stores the group UUID + code in `localStorage` and reloads into `GroupApp`. Leaving a group just resets `macromenu_group_id` back to `'solo'`.

### Settings menu
`Settings.tsx` — reachable via the gear icon in the header — houses: **Edit Profile** (opens the Profile modal — see §8), group actions (view members / copy invite code / leave group, group mode only), backup/restore (exports/imports recipes + profiles as a JSON file, solo mode's "portable data" story since group data already lives in Supabase), a service-worker update check, and Sign Out.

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

## 9. Environment variables

Copy `.env.example` to `.env` (see [`.env.example`](.env.example)):

| Variable | Used by | Purpose |
|---|---|---|
| `USDA_KEY` / `VITE_USDA_KEY` | Electron proxy / web build | Ingredient macro lookup in `RecipeForm.tsx` |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | `store/supabase.ts` | Enables accounts + Group mode. Leave blank to run fully offline/local — the whole auth layer (§6-A) is skipped |
| `SPOONACULAR_KEY` / `VITE_SPOONACULAR_KEY` | Electron proxy / web build | Recommended recipes |

`VITE_*` variants are the browser-bundled copies (used when building for the web/PWA, since Vite only exposes `VITE_`-prefixed vars to client code); the non-prefixed ones are read server-side by the Electron main process so the key never ships in the bundle.

## 10. Supabase schema reference

Only needed if you're wiring up Supabase. Two groups of tables:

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

**Group tables** (§6-C) — documented directly in [`groupStore.ts`](src/renderer/src/store/groupStore.ts)'s header comment: `groups`, `profiles`, `recipes`, all with open (`using (true)`) RLS since the invite code itself is the access control, plus realtime enabled on `recipes`/`profiles`. A `saved_recipes` table (used by `savedRecipes.ts`) follows the same "open" pattern:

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

> These `saved_recipes`/`user_profiles` definitions aren't checked into the repo as migration files (there's no `*.sql` anywhere in the project) — they're reconstructed here from what the code reads and writes, so treat them as a starting point and adjust to whatever you actually provisioned in your Supabase dashboard.

## 11. Running & building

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
