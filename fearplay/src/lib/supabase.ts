import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

console.log("[fearplay supabase] init", {
  url_present: !!url,
  anon_present: !!anon,
  url_preview: url ? url.slice(0, 40) + "..." : "(missing)",
});

if (!url || !anon) {
  console.error(
    "[fearplay supabase] ENV MISSING — set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in artifacts/fearplay/.env"
  );
}

export const supabase = createClient(url || "https://invalid.supabase.co", anon || "invalid", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// ───── Cached current user id ─────
// Updated by a single auth listener. All API calls use this so they never have
// to call supabase.auth.getUser() / getSession() — which contend with the auth
// lock that signInWithPassword / refreshToken hold.
let _currentUserId: string | null = null;

supabase.auth.onAuthStateChange((event, session) => {
  _currentUserId = session?.user?.id ?? null;
  // Useful for debugging session lifecycle
  // console.debug("[fearplay supabase] auth state:", event, !!session);
  void event;
});

// Best-effort initial fetch in case user comes back to a stored session before
// the listener fires INITIAL_SESSION (rare, but harmless).
supabase.auth.getSession().then(({ data }) => {
  if (data?.session?.user?.id) _currentUserId = data.session.user.id;
}).catch(() => { /* ignore */ });

export function getCurrentUserId(): string | null {
  return _currentUserId;
}

/** Race a thenable against a timeout. Throws after `ms` if not settled. */
export async function withTimeout<T>(p: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(p),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
