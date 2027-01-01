import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigError = !url || !anonKey
  ? "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local."
  : /your-project-ref|your-anon-public-key|placeholder/i.test(`${url} ${anonKey}`)
    ? "Replace the placeholder Supabase URL and anon key in .env.local with your project's values, then restart the dev server."
    : "";

if (supabaseConfigError) console.error(supabaseConfigError);

export const supabase = createClient(url || "https://placeholder.supabase.co", anonKey || "placeholder");
