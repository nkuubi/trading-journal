# Meridian Ledger

Trading journal and performance analytics for Joe Ross and Alexander Elder
methodologies.

## Run locally

```sh
npm install
npm run dev
```

The app stores data in the browser by default. To enable Supabase sign-in and
cloud sync, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`
and run `supabase/schema.sql` in the Supabase SQL editor.

## Verify

```sh
npm run lint
npm run build
```

Existing data from the previous Rh + Elder journal is not automatically
migrated. Export or back up that data before switching.
