# Reminder

A medication reminder for people and the family members who help them.

## Two parts
| Part | What it is |
|---|---|
| `src/`, `supabase/` | The web application (Next.js with Supabase) |
| `preview/index.html` | Offline demo of the newer design. Open it in a browser. Sample data only, no backend |

## Features
| Feature | Web app | Offline demo |
|---|---|---|
| Sign-up, sign-in with email or username | Yes, through Supabase | Imitated, accepts anything |
| Medications, several daily times, edit and delete | Yes | Yes |
| Stock tracking, new box, low-stock warning | Yes | Yes |
| Taken, Skip, Undo, Unconfirmed, history | Yes | Yes |
| Family access | Username request, approval, per-item permissions | None (needs real accounts) |
| Browser push notifications | Planned | On-screen reminders only |
| Profile, picture, username, nicknames | Yes, not tested on hosted Supabase | Yes, saved in the browser |

**Planned:** bring the demo design and profiles into the web app, email invitations, password reset, automated tests.

## Status
In development. The web app has not been tested against a hosted Supabase project. Do not rely on it for real medication yet.

## Technology
Next.js, React, TypeScript, Tailwind CSS, Supabase (Postgres, Auth, Storage, Edge Functions).

## Structure
```
src/app/              pages, layout, styles, web manifest
src/lib/              Supabase client and dose logic
public/               icon
supabase/migrations/  database schema and access rules (run in order)
supabase/functions/   family alert job
preview/              offline demo
```

## Install and run
Needs Node.js 22.6 or newer (GitHub Actions uses 24).
```
npm install
cp .env.example .env.local
npm run dev
```
Open http://localhost:3000/Reminder/. Without Supabase settings the app only shows a setup message.

## Environment variables (`.env.local`)
| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon (publishable) key |

Never commit `.env.local`, and never use the service role key in a `NEXT_PUBLIC_` variable.

## Supabase setup
1. Create a project and run the files in `supabase/migrations` in order (001 to 006) in the SQL editor. On a project that already has 001 to 005, run only 006.
   Username sign-in also needs the `username-sign-in` Edge Function, deployed separately (its source is not in this repository). Registration needs the `username_available(p_username)` function, and a sign-up trigger that reads the `username` metadata. Neither is in these migrations, and re-running 006 replaces that trigger.
2. Keep "Confirm email" on.

## Deploy to GitHub Pages
1. Repository Settings, Pages: set Source to "GitHub Actions".
2. Settings, Secrets and variables, Actions, Variables: add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. In Supabase, Authentication, URL Configuration: set the Site URL to the Pages address and add it, and `http://localhost:3000/`, to Redirect URLs.
4. Push to `main`.

## Family alerts
In-app only. Browser push is planned for a later phase.
1. `npx supabase login && npx supabase link`
2. `npx supabase secrets set CRON_SECRET=...`
3. `npx supabase functions deploy send-reminders --no-verify-jwt`
4. Add a Cron job that runs every minute and calls the function with the header `x-cron-secret`.

## Checks and build
```
npm test
npm run lint
npm run typecheck
npm run build
```
The build writes a static site to `out/`. `npm start` does not work with a static export; use `npm run dev` locally.

The Deno function in `supabase/functions` is not covered by these checks.

## Deploy to GitHub Pages
Live address: https://d4oudd.github.io/Reminder/

`.github/workflows/deploy.yml` checks, builds and publishes `out/` on every push to `reminder-app`.

### One-time setup
1. **Variables.** In Settings, Secrets and variables, Actions, open the **Variables** tab and add these *repository* variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable or anon key only)
2. **Pages.** In Settings, Pages, set Source to **GitHub Actions**. This replaces anything published from a branch.
3. **Allow the branch.** In Settings, Environments, `github-pages`, under Deployment branches and tags, add `reminder-app`. By default only the default branch may deploy.
4. **Supabase.** In Authentication, URL Configuration, set Site URL to `https://d4oudd.github.io/Reminder/` and add the same address to Redirect URLs. Add `http://localhost:3000/Reminder/` too for local development.

### Manual deployment
GitHub shows the **Run workflow** button only when the workflow file also exists on the default branch (`main`). Add the same `deploy.yml` there, then open Actions, Deploy to GitHub Pages, Run workflow, and choose `reminder-app`. Runs from other branches are skipped. Without that copy, you can re-run an earlier run or push a commit.

### Limits of GitHub Pages
- Static files only: no API routes, server actions, middleware or server rendering. The app uses none. Server work belongs in Supabase (database rules, functions, Edge Functions).
- The Supabase URL and publishable key are visible in the published JavaScript. That is expected: Row Level Security protects the data. Never put a secret or service role key in these variables.
- Custom HTTP headers (for example Content Security Policy headers) cannot be set.
- All sites under `d4oudd.github.io` share one browser origin, so scripts on your other Pages sites could read the saved sign-in session. Publish only code you trust there.
- After changing a variable, run the workflow again. Values are fixed at build time.
