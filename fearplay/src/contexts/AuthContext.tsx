import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react";
import { authApi, walletApi, type User } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { can, hasRole, isStaffRole, normalizeRole, type Permission, type Role } from "@/lib/permissions";

// 12-second timeout for profile fetch — prevents infinite spinner on slow/broken network.
const PROFILE_FETCH_TIMEOUT_MS = 12000;

function fetchUserWithTimeout(inflightRef: { current: Promise<User> | null }): Promise<User> {
  if (!inflightRef.current) {
    // authApi.me() returns { user: User } — unwrap it here.
    inflightRef.current = (authApi.me() as unknown as Promise<{ user: User }>)
      .then(r => r.user)
      .finally(() => { inflightRef.current = null; });
  }
  return Promise.race([
    inflightRef.current,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error("Profile load timeout — internet slow hai, retry karo")),
        PROFILE_FETCH_TIMEOUT_MS,
      )
    ),
  ]);
}

interface AuthContextType {
  user: User | null;
  /** When > 0, the signup bonus popup should be shown (amount in ₹). Clear with clearSignupBonus(). */
  signupBonusAmount: number | null;
  clearSignupBonus: () => void;
  /** Normalized role from profile. 'user' if not loaded. */
  role: Role;
  /** Backwards-compat: true for owner OR admin. */
  isAdmin: boolean;
  isOwner: boolean;
  isModerator: boolean;
  /** True for owner/admin/moderator. */
  isStaff: boolean;
  /** Permission check using central permissions config. */
  can: (perm: Permission) => boolean;
  hasRoleAtLeast: (atLeast: Role) => boolean;
  /**
   * `loading` is true ONLY until we know whether a session exists in storage.
   * It flips to false on the very first auth event (INITIAL_SESSION),
   * regardless of whether profile fetching has completed.
   */
  loading: boolean;
  /**
   * `profileLoading` is true while the user profile is being fetched from the DB
   * after a session is established. ProtectedRoute waits for this too.
   */
  profileLoading: boolean;
  /** Profile load failed (still authenticated). UI can show a retry button. */
  profileError: string | null;
  retryProfile: () => void;
  signIn: (email: string, password: string) => Promise<{ error?: string; user?: User }>;
  signUp: (email: string, password: string, name: string, ffId: string, phone?: string, ffName?: string) => Promise<{ error?: string; user?: User }>;
  signOut: () => Promise<void>;
  updateProfile: (displayName: string, ffUid: string, photoUrl?: string, phone?: string) => Promise<{ error?: string }>;
}

const AuthContext = createContext<AuthContextType | null>(null);

// (inflightMe now lives as a ref inside AuthProvider — see inflightRef below)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [signupBonusAmount, setSignupBonusAmount] = useState<number | null>(null);
  const clearSignupBonus = useCallback(() => setSignupBonusAmount(null), []);

  // Ref-based in-flight dedup: concurrent profile fetches share one promise.
  // Stored as ref so it's never stale and doesn't cause effect re-runs.
  const inflightRef = useRef<Promise<User> | null>(null);

  // Ref tracks the session ID for which we've already fetched a profile,
  // so Effect 2 only depends on sessionUserId (not user) — prevents extra runs
  // whenever user is updated by realtime subscription.
  const lastFetchedSidRef = useRef<string | null>(null);

  // ── Effect 1: SINGLE auth listener. Drives only `sessionUserId` and `loading`.
  useEffect(() => {
    let cancelled = false;
    const watchdog = setTimeout(() => {
      if (cancelled) return;
      console.warn("[fearplay auth] watchdog: forcing loading=false after 8s (no auth event)");
      setLoading(false);
    }, 8000);

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      const sid = session?.user?.id ?? null;
      console.log("[fearplay auth] event:", event, "hasSession:", !!session);
      clearTimeout(watchdog);
      setLoading(false);
      setSessionUserId(prev => (prev === sid ? prev : sid));
      if (!sid) {
        // User logged out — reset everything immediately.
        setUser(null);
        setProfileError(null);
        setProfileLoading(false);
        inflightRef.current = null;
        lastFetchedSidRef.current = null;
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(watchdog);
      sub.subscription.unsubscribe();
    };
  }, []);

  // ── Effect 2: Whenever sessionUserId changes, fetch profile in BACKGROUND.
  // Only depends on sessionUserId — NOT on `user`. Uses lastFetchedSidRef
  // to skip re-fetching if the profile was already loaded for this session.
  useEffect(() => {
    if (!sessionUserId) return;
    // Already fetched for this session — skip.
    if (lastFetchedSidRef.current === sessionUserId) return;
    lastFetchedSidRef.current = sessionUserId;

    let cancelled = false;
    setProfileError(null);
    setProfileLoading(true);

    fetchUserWithTimeout(inflightRef)
      .then(u => {
        if (cancelled) return;
        setUser(u);
        console.log("[fearplay auth] profile loaded for uid:", u.id);

        // Claim signup bonus — only for normal users, idempotent RPC.
        const userRole = normalizeRole(u.role);
        if (userRole !== "user") return; // admin/owner/moderator/staff skip bonus completely

        const firstLoginKey = `fearplay:firstLogin:${u.id}`;
        walletApi.claimSignupBonus()
          .then(res => {
            if (!cancelled && res.granted && res.amount > 0) {
              // Only show popup and save localStorage AFTER confirmed DB success
              setSignupBonusAmount(res.amount);
              localStorage.setItem(firstLoginKey, "done");
            }
            // If not granted (already claimed or RPC unavailable) — do nothing, no fake popup
          })
          .catch(() => {
            // RPC failed — do NOT show fake popup, do NOT save localStorage
          });
      })
      .catch(e => {
        console.error("[fearplay auth] profile fetch failed:", e);
        if (!cancelled) {
          // Reset so a retry is possible.
          lastFetchedSidRef.current = null;
          setProfileError((e as Error).message || "Profile load nahi hua — retry karo");
        }
      })
      .finally(() => { if (!cancelled) setProfileLoading(false); });

    return () => { cancelled = true; };
  }, [sessionUserId]); // ← ONLY sessionUserId, not user

  // ── Effect 3: Realtime profile subscription — keeps role/KYC/game_id fresh.
  // Uses inflightRef so realtime re-fetch is also deduped.
  useEffect(() => {
    if (!sessionUserId) return;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`profile-realtime:${sessionUserId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${sessionUserId}` },
        () => {
          if (debounce) clearTimeout(debounce);
          debounce = setTimeout(() => {
            // Force a fresh fetch by clearing in-flight cache.
            inflightRef.current = null;
            fetchUserWithTimeout(inflightRef).then(setUser).catch(e =>
              console.error("[fearplay auth] realtime re-fetch failed:", e)
            );
          }, 300);
        }
      )
      .subscribe();
    return () => {
      if (debounce) clearTimeout(debounce);
      supabase.removeChannel(channel);
    };
  }, [sessionUserId]);

  const retryProfile = useCallback(() => {
    inflightRef.current = null;
    lastFetchedSidRef.current = null;
    setProfileError(null);
    if (!sessionUserId) return;
    setProfileLoading(true);
    fetchUserWithTimeout(inflightRef)
      .then(u => { setUser(u); lastFetchedSidRef.current = sessionUserId; })
      .catch(e => setProfileError((e as Error).message || "Profile load nahi hua"))
      .finally(() => setProfileLoading(false));
  }, [sessionUserId]);

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      await authApi.login(email, password);
      return {};
    } catch (e) {
      console.error("[fearplay auth] signIn failed:", e);
      return { error: (e as Error).message || "Login failed" };
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string, ffId: string, phone?: string, ffName?: string) => {
    try {
      const { user: registered } = await authApi.register(email, password, name, ffId, ffName, phone);
      return { user: registered };
    } catch (e) {
      console.error("[fearplay auth] signUp failed:", e);
      return { error: (e as Error).message || "Signup failed" };
    }
  }, []);

  const signOut = useCallback(async () => {
    try { await supabase.auth.signOut(); }
    catch (e) { console.error("[fearplay auth] signOut failed:", e); }
    finally {
      setUser(null);
      setSessionUserId(null);
      setProfileError(null);
      setProfileLoading(false);
      inflightRef.current = null;
      lastFetchedSidRef.current = null;
    }
  }, []);

  const updateProfile = useCallback(async (displayName: string, ffUid: string, photoUrl?: string, phone?: string) => {
    try {
      const res = await authApi.updateProfile(displayName, ffUid, photoUrl, phone);
      setUser(res.user);
      return {};
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, []);

  // Derive role + permission helpers.
  const role: Role = useMemo(() => normalizeRole(user?.role), [user?.role]);
  const isOwner    = role === "owner";
  const isAdmin    = role === "owner" || role === "admin"; // backwards-compat
  const isModerator= role === "moderator";
  const isStaff    = isStaffRole(role);
  const canPerm    = useCallback((p: Permission) => can(role, p), [role]);
  const hasRoleAtLeast = useCallback((r: Role) => hasRole(role, r), [role]);

  return (
    <AuthContext.Provider value={{
      user, signupBonusAmount, clearSignupBonus,
      role, isAdmin, isOwner, isModerator, isStaff,
      can: canPerm, hasRoleAtLeast,
      loading, profileLoading, profileError, retryProfile,
      signIn, signUp, signOut, updateProfile,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
