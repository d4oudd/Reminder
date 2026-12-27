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
| Medications, several daily times, edit and delete | Yes | Yes |
| Stock tracking, new box, low-stock warning | Yes | Yes |
| Taken, Skip, Undo, Unconfirmed, history | Yes | Yes |
| Family access | By email, read-only | Sample profiles |
| Browser push reminders and family alerts | Written, not tested on devices | On-screen only |
| Profile, picture, username, nicknames | Database rules only | Yes, saved in the browser |

**Planned:** bring the demo design and profiles into the web app, email invitations, password reset, automated tests.

## Status
In development. The web app has not been tested against a hosted Supabase project. Do not rely on it for real medication yet.

## Technology
Next.js, React, TypeScript, Tailwind CSS, Supabase (Postgres, Auth, Storage, Edge Functions), Web Push.

## Structure
```
src/app/              pages, layout, styles, web manifest
src/lib/              Supabase client and dose logic
public/               service worker and icon
supabase/migrations/  database schema and access rules (run in order)
supabase/functions/   reminder sender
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
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Public Web Push key |

Never commit `.env.local`, and never use the service role key in a `NEXT_PUBLIC_` variable.

## Supabase setup
1. Create a project and run the files in `supabase/migrations` in order (001, 002, 003) in the SQL editor.
2. Keep "Confirm email" on, because family access is matched by email.

## Reminders
1. `npx web-push generate-vapid-keys`
2. `npx supabase login && npx supabase link`
3. `npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com CRON_SECRET=...`
4. `npx supabase functions deploy send-reminders --no-verify-jwt`
5. Add a Cron job that runs every minute and calls the function with the header `x-cron-secret`.

Push needs HTTPS (localhost is allowed). iPhone and iPad need the site added to the Home Screen.

## Checks and build
```
npm run lint
npm run typecheck
npm run build
npm start
```
The Deno function in `supabase/functions` is not covered by these checks.
