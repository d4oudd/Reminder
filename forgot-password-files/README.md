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
| Email sign-up and sign-in | Yes, through Supabase | Imitated, accepts anything |
| Forgot and reset password | Yes, not tested on hosted Supabase | No |
| Medications, several daily times, edit and delete | Yes | Yes |
| Stock tracking, new box, low-stock warning | Yes | Yes |
| Taken, Skip, Undo, Unconfirmed, history | Yes | Yes |
| Family access | Username request, approval, per-item permissions | Sample profiles |
| Browser push notifications | Planned | On-screen reminders only |
| Profile, picture, username, nicknames | Yes, not tested on hosted Supabase | Yes, saved in the browser |

**Planned:** bring the demo design and profiles into the web app, email invitations, automated tests.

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
Needs Node.js 20.9 or newer.
```
npm install
cp .env.example .env.local
npm run dev
```
Open http://localhost:3000. Without Supabase settings the app only shows a setup message.

## Environment variables (`.env.local`)
| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon (publishable) key |

Never commit `.env.local`, and never use the service role key in a `NEXT_PUBLIC_` variable.

## Supabase setup
1. Create a project and run the files in `supabase/migrations` in order (001 to 006) in the SQL editor. On a project that already has 001 to 005, run only 006.
2. Keep "Confirm email" on.
3. Under Authentication, URL Configuration, set the Site URL to your app's address and add `http://localhost:3000/reset-password` (and `https://your-domain/reset-password`) to Redirect URLs.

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
npm start
```
The Deno function in `supabase/functions` is not covered by these checks.
