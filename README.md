# Trading Journal (Rh + Elder, v10)

Data is stored in Supabase (Postgres), scoped per signed-in user via Row
Level Security. The app also keeps a per-user local copy in IndexedDB and
queues edits made offline; queued changes sync when the app is online again.

## 1. Create the Supabase project
1. https://supabase.com → New project.
2. Project Settings → API → copy the **Project URL** and **anon public key**.
3. SQL Editor → New query → paste the contents of `supabase/schema.sql` → Run.
   This creates the `kv` table and its RLS policies.
4. (Optional) Authentication → Providers → Email: if you don't want email
   confirmation for a personal single-user app, turn off "Confirm email".

## 2. Local dev
    cp .env.example .env.local
    # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
    npm install
    npm run dev
Sign up once (Sign Up tab in the app), confirm the email if required, sign in.

## Offline use
1. Sign in while online at least once on each device.
2. Open `/app` once while online so the app shell and data are cached.
3. On supported browsers, install the journal from the browser's install
   option. The journal and previously loaded account data remain available
   offline; AI review and other network services still require a connection.
4. Changes saved offline are queued on that device. The header shows pending
   changes and automatically syncs when connectivity returns or you return to
   the app. While open and online, it checks for updates from other devices
   every 15 seconds. Use **SYNC** to pull immediately or retry manually. Sign
   in as the same Supabase user on each device.

The local copy is tied to that browser profile. Clearing site data or using a
different browser removes or separates that copy; keep normal backups as well.
If the same data category is edited offline on multiple devices, the last
change synced replaces that category's older copy.

## 3. Deploy to Vercel
1. Push this folder to a GitHub repo.
2. Import the repo at https://vercel.com/new — Vercel auto-detects Vite.
3. Project Settings → Environment Variables, add:
     VITE_SUPABASE_URL
     VITE_SUPABASE_ANON_KEY
     GEMINI_API_KEY       (see step 4 below — free tier)
     ANTHROPIC_API_KEY    (optional — only needed if you use the Claude toggle)
4. Deploy (redeploy once after adding env vars if you added them post-deploy).

## 4. Gemini API key (free tier, optional)
1. https://aistudio.google.com/apikey → sign in → Create API key.
2. Vercel → Project Settings → Environment Variables → add `GEMINI_API_KEY`.
3. Redeploy. The AI Coach's provider toggle defaults to Gemini.
   Model used: `gemini-2.5-flash` (see api/gemini-review.js) — check
   https://ai.google.dev/gemini-api/docs/models for current free-tier models
   and swap the model string there if Google renames/retires it later.

## Notes
- The AI Coach calls `/api/ai-review` (a Vercel serverless function), never
  Anthropic directly, so your Anthropic key never reaches the browser.
- `src/App.jsx`'s `load()`/`sv()` talk to the Supabase `kv` table — one row
  per (user, key), value stored as jsonb. Every existing account/page's data
  (trades, deposits, checklists, etc.) is unaffected in shape, just synced
  server-side now instead of sitting in localStorage.
- RLS means even if someone else got your anon key, they still cannot read
  or write another user's rows — only their own authenticated session's.
