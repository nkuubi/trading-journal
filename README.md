# Meridian Ledger

Trading journal and performance analytics for Joe Ross and Alexander Elder
methodologies.

## Run locally

```sh
cp .env.example .env.local
# Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and optionally GEMINI_API_KEY.
npm install
npm run dev
```

The app stores data in the browser by default, and a fresh browser profile
starts with an empty trade log. To enable Supabase sign-in and cloud sync,
configure the Supabase variables and run `supabase/schema.sql` in the Supabase
SQL editor. While signed in with background sync enabled, local
edits upload automatically, remote changes reconcile every minute while the
app is open, and offline changes retry on reconnect or when the app returns to
the foreground. AI Coach also requires a signed-in Supabase user and the
server-only `GEMINI_API_KEY`.

AI Coach adds period debriefs, trade and chart critiques, and pre-trade
devil's-advocate reviews. When you run a review, its selected journal summary
and any included chart images are sent to Gemini. The reviews are for process
reflection, not market predictions or financial advice.

On Vercel, configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and
`GEMINI_API_KEY` as environment variables. Keep the Gemini key server-side;
never use a `VITE_` prefix for it.

## Verify

```sh
npm run lint
npm run build
```

Existing data from the previous Rh + Elder journal is not automatically
migrated. Export or back up that data before switching.
