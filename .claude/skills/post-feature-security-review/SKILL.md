---
name: post-feature-security-review
description: TRIGGER — invoke this automatically right after implementing or modifying a feature in this codebase (new component, store/hook, API route, Supabase table/RLS policy/RPC, or Electron main-process change), BEFORE telling the user the work is done or asking to commit. Do not wait to be asked. Skip only for pure documentation edits, pure CSS/visual tweaks with no new data flow, or when the user explicitly says to skip review.
---

# Post-feature security review

Before declaring a feature finished, review the diff you just produced against
this checklist. Keep it proportional to the size of the change — a one-file UI
tweak needs a sentence of consideration, not a full report; a new table, RLS
policy, RPC, or API route needs the full pass below. Report findings inline to
the user in the same message where you summarize the feature (don't make this
a separate silent step) and fix anything Critical/High before considering the
feature done, unless the user says otherwise.

## 1. Database access & RLS (if the change touched Supabase)
- For every new/changed table: does `select`/`insert`/`update`/`delete` each
  have an explicit policy, or does the table fall back to "no policy = deny"
  (fine) vs. an accidental `using (true)` (not fine)?
- For every `update`/`delete` policy: is there a `with check`? Remember RLS
  only restricts *which rows*, never *which columns* — a `using`-only policy
  that passes `auth.uid() = id` still lets the caller rewrite ANY column on
  that row, including privilege-like fields (role, account type, a boolean
  flag, a credits/quota counter). If the row has any such field, either move
  it behind a `security definer` RPC or use column-level `grant update (...)`.
- Can a user escalate privilege, grant themselves something, or tamper with
  someone else's row by calling the table directly instead of going through
  the RPC the UI uses? (RLS has to hold even if the client is a raw
  `supabase.from(...)` call from devtools — the UI gating doesn't count.)
- Any new "shared" table (chat, suggestions, saved/bookmarked items) — is read
  access scoped to actual membership/ownership, or did it inherit a permissive
  `using (true)` from a quick first draft?

## 2. Secrets & client/server boundary
- Any new API key, token, or credential — does it only ever touch server-side
  code (Electron main process / a serverless function), never the renderer
  bundle? If a web/static build target exists, check the `VITE_`-prefixed
  twin didn't leak something that shouldn't ship client-side.
- Any new `console.log`/error message that could print a token, session, or
  PII?
- Any new sensitive data written to `localStorage`/`sessionStorage` that
  wasn't already there?

## 3. Abuse, cost & rate limits
- Does the new endpoint/RPC/table write get hit by every request a client
  can send with no throttle? For anything that calls a paid/quota-limited
  external API (AI, search, email, SMS), is there caching or a cap, or can a
  client loop it for free?
- Any new counter/quota/balance field — can the client set it directly, or
  only a trusted path (RPC, trigger, server)?

## 4. Web/API hardening
- New auth-gated action: does the server actually check identity/permission,
  or only the UI? (Mirrors item 1 but for non-DB endpoints too.)
- New user-generated text rendered to *other* users: plain JSX/text
  interpolation (safe) or anything using `dangerouslySetInnerHTML`/raw HTML/
  `eval`/`new Function` (needs justification)?
- New `<iframe>`/external URL embed: is the source hostname validated against
  an allow-list before use, not just pattern-matched loosely?
- New file upload or user-supplied blob: any size cap, or does it ride in
  unbounded?

## 5. Electron/mobile-specific (if touched)
- Any change to `webPreferences` (`contextIsolation`, `nodeIntegration`,
  `webSecurity`, `sandbox`) — flag immediately if anything moves toward less
  isolation.
- Any new IPC channel exposed via `contextBridge` — does it expose a narrow,
  specific action, or a broad filesystem/process capability?
- Any new local server route — bound to `127.0.0.1` or `0.0.0.0`? New CORS
  config — explicit allow-list or a bare `cors()`/`*`?

## Reporting format
End with a short inline note, e.g.:
"Security check: RLS on the new `foo` table scopes select/insert to
`auth.uid() = user_id`, no privileged fields involved — looks sound. No
new secrets, endpoints, or embeds introduced."
...or, if something's wrong, name it with file:line and the fix, the same way
a full audit would, and apply the fix as part of finishing the feature.
