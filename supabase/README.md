# Supabase backend

This is the backend for accounts, cloud sync and server-side AI. It is **optional**:
with `NUXT_PUBLIC_SUPABASE_URL` unset, the app builds and runs exactly as it always
did — every resume in IndexedDB, no network, no sign-in UI. Setting it up adds
accounts on top; it never becomes a requirement for using the editor.

## What's here

| Path | Purpose |
| --- | --- |
| `config.toml` | Local dev stack config for the Supabase CLI. |
| `migrations/0001_cv_tailor.sql` | Original scaffolding. Kept for history only — `0002` drops its tables. |
| `migrations/0002_multi_user.sql` | The real schema: profiles, experience profiles, resumes, job posts, tailor runs, cover letters, user templates, AI usage. RLS on every table. |
| `functions/cv-ai/` | Edge Function holding the AI provider key server-side. JWT-verified and quota-enforced. |
| `functions/_shared/` | CORS and quota helpers shared by the function. |

## Architecture notes

**The site is statically generated.** There is no Nitro server in production —
`netlify.toml` publishes `site/.output/public`. All backend logic lives here, in
Postgres and Edge Functions.

**A static site cannot hide secrets.** `NUXT_PUBLIC_SUPABASE_URL` and
`NUXT_PUBLIC_SUPABASE_ANON_KEY` are baked into the browser bundle, and that is
fine: the anon key is a JWT whose only claim is `role: anon`, and **row level
security is the entire access boundary**. Every table in `0002` has an owner
policy; none are left policy-less.

The AI provider key and `SUPABASE_SERVICE_ROLE_KEY` are a different matter — they
must never appear in the bundle, in `runtimeConfig.public`, or anywhere in the
repo. They exist only as Edge Function secrets.

**`ai_usage` is deliberately read-only for users.** The Edge Function writes it
with the service role; users have a SELECT policy and nothing else, so quota rows
cannot be forged or deleted from the browser. Do not add an insert policy.

## Setup

### 1. Apply the schema

```bash
supabase link --project-ref <your-ref>
supabase db push
```

`0002` **drops** `cv_profiles` and `tailor_sessions` from `0001`. Nothing in the
app ever wrote to them, but if you deployed `0001` and populated it by hand, back
that data up first.

### 2. Configure auth

In the dashboard, under **Authentication → URL Configuration**:

- **Site URL**: your deployed origin, e.g. `https://ohmycv.app`
- **Redirect URLs**: `https://<your-domain>/auth/callback` and, for local dev,
  `http://localhost:8080/auth/callback`

Register only the **unprefixed** `/auth/callback`. The app uses i18n
`strategy: "prefix_and_default"`, so `/en/…`, `/sp/…` and `/zh-cn/…` variants of
every page exist too — the locale travels in the `next` query parameter instead of
the redirect path, so one URL is enough.

Enable whichever providers you want under **Authentication → Providers**. Magic
link (email OTP) works with no extra configuration.

### 3. Set the function secrets

```bash
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase secrets set AI_PROVIDER=anthropic              # or "openrouter"
supabase secrets set OPENROUTER_API_KEY=sk-or-...       # only if using OpenRouter
supabase secrets set ALLOWED_ORIGINS=https://ohmycv.app,http://localhost:8080
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected
into the function runtime automatically — do not set them yourself.

### 4. Deploy the function

```bash
supabase functions deploy cv-ai
```

**Without `--no-verify-jwt`.** The platform then rejects unauthenticated calls
before the function body runs; the function additionally resolves the caller so it
can attribute quota. Deploying with `--no-verify-jwt` turns this into an open,
unauthenticated LLM proxy that you pay for.

### 5. Point the site at the project

Set these in the Netlify dashboard (and in `.github/workflows/deploy.yaml` if you
still deploy to GitHub Pages):

```
NUXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NUXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
```

## Local development

```bash
supabase start                 # prints the local API URL and anon key
supabase db reset              # applies 0001 then 0002
supabase functions serve cv-ai --env-file supabase/functions/.env.local
```

Copy the printed URL and anon key into `site/.env`. Magic links are captured by
Inbucket at <http://127.0.0.1:54324> rather than being emailed.

After changing a migration, regenerate the row types:

```bash
supabase gen types typescript --local > site/src/utils/supabase/database.types.ts
```

## Quota

`ai_quota_ok(user_id)` returns the caller's trailing-24h and calendar-month usage
against their limits. Defaults are 15/day and 150/month on the `free` plan; set
`profiles.ai_daily_limit` / `ai_monthly_limit` to override per user, or change the
plan defaults in the function body in `0002`.

The Edge Function also clamps `maxTokens` per request kind server-side, so a
crafted request cannot ask for an arbitrarily expensive completion.

### Known limitation

In this phase prompts are still built in the browser, which means an authenticated
user can send arbitrary `system`/`user` text through the proxy. Quotas, token
clamps and `ai_usage` logging bound the damage. Moving prompt construction into
the function is planned for the next phase, when it needs to read `tailor_runs`
server-side anyway.

## Self-hosting without accounts

If you'd rather run the original bring-your-own-key setup, leave
`NUXT_PUBLIC_SUPABASE_URL` empty and use **AI Settings → Advanced**, where the
project URL, anon key and access code can still be entered per-device. Setting
`ALLOW_ACCESS_CODE=true` with `APP_ACCESS_CODE=<secret>` re-enables the
shared-secret path in the function for that mode.
