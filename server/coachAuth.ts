import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type CoachAuthResult =
  | { ok: true; userId: string }
  | { ok: false; status: number; error: string };

let authClient: SupabaseClient | null = null;

function getAuthClient(): SupabaseClient | null {
  const url = (process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url.startsWith('https://') || !anonKey) return null;

  authClient ??= createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return authClient;
}

export async function authorizeCoachRequest(
  authorization: string | undefined
): Promise<CoachAuthResult> {
  const token = /^Bearer\s+(.+)$/i.exec(authorization?.trim() || '')?.[1];
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in to your journal to use AI Coach.' };
  }

  const client = getAuthClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      error: 'AI Coach requires Supabase sign-in to be configured on this deployment.',
    };
  }

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      return { ok: false, status: 401, error: 'Your sign-in has expired. Sign in again to use AI Coach.' };
    }
    return { ok: true, userId: data.user.id };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Unable to verify your sign-in right now. Please try again.',
    };
  }
}
