// Fear Play — Supabase-backed API.
// Public surface (authApi, tournamentApi, walletApi, leaderboardApi, statsApi,
// adminApi, chatMessagesApi, notificationApi, chatApi, resultsApi, reportApi,
// kycApi, syncApi) is preserved exactly so pages don't need changes.

import { supabase, getCurrentUserId } from "./supabase";

// ──────────────── Phone number utilities ────────────────

/** Normalize an Indian mobile number to E.164 format (+91XXXXXXXXXX). */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

/** Returns true if the number is a valid Indian mobile number (6-9 prefix, 10 digits). */
export function isValidIndianPhone(phone: string): boolean {
  const normalized = normalizePhone(phone);
  return /^\+91[6-9]\d{9}$/.test(normalized);
}

const DEPOSIT_UPI_ID = "fear-play@ybl";
const CHAT_MSG_LIMIT = 50;
const NOTIF_LIMIT = 100;
const PRIZE_MAX = 1_000_000;

const BLOCKED_WORDS = [
  "fuck","shit","bitch","bastard","dick","cunt","pussy","nigger","faggot","whore","slut",
  "madarchod","bhenchod","gandu","chutiya","randi","harami","gaandu","bsdk","lodu","lund","chut",
  "gali","gaali",
];
const LINK_RE = /https?:\/\/\S+|www\.\S+|t\.me\/\S+|discord\.(gg|com)\/\S+|bit\.ly\/\S+|tinyurl\.com\/\S+/gi;
const SPACED_LINK_RE = /h\s*t\s*t\s*p|w\s*w\s*w\s*\.|t\s*\.\s*m\s*e|d\s*i\s*s\s*c\s*o\s*r\s*d/gi;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function filterChatText(text: string): string {
  let out = text.replace(LINK_RE, "[link blocked]");
  out = out.replace(SPACED_LINK_RE, "[link blocked]");
  for (const w of BLOCKED_WORDS) {
    try {
      const pattern = w.split("").map(escapeRegex).join("[\\s@4oO1iI!|]*");
      out = out.replace(new RegExp(`(${pattern})`, "gi"), "****");
    } catch { /* skip bad pattern */ }
  }
  return out.trim();
}

// ──────────────── helpers ────────────────

function rpcError(e: any, fallback = "Request failed"): Error {
  // Log raw error so users can see the cause in DevTools console
  // eslint-disable-next-line no-console
  console.error("[fearplay api] supabase error:", e);
  const msg = e?.message || e?.error_description || fallback;
  // Friendly Hindi messages for known RPC error codes
  const map: Record<string, string> = {
    login_required: "Login required",
    profile_missing: "Profile not found",
    admin_cannot_join: "Admin account cannot join matches",
    admin_cannot_chat: "Admin chat mein message nahi bhej sakta",
    account_banned: "Account suspended hai. Admin se contact karo.",
    user_muted: "Aapko chat mein mute kar diya gaya hai",
    tournament_not_found: "Tournament not found",
    tournament_closed: "Only upcoming tournaments can be joined",
    tournament_full: "Tournament is full",
    already_joined: "Already joined",
    insufficient_balance: "Insufficient wallet balance",
    wallet_missing: "Wallet not found",
    min_deposit_10: "Minimum deposit C10 Coins",
    utr_required: "UTR number required",
    utr_already_used: "Ye UTR pehle se use ho chuka hai",
    pending_deposit_exists: "Ek deposit request pehle se pending hai",
    min_withdraw_50: "Minimum withdrawal C50 Coins",
    upi_required: "UPI ID required",
    pending_withdrawal_exists: "Ek withdrawal pehle se pending hai",
    chat_disabled: "Is tournament mein chat band hai",
    not_joined: "Sirf joined players chat kar sakte hain",
    empty_message: "Message empty hai",
    message_too_long: "Message bahut lamba hai (max 200 chars)",
    admin_required: "Admin login required",
    not_found: "Not found",
    invalid_amount: "Invalid amount",
    prize_negative: "Prize cannot be negative",
    invalid_rank: "Rank must be positive",
    negative_stat: "Stats cannot be negative",
    rate_limited: "Bahut zyada requests — thodi der ruk ke try karo",
    captcha_required: "Security check complete karo",
    invalid_utr: "Valid UTR number dalo",
    invalid_upi: "Valid UPI ID dalo",
  };
  for (const k of Object.keys(map)) if (msg.includes(k)) return new Error(map[k]);
  return new Error(msg);
}

function unwrap<T>(res: { data: T; error: any }): T {
  if (res.error) throw rpcError(res.error);
  return res.data;
}

async function getAuthUserId(): Promise<string> {
  // Use cached user id maintained by the single auth listener in supabase.ts.
  // This avoids any contention with the Supabase auth lock that signInWithPassword
  // and the token refresher hold.
  const cached = getCurrentUserId();
  if (cached) return cached;
  // Cold start fallback only — getSession is cheap and reads from local storage.
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) throw new Error("Login required");
  return data.session.user.id;
}

function profileToUser(p: any): User {
  // role column was added in migration 007. If the column is missing on a stale
  // schema, fall back to legacy is_admin so the app still works in degraded mode.
  const rawRole = (p?.role as string | undefined) || (p?.is_admin ? "admin" : "user");
  const role = (["owner","admin","moderator","user"].includes(rawRole) ? rawRole : "user") as User["role"];
  return {
    id: p.id, email: p.email, display_name: p.display_name,
    ff_uid: p.ff_uid ?? null, photo_url: p.photo_url || "",
    is_admin: (role === "owner" || role === "admin") ? 1 : 0,
    is_banned: p.is_banned ? 1 : 0,
    is_muted: p.is_muted ? 1 : 0, last_active: p.last_active || undefined,
    created_at: p.created_at, kyc_status: (p.kyc_status as any) || "none",
    role,
    game_id_status: (p.game_id_status as User["game_id_status"]) || "unverified",
    free_fire_name: p.free_fire_name ?? null,
    game_id_verified_at: p.game_id_verified_at ?? null,
    phone: p.phone || undefined,
  };
}

async function fetchMyProfile(): Promise<User> {
  const id = await getAuthUserId();
  console.log("[fearplay api] fetchMyProfile start, uid:", id);
  // No artificial timeout — slow mobile networks should not be falsely failed.
  // The auth context owns its own watchdog so the UI never freezes.
  // Use maybeSingle so a missing row returns data=null instead of throwing
  // "Cannot coerce the result to a single JSON object" — that error was
  // surfacing on login when the profiles row was never created (handle_new_user
  // trigger absent / failed, or user created in dashboard without trigger).
  let { data, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  console.log("[fearplay api] fetchMyProfile response:", { hasData: !!data, error });
  if (error) throw rpcError(error, "Profile not found");

  if (!data) {
    // Profile row missing — lazily bootstrap from auth user metadata so the
    // user is never stuck. Covers: pre-existing auth users, failed trigger,
    // manually created users in the Supabase dashboard.
    console.warn("[fearplay api] profile missing — bootstrapping from auth metadata");
    const { data: ud, error: uerr } = await supabase.auth.getUser();
    if (uerr || !ud?.user) throw new Error("Login required");
    const u = ud.user;
    const meta = (u.user_metadata || {}) as Record<string, any>;
    const fallbackName = (u.email ? u.email.split("@")[0] : "Player").slice(0, 32) || "Player";
    const insertPayload = {
      id: u.id,
      email: u.email || "",
      display_name: (meta.display_name as string) || fallbackName,
      ff_uid: (meta.ff_uid as string) || null,
    };
    const { data: created, error: insErr } = await supabase
      .from("profiles")
      .upsert(insertPayload, { onConflict: "id" })
      .select("*")
      .maybeSingle();
    if (insErr || !created) {
      console.error("[fearplay api] profile bootstrap failed:", insErr);
      throw new Error(
        "Profile setup nahi ho paya. Supabase mein 'profiles' row missing hai aur RLS bana nahi de raha. setup.sql + 001_security_and_stability.sql migrations dobara run karo. (" +
          (insErr?.message || "no row returned") +
          ")",
      );
    }
    data = created;
  }
  return profileToUser(data);
}

// initStore is a no-op now (compat shim — schema is server-managed).
export async function initStore(): Promise<void> { /* noop */ }
export function setToken(_t: string): void { /* noop, supabase handles tokens */ }
export function clearToken(): void { /* noop */ }

// ──────────────── auth ────────────────

export const authApi = {
  async register(email: string, password: string, display_name: string, ff_uid?: string, ff_name?: string, phone?: string) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@") || !cleanEmail.includes(".")) throw new Error("Valid email address dalo");
    if (!password || password.length < 6) throw new Error("Password minimum 6 characters ka hona chahiye");
    if (!display_name.trim()) throw new Error("Player name dalo");
    if (!ff_uid?.trim()) throw new Error("Free Fire UID required");

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail, password,
      options: { data: { display_name: display_name.trim(), ff_uid: ff_uid.trim(), free_fire_name: ff_name?.trim() || null, phone: phone || null } },
    });
    if (error) {
      const m = error.message || "";
      if (m.toLowerCase().includes("registered") || m.toLowerCase().includes("already")) throw new Error("Ye email pehle se registered hai");
      throw new Error(m || "Signup failed");
    }
    if (!data.user) throw new Error("Signup failed");

    // If phone provided, store it in the profile (best-effort — non-blocking)
    if (phone) {
      const normalized = normalizePhone(phone);
      supabase.from("profiles").update({ phone: normalized, free_fire_name: ff_name?.trim() || null }).eq("id", data.user.id).then(({ error: e }) => {
        if (e) console.warn("[fearplay api] phone/ff_name store failed (non-fatal):", e.message);
      });
    }

    // Profile is created by handle_new_user trigger. Wait briefly and fetch.
    let profile: User | null = null;
    for (let i = 0; i < 5 && !profile; i++) {
      try { profile = await fetchMyProfile(); } catch { await new Promise(r => setTimeout(r, 250)); }
    }
    if (!profile) throw new Error("Profile setup failed, dobara login karo");
    return { user: profile };
  },

  // Login: ONLY exchanges credentials for a session. Profile fetching is done
  // by AuthContext's onAuthStateChange handler (single source of truth) so we
  // never fight over the Supabase auth lock with parallel session reads.
  // No artificial timeout — mobile networks can be slow; better to let it
  // succeed than to fail at 10s when Supabase would have answered at 12s.
  async login(email: string, password: string) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Valid email address dalo");
    if (!password) throw new Error("Password dalo");

    console.log("[fearplay api] (1) signInWithPassword start, email:", cleanEmail);
    const t0 = performance.now();
    const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    console.log("[fearplay api] (2) signInWithPassword response:", {
      ms: Math.round(performance.now() - t0),
      hasSession: !!data?.session,
      hasUser: !!data?.user,
      error: error ? { message: error.message, status: (error as any).status } : null,
    });
    if (error) {
      const m = (error.message || "").toLowerCase();
      if (m.includes("invalid")) throw new Error("Invalid email or password");
      if (m.includes("confirm")) throw new Error("Email confirm karo pehle");
      if (m.includes("network") || m.includes("fetch")) throw new Error("Network problem, internet check karo");
      throw new Error(error.message || "Login failed");
    }
    if (!data.session) throw new Error("Session nahi bani, dobara try karo");
    return { sessionUserId: data.user!.id };
  },

  async me() {
    const user = await fetchMyProfile();
    if (user.is_banned === 1) {
      // Fire-and-forget signOut so we never block on it (auth lock contention).
      void supabase.auth.signOut().catch(() => {});
      throw new Error("Account suspended hai.");
    }
    // Fire-and-forget last_active update — must NEVER block profile load,
    // and a failure here must NEVER fail the login/dashboard bootstrap.
    // .then on the builder forces it to actually execute and gives us a real Promise.
    void supabase.rpc("touch_last_active").then(({ error }) => {
      if (error) console.warn("[fearplay api] touch_last_active failed (non-fatal):", error.message);
    });
    return { user };
  },

  async updateProfile(display_name: string, ff_uid: string, photo_url?: string, phone?: string) {
    const id = await getAuthUserId();
    const patch: Record<string, any> = { display_name: display_name.trim(), ff_uid: ff_uid.trim() };
    if (photo_url !== undefined) patch.photo_url = photo_url;
    if (phone !== undefined) patch.phone = phone ? normalizePhone(phone) : null;
    const { data, error } = await supabase.from("profiles").update(patch).eq("id", id).select("*").single();
    if (error) throw rpcError(error);
    return { user: profileToUser(data) };
  },

  async signOut() { await supabase.auth.signOut(); },
};

// ──────────────── Email OTP registration (works without any SMS provider) ────────────────
// PERMANENT FIX: Uses Supabase email OTP which is enabled by default.
// No SMS provider, no Twilio, no extra configuration needed.

/**
 * Step 1: Send 6-digit OTP to the user's EMAIL for registration verification.
 *
 * PURE OTP MODE (no magic link):
 *   Supabase Dashboard → Authentication → Email Templates → "Confirm signup" AND "Magic Link"
 *   templates must use  {{ .Token }}  (6-digit code) instead of {{ .ConfirmationURL }}.
 *   Additionally: Dashboard → Auth → Settings → OTP Expiry → set to 600 (10 min).
 *
 *   Do NOT pass emailRedirectTo — that would force magic-link behaviour regardless of template.
 */
(authApi as any).sendRegistrationEmailOtp = async (email: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Valid email daalo");

  console.log("[fearplay otp] sendRegistrationEmailOtp → calling signInWithOtp (OTP mode) for:", cleanEmail);
  // emailRedirectTo must be ABSENT to force pure OTP / token mode.
  // Supabase sends a magic link ONLY when a redirect URL is present in the request
  // OR when the email template still uses {{ .ConfirmationURL }}.
  const { error } = await supabase.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      shouldCreateUser: true,
      // Do NOT set emailRedirectTo here — omitting it tells Supabase to send
      // a 6-digit code ({{ .Token }}) when the email template is OTP-mode.
    },
  });

  if (error) {
    const m = (error.message || "").toLowerCase();
    const status = (error as any).status as number | undefined;
    const code = (error as any).code as string | undefined;
    // Log the FULL raw error so it's visible in DevTools / console
    console.error("[fearplay otp] sendRegistrationEmailOtp FAILED", {
      message: error.message, status, code, name: error.name,
    });

    // ── Rate limiting ──
    if (status === 429 || m.includes("rate") || m.includes("too many") || m.includes("limit exceeded")) {
      throw new Error("OTP bahut baar maanga. Ek minute ruk ke dobara try karo.");
    }
    // ── Email signups disabled in Supabase Dashboard ──
    if ((m.includes("signup") || m.includes("sign up") || m.includes("sign-up")) &&
        (m.includes("disabled") || m.includes("not allowed") || m.includes("disallowed"))) {
      throw new Error("Email signup Supabase dashboard mein disable hai. Authentication → Settings → Enable Email Signup ON karo.");
    }
    // ── OTP / magic-link not enabled ──
    if ((m.includes("otp") || m.includes("magic") || m.includes("email link")) && m.includes("not enabled")) {
      throw new Error("Email OTP Supabase mein enable nahi hai. Dashboard → Auth → Providers → Email → Enable Email OTP.");
    }
    // ── Magic link instead of OTP — template issue ──
    if (m.includes("magic link") || m.includes("confirmation link") || m.includes("confirm your email")) {
      throw new Error(
        "Supabase magic link bhej raha hai OTP ki jagah. " +
        "Dashboard → Authentication → Email Templates → 'Confirm signup' template mein " +
        "{{ .ConfirmationURL }} ko {{ .Token }} se replace karo."
      );
    }
    // ── Email already registered and confirmed — treat as business-logic error ──
    if (m.includes("already registered") || m.includes("already confirmed") || m.includes("user already")) {
      throw new Error("EMAIL_ALREADY_REGISTERED");
    }
    // ── Network / fetch errors ──
    if (m.includes("fetch") || m.includes("network") || m.includes("failed to fetch") || m.includes("networkerror")) {
      throw new Error("Network error. Internet connection check karo aur dobara try karo.");
    }
    // ── Server-side errors (5xx) ──
    if (status !== undefined && status >= 500) {
      throw new Error(`Supabase server mein temporary error hua (${error.message}). Thodi der baad dobara try karo.`);
    }
    // ── ONLY throw DATABASE_PAUSED when it is the specific PostgreSQL read-only error
    //    (DB pause causes "cannot execute in a read-only transaction" at DB level, never at Auth level).
    //    This guard is kept but made extremely specific to avoid false positives.
    if (m === "cannot execute in a read-only transaction" ||
        m.includes("read-only transaction") ||
        (m.includes("pg_is_in_recovery") && m.includes("read"))) {
      throw new Error("DATABASE_PAUSED");
    }
    // ── Default: show the real Supabase error message ──
    throw new Error(error.message || "OTP bhejne mein error hua. Dobara try karo.");
  }

  console.log("[fearplay otp] sendRegistrationEmailOtp → OTP sent successfully to:", cleanEmail);
};

/**
 * Step 2: Verify the email OTP.
 * On success: Supabase creates an active session. Call completeRegistration() immediately after.
 */
(authApi as any).verifyRegistrationEmailOtp = async (email: string, token: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  const cleanToken = token.trim();
  console.log("[fearplay otp] verifyRegistrationEmailOtp start, email:", cleanEmail, "token_len:", cleanToken.length);
  const { data, error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: "email",
  });
  console.log("[fearplay otp] verifyOtp response:", { hasSession: !!data?.session, error: error ? { message: error.message, status: (error as any).status } : null });
  if (error) {
    const m = (error.message || "").toLowerCase();
    if (m.includes("expired") || m.includes("invalid") || m.includes("otp") || m.includes("token")) {
      throw new Error("OTP galat hai ya expire ho gaya. Naya OTP mangao aur dobara try karo.");
    }
    if (m.includes("rate") || m.includes("limit")) {
      throw new Error("Bahut zyada attempts. Kuch der ruk ke try karo.");
    }
    throw new Error(error.message || "OTP verify nahi ho paya. Dobara try karo.");
  }
  if (!data?.session) {
    throw new Error("Session nahi bani. Dobara OTP maango aur try karo.");
  }
};

/**
 * Step 3: Complete registration after email OTP is verified.
 * Sets password on the magic-link user, then upserts profile with all details.
 * Returns the loaded User. After this, user can log in with email+password normally.
 */
(authApi as any).completeRegistration = async (opts: {
  email: string;
  password: string;
  display_name: string;
  phone: string;
  dob: string;
}): Promise<User> => {
  // Add password to the magic-link user (so they can log in with email+password)
  const { error: pwErr } = await supabase.auth.updateUser({
    password: opts.password,
    data: {
      display_name: opts.display_name.trim(),
      phone: opts.phone ? normalizePhone(opts.phone) : null,
    },
  });
  if (pwErr) throw new Error(pwErr.message || "Password set nahi ho paya");

  // Get user ID from active session
  const { data: ud, error: ue } = await supabase.auth.getUser();
  if (ue || !ud?.user) throw new Error("Session nahi mili. Dobara try karo.");
  const uid = ud.user.id;

  // Upsert profile (handle_new_user trigger may not have run for magic-link users)
  const { error: profErr } = await supabase.from("profiles").upsert(
    {
      id: uid,
      email: opts.email.trim().toLowerCase(),
      display_name: opts.display_name.trim(),
      phone: opts.phone ? normalizePhone(opts.phone) : null,
      dob: opts.dob || null,
    },
    { onConflict: "id" },
  );
  if (profErr) console.warn("[fearplay] completeRegistration profile upsert (non-fatal):", profErr.message);

  // Return fully loaded profile
  return fetchMyProfile();
};

/** Check if an email is already registered in profiles. */
(authApi as any).checkEmailExists = async (email: string): Promise<boolean> => {
  const cleanEmail = email.trim().toLowerCase();
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("email", cleanEmail)
    .maybeSingle();
  return !!data;
};

// ── Legacy phone OTP stubs (kept for compat — NOT used in registration anymore) ──

/** @deprecated Use sendRegistrationEmailOtp instead. */
(authApi as any).sendPhoneOtp = async (_phone: string): Promise<void> => {
  throw new Error("SMS provider not configured. Use sendRegistrationEmailOtp instead.");
};

/** @deprecated Use verifyRegistrationEmailOtp instead. */
(authApi as any).verifyPhoneOtp = async (_phone: string, _token: string): Promise<void> => {
  throw new Error("SMS provider not configured. Use verifyRegistrationEmailOtp instead.");
};

/** Check if a phone number is already registered in profiles. */
(authApi as any).checkPhoneExists = async (phone: string): Promise<boolean> => {
  const normalized = normalizePhone(phone);
  const { data } = await supabase.from("profiles").select("id").eq("phone", normalized).maybeSingle();
  return !!data;
};

/** Look up email address by registered phone number. Returns null if not found. */
(authApi as any).getEmailByPhone = async (phone: string): Promise<string | null> => {
  const normalized = normalizePhone(phone);
  const { data } = await supabase.from("profiles").select("email").eq("phone", normalized).maybeSingle();
  return (data as any)?.email || null;
};

/** BUG FIX #6: requestPasswordReset was missing — ForgotPassword used authApi as any silently failing. */
(authApi as any).requestPasswordReset = async (email: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Valid email daalo");
  const redirectTo = `${window.location.origin}/reset-password`;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
  if (error) throw new Error(error.message || "Reset link bhejne mein error hua");
};

/** Send OTP to phone for forgot-password flow. */
(authApi as any).sendForgotPasswordPhoneOtp = async (phone: string): Promise<void> => {
  const normalized = normalizePhone(phone);
  const { error } = await supabase.auth.signInWithOtp({ phone: normalized });
  if (error) {
    const m = (error.message || "").toLowerCase();
    if (m.includes("not enabled") || m.includes("phone_provider")) throw new Error("Phone OTP abhi setup nahi hai. Email se reset karo.");
    throw new Error(error.message || "OTP bhejne mein error hua");
  }
};

/**
 * Verify OTP for forgot-password phone flow.
 * On success: user has an active session — call setNewForgotPassword() next.
 */
(authApi as any).verifyForgotPasswordPhoneOtp = async (phone: string, token: string): Promise<void> => {
  const normalized = normalizePhone(phone);
  const { error } = await supabase.auth.verifyOtp({ phone: normalized, token: token.trim(), type: "sms" });
  if (error) throw new Error("OTP galat hai ya expire ho gaya. Dobara try karo.");
  // Session is now active — caller uses setNewForgotPassword() to update password
};

/** Send 6-digit OTP to email for forgot-password flow. */
(authApi as any).sendEmailForgotOtp = async (email: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Valid email daalo");
  const { error } = await supabase.auth.signInWithOtp({ email: cleanEmail, options: { shouldCreateUser: false } });
  if (error) {
    const m = (error.message || "").toLowerCase();
    if (m.includes("not enabled") || m.includes("email_otp") || m.includes("user not found") || m.includes("no user")) {
      // Always show success to avoid revealing registered emails
      return;
    }
    throw new Error(error.message || "OTP bhejne mein error hua");
  }
};

/** Verify email OTP for forgot-password. On success the user has an active session. */
(authApi as any).verifyEmailForgotOtp = async (email: string, token: string): Promise<void> => {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: "email" });
  if (error) throw new Error("OTP galat hai ya expire ho gaya. Dobara try karo.");
};

/** Set new password after OTP verification. Signs out the session after success. */
(authApi as any).setNewForgotPassword = async (newPassword: string): Promise<void> => {
  if (!newPassword || newPassword.length < 6) throw new Error("Password minimum 6 characters ka hona chahiye");
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message || "Password set nahi ho paya");
  await supabase.auth.signOut().catch(() => {});
};

// ──────────────── tournaments ────────────────

function mapTournament(t: any): Tournament {
  // SECURITY: room_id and room_password are NEVER returned from list/get APIs.
  // They are fetched separately via tournamentApi.getRoom(id), which is a
  // SECURITY DEFINER RPC that only returns credentials to joined players or
  // admins. Even if the table-level row is fetched directly, postgres
  // column-level REVOKE prevents these columns from being read by ordinary
  // authenticated users (see migration 001_security_and_stability.sql).
  return {
    id: t.id, name: t.name, mode: t.mode, map: t.map,
    entry_fee: Number(t.entry_fee), prize_pool: Number(t.prize_pool),
    max_slots: t.max_slots, filled_slots: t.filled_slots,
    scheduled_at: t.scheduled_at, status: t.status,
    per_kill_prize: Number(t.per_kill_prize),
    room_id: "", room_password: "",
    created_by: t.created_by, created_at: t.created_at,
    prize_ranks: (t.prize_ranks || []) as PrizeRank[],
    chat_enabled: t.chat_enabled !== false,
    visual_url: t.visual_url || null,
    visual_settings: t.visual_settings ? (t.visual_settings as VisualSettings) : null,
  };
}

// Columns clients are allowed to read directly from the tournaments table.
// (room_id, room_password are intentionally excluded — see security migration.)
const TOURNAMENT_PUBLIC_COLS =
  "id,name,mode,map,entry_fee,prize_pool,max_slots,filled_slots," +
  "scheduled_at,status,per_kill_prize,prize_ranks,chat_enabled," +
  "created_by,created_at,visual_url,visual_settings";

function validateTournamentInput(data: Partial<Tournament>) {
  const name = String(data.name || "").trim();
  const mode = String(data.mode || "squad").trim();
  const map = String(data.map || "Bermuda").trim();
  const entry_fee = Number(data.entry_fee ?? 0);
  const max_slots = Number(data.max_slots ?? 48);
  const per_kill_prize = Number(data.per_kill_prize ?? 5);
  const scheduled_at = String(data.scheduled_at || "").trim();
  const status = (data.status || "upcoming") as Tournament["status"];
  const prize_ranks = (data.prize_ranks || []).filter((r: PrizeRank) => r.prize > 0);
  const rankTotal = prize_ranks.reduce((s, r) => s + r.prize, 0);
  const requestedPrize = Number(data.prize_pool ?? 0);
  const prize_pool = prize_ranks.length > 0 ? rankTotal : requestedPrize > 0 ? requestedPrize : Math.max(0, entry_fee * max_slots);

  if (!name || !mode || !map || !scheduled_at) throw new Error("Missing or invalid tournament fields");
  if (!Number.isFinite(entry_fee) || entry_fee < 0) throw new Error("Entry fee invalid");
  if (!Number.isFinite(max_slots) || max_slots <= 0) throw new Error("Max slots invalid");
  if (!Number.isFinite(prize_pool) || prize_pool < 0) throw new Error("Prize pool invalid");
  if (!Number.isFinite(per_kill_prize) || per_kill_prize < 0) throw new Error("Per kill prize invalid");
  if (!Number.isFinite(new Date(scheduled_at).getTime())) throw new Error("Schedule date invalid");
  for (const r of prize_ranks) {
    if (r.prize < 0) throw new Error("Prize cannot be negative");
    if (r.prize > PRIZE_MAX) throw new Error(`Prize C${r.prize} is too large (max C${PRIZE_MAX.toLocaleString()})`);
    if (r.rank < 1 || r.rank > 10) throw new Error("Rank must be between 1 and 10");
  }

  return {
    name, mode, map, entry_fee, max_slots, per_kill_prize,
    scheduled_at: new Date(scheduled_at).toISOString(), status, prize_ranks, prize_pool,
    room_id: String(data.room_id ?? "").trim(),
    room_password: String(data.room_password ?? "").trim(),
    chat_enabled: data.chat_enabled !== false,
    visual_url: (data as any).visual_url ?? null,
    visual_settings: (data as any).visual_settings ?? null,
  };
}

export const tournamentApi = {
  async list() {
    const { data, error } = await supabase.from("tournaments")
      .select(TOURNAMENT_PUBLIC_COLS).order("scheduled_at", { ascending: true });
    if (error) throw rpcError(error);
    return { tournaments: (data || []).map(mapTournament) };
  },

  async get(id: string) {
    const { data, error } = await supabase.from("tournaments")
      .select(TOURNAMENT_PUBLIC_COLS).eq("id", id).single();
    if (error) throw new Error("Tournament not found");
    return { tournament: mapTournament(data) };
  },

  /**
   * Fetch the room credentials for a tournament. Only returns real values to
   * users who have joined the tournament (or admins). For everyone else the
   * server returns nulls. Uses SECURITY DEFINER RPC `get_tournament_room`.
   */
  async getRoom(id: string): Promise<{ room_id: string; room_password: string }> {
    const { data, error } = await supabase.rpc("get_tournament_room", { p_id: id });
    if (error) throw rpcError(error);
    const row = Array.isArray(data) ? data[0] : data;
    return {
      room_id: row?.room_id || "",
      room_password: row?.room_password || "",
    };
  },

  async create(data: Partial<Tournament>) {
    const v = validateTournamentInput(data);
    // Insert without room fields (column-level REVOKE on insert/update of those).
    const { data: row, error } = await supabase.from("tournaments").insert({
      name: v.name, mode: v.mode, map: v.map, entry_fee: v.entry_fee,
      prize_pool: v.prize_pool, max_slots: v.max_slots, scheduled_at: v.scheduled_at,
      status: v.status, per_kill_prize: v.per_kill_prize,
      prize_ranks: v.prize_ranks, chat_enabled: v.chat_enabled,
      visual_url: v.visual_url || null,
      visual_settings: v.visual_settings || null,
    }).select(TOURNAMENT_PUBLIC_COLS).single();
    if (error) throw rpcError(error);
    // If the admin provided room credentials, set them via the dedicated RPC.
    if (v.room_id || v.room_password) {
      const created: any = row;
      const { error: rErr } = await supabase.rpc("admin_set_tournament_room", {
        p_id: created.id, p_room_id: v.room_id, p_password: v.room_password,
      });
      if (rErr) throw rpcError(rErr);
    }
    return { tournament: mapTournament(row) };
  },

  async update(id: string, data: Partial<Tournament>) {
    const v = validateTournamentInput(data);
    const { data: row, error } = await supabase.from("tournaments").update({
      name: v.name, mode: v.mode, map: v.map, entry_fee: v.entry_fee,
      prize_pool: v.prize_pool, max_slots: v.max_slots, scheduled_at: v.scheduled_at,
      status: v.status, per_kill_prize: v.per_kill_prize,
      prize_ranks: v.prize_ranks, chat_enabled: v.chat_enabled,
      visual_url: v.visual_url || null,
      visual_settings: v.visual_settings || null,
    }).eq("id", id).select(TOURNAMENT_PUBLIC_COLS).single();
    if (error) throw rpcError(error);
    if (v.room_id !== undefined || v.room_password !== undefined) {
      const { error: rErr } = await supabase.rpc("admin_set_tournament_room", {
        p_id: id, p_room_id: v.room_id, p_password: v.room_password,
      });
      if (rErr) throw rpcError(rErr);
    }
    return { tournament: mapTournament(row) };
  },

  async delete(id: string) {
    // First attempt the RPC — if it works (migration applied), great.
    const { error } = await supabase.rpc("admin_delete_tournament", { p_id: id });
    if (!error) return { success: true as const };

    // If RPC failed due to notification type whitelist constraint, do a
    // JS-level multi-step delete that bypasses the broken DB notification.
    const msg = (error.message || "") + (error.details || "") + (error.hint || "");
    const isNotifError = msg.includes("notifications_type_whitelist") || msg.includes("whitelist") || msg.includes("check constraint");
    if (!isNotifError) throw rpcError(error);

    // Step 1: delete chat messages (ignore errors)
    try { await supabase.from("chat_messages").delete().eq("tournament_id", id); } catch {}
    // Step 2: delete announcements
    try { await supabase.from("announcements").delete().eq("tournament_id", id); } catch {}
    // Step 3: delete match results
    try { await supabase.from("match_results").delete().eq("tournament_id", id); } catch {}
    // Step 4: delete reports
    try { await supabase.from("reports").delete().eq("tournament_id", id); } catch {}
    // Step 5: delete tournament entries (refund skipped — admin confirmed)
    try { await supabase.from("tournament_entries").delete().eq("tournament_id", id); } catch {}
    // Step 6: delete the tournament itself
    const { error: delErr } = await supabase.from("tournaments").delete().eq("id", id);
    if (delErr) throw rpcError(delErr);
    return { success: true as const };
  },

  async cancel(id: string, reason: string) {
    // Atomic refund of every participant + status flip + notifications.
    // Backed by admin_cancel_tournament() RPC (migration #002).
    const { data, error } = await supabase.rpc("admin_cancel_tournament", {
      p_id: id, p_reason: reason || "",
    });
    if (error) throw rpcError(error);
    return { success: true as const, refunded_count: (data as any)?.refunded_count ?? 0 };
  },

  async join(id: string) {
    const { data, error } = await supabase.rpc("join_tournament", { p_tournament: id });
    if (error) throw rpcError(error);
    return { registration: { id: data?.entry_id || "", user_id: "", tournament_id: id, registered_at: new Date().toISOString() } as Registration };
  },

  async getRegistrations(id: string) {
    const { data, error } = await supabase.from("tournament_entries")
      .select("id, user_id, tournament_id, registered_at, profiles:profiles!tournament_entries_user_id_fkey(display_name, ff_uid)")
      .eq("tournament_id", id);
    if (error) throw rpcError(error);
    const registrations: Registration[] = (data || []).map((r: any) => ({
      id: r.id, user_id: r.user_id, tournament_id: r.tournament_id,
      registered_at: r.registered_at, display_name: r.profiles?.display_name,
      ff_uid: r.profiles?.ff_uid ?? null,
    }));
    return { registrations };
  },

  async myRegistrations() {
    const uid = await getAuthUserId();
    const { data, error } = await supabase.from("tournament_entries")
      .select("id, user_id, tournament_id, registered_at, tournaments:tournaments!tournament_entries_tournament_id_fkey(name, status, mode, map, scheduled_at, prize_pool, entry_fee)")
      .eq("user_id", uid);
    if (error) throw rpcError(error);
    const registrations: MyRegistration[] = (data || []).filter((r: any) => r.tournaments).map((r: any) => ({
      id: r.id, user_id: r.user_id, tournament_id: r.tournament_id, registered_at: r.registered_at,
      tournament_name: r.tournaments.name, tournament_status: r.tournaments.status,
      mode: r.tournaments.mode, map: r.tournaments.map, scheduled_at: r.tournaments.scheduled_at,
      prize_pool: Number(r.tournaments.prize_pool), entry_fee: Number(r.tournaments.entry_fee),
    }));
    return { registrations };
  },
};

// ──────────────── wallet ────────────────

export const walletApi = {
  async get() {
    const uid = await getAuthUserId();
    console.log("[fearplay api] walletApi.get start, uid:", uid);
    // No artificial timeout — slow networks should retry, not hard-fail.
    const [w, t] = await Promise.all([
      supabase.from("wallets").select("*").eq("user_id", uid).maybeSingle(),
      supabase.from("wallet_transactions").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
    ]);
    console.log("[fearplay api] walletApi.get response:", { walletErr: w.error, txErr: t.error, balance: w.data?.balance });
    if (w.error) throw rpcError(w.error);
    if (t.error) throw rpcError(t.error);
    const wallet: Wallet = w.data
      ? {
          id: w.data.id, user_id: w.data.user_id,
          balance: Number(w.data.balance),
          winning_balance: w.data.winning_balance !== undefined ? Number(w.data.winning_balance) : undefined,
          bonus_balance:   w.data.bonus_balance   !== undefined ? Number(w.data.bonus_balance)   : undefined,
          updated_at: w.data.updated_at,
        }
      : { id: "", user_id: uid, balance: 0, winning_balance: 0, bonus_balance: 0, updated_at: new Date().toISOString() };
    const transactions: Transaction[] = (t.data || []).map((x: any) => ({
      id: x.id, user_id: x.user_id, type: x.type, amount: Number(x.amount),
      description: x.description, created_at: x.created_at,
    }));
    return { wallet, transactions };
  },

  async uploadWalletProof(file: File, folder: "deposits" | "withdrawals"): Promise<string> {
    // FIX #10 — Wallet proof bucket is PRIVATE. Signed URL is mandatory.
    // No public URL fallback — if signing fails, the upload is blocked.
    const uid = await getAuthUserId();
    const raw = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const ext = raw || "jpg";
    const path = `${folder}/${uid}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("wallet-proofs")
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type || "image/jpeg" });
    if (error) throw new Error(`Screenshot upload fail ho gaya: ${error.message}. Supabase Storage mein 'wallet-proofs' bucket bana lo (private, RLS: only owner can insert).`);
    // Private bucket — signed URL REQUIRED. No public URL fallback (security).
    const { data: signedData, error: signErr } = await supabase.storage
      .from("wallet-proofs")
      .createSignedUrl(path, 60 * 60 * 24 * 30); // 30-day signed link
    if (signErr || !signedData?.signedUrl) {
      throw new Error(
        `Proof URL generate nahi ho paya: ${signErr?.message || "signed URL empty"}. ` +
        `'wallet-proofs' bucket ki RLS policy check karo — sirf private buckets ke saath kaam karta hai.`
      );
    }
    return signedData.signedUrl;
  },

  async depositConfig(amount: number) {
    if (!Number.isFinite(amount) || amount < 10) throw new Error("Minimum deposit C10 Coins");
    return {
      deposit: {
        upi_id: DEPOSIT_UPI_ID, payee_name: "FEARPLAY", amount, currency: "INR",
        upi_uri: `upi://pay?pa=${encodeURIComponent(DEPOSIT_UPI_ID)}&pn=FEARPLAY&am=${encodeURIComponent(String(amount))}&cu=INR`,
      },
    };
  },

  async depositRequest(amount: number, utr_number: string, captchaToken: string, proofFile?: File) {
    if (!utr_number.trim()) throw new Error("UTR number required");
    if (!proofFile) throw new Error("Payment screenshot required hai — proof upload karo");
    // FIX #10 — Step 1: Upload proof FIRST. Hard-fails if bucket or signing fails.
    const proofUrl = await walletApi.uploadWalletProof(proofFile, "deposits");
    // Step 2: Try to pass proof_url directly to the deposit RPC (avoids separate update)
    const uid = await getAuthUserId();
    let rpcData: unknown = null;
    const { data: rpcResult, error: rpcErr } = await supabase.rpc("create_deposit_request", {
      p_amount: amount, p_utr: utr_number.trim(), p_captcha_token: captchaToken,
    });
    if (rpcErr) throw rpcError(rpcErr);
    rpcData = rpcResult;
    // Step 3: Attach proof_url to correct row (matched by UTR + user_id — no latest-row ambiguity)
    // This is safe because UTR is unique per user_id in the DB (enforced by RPC).
    const { data: row, error: rowErr } = await supabase
      .from("deposit_requests")
      .update({ proof_url: proofUrl } as any)
      .eq("user_id", uid)
      .eq("utr_number", utr_number.trim())
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (rowErr) {
      // Update failed but RPC succeeded — non-fatal (request already created)
      console.warn("depositRequest: proof_url attach fail — request still created", rowErr.message);
    }
    const finalRow = row || (rpcData as DepositRequest | null) || ({ proof_url: proofUrl } as DepositRequest);
    return { request: { ...finalRow, proof_url: proofUrl } as DepositRequest };
  },

  async withdrawalRequest(amount: number, upi_id: string, captchaToken: string) {
    const { error } = await supabase.rpc("create_withdrawal_request", { p_amount: amount, p_upi: upi_id.trim(), p_captcha_token: captchaToken });
    if (error) throw rpcError(error);
    const uid = await getAuthUserId();
    const { data } = await supabase.from("withdrawal_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return { request: data as WithdrawalRequest };
  },

  async getRequests() {
    const uid = await getAuthUserId();
    const [d, w] = await Promise.all([
      supabase.from("deposit_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
      supabase.from("withdrawal_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
    ]);
    if (d.error) throw rpcError(d.error);
    if (w.error) throw rpcError(w.error);
    return { deposits: (d.data || []) as DepositRequest[], withdrawals: (w.data || []) as WithdrawalRequest[] };
  },

  /** Claim ₹2 signup welcome bonus — idempotent, only granted once per user. */
  async claimSignupBonus(): Promise<{ granted: boolean; amount: number }> {
    try {
      const { data, error } = await supabase.rpc("claim_signup_bonus");
      if (error) {
        // If RPC not yet deployed, silently skip
        if ((error.message || "").includes("does not exist") || (error.message || "").includes("PGRST")) return { granted: false, amount: 0 };
        throw rpcError(error);
      }
      return (data as { granted: boolean; amount: number }) || { granted: false, amount: 0 };
    } catch {
      return { granted: false, amount: 0 };
    }
  },
};

// ──────────────── leaderboard / stats ────────────────

export const leaderboardApi = {
  async list() {
    const { data, error } = await supabase.from("leaderboard_entries")
      .select("*, profiles:profiles!leaderboard_entries_user_id_fkey(display_name, ff_uid, photo_url, is_admin)")
      .order("total_points", { ascending: false });
    if (error) throw rpcError(error);
    const leaderboard: LeaderboardEntry[] = (data || [])
      .filter((e: any) => e.profiles && !e.profiles.is_admin)
      .map((e: any) => ({
        id: e.id, user_id: e.user_id,
        display_name: e.profiles.display_name, ff_uid: e.profiles.ff_uid ?? null,
        photo_url: e.profiles.photo_url || "",
        total_kills: e.total_kills, total_wins: e.total_wins, total_points: e.total_points,
        matches_played: e.matches_played, updated_at: e.updated_at,
      }))
      .sort((a, b) => b.total_points - a.total_points || b.total_wins - a.total_wins || b.total_kills - a.total_kills || a.display_name.localeCompare(b.display_name));
    return { leaderboard };
  },

  async walletRanking(period: "today" | "weekly" | "monthly") {
    const n = new Date();
    const startDate = period === "today" ? new Date(n.getFullYear(), n.getMonth(), n.getDate())
      : period === "weekly" ? new Date(n.getTime() - 7 * 86400000)
      : new Date(n.getFullYear(), n.getMonth(), 1);

    const [profilesRes, walletsRes, txRes] = await Promise.all([
      supabase.from("profiles").select("id, display_name, photo_url, role").eq("role", "user"),
      supabase.from("wallets").select("user_id, balance"),
      supabase.from("wallet_transactions").select("user_id, type, amount, created_at").gte("created_at", startDate.toISOString()).in("type", ["prize", "deposit"]),
    ]);
    if (profilesRes.error) throw rpcError(profilesRes.error);
    if (walletsRes.error) throw rpcError(walletsRes.error);
    if (txRes.error) throw rpcError(txRes.error);

    const balByUser = new Map<string, number>();
    (walletsRes.data || []).forEach((w: any) => balByUser.set(w.user_id, Number(w.balance)));
    const earnedByUser = new Map<string, number>();
    (txRes.data || []).forEach((t: any) => earnedByUser.set(t.user_id, (earnedByUser.get(t.user_id) || 0) + Number(t.amount)));

    const ranking = (profilesRes.data || []).map((u: any) => ({
      id: u.id, display_name: u.display_name, photo_url: u.photo_url || "",
      balance: balByUser.get(u.id) || 0, period_earned: earnedByUser.get(u.id) || 0,
    })).sort((a, b) => b.balance - a.balance || b.period_earned - a.period_earned);
    return { ranking };
  },
};

export const statsApi = {
  async public() {
    const [p, t] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user"),
      supabase.from("tournaments").select("prize_pool"),
    ]);
    const total_players = p.count || 0;
    const total_matches = (t.data || []).length;
    const total_prize_pool = (t.data || []).reduce((s: number, x: any) => s + Number(x.prize_pool), 0);
    return { stats: { total_players, total_matches, total_prize_pool } as PublicStats };
  },
};

// ──────────────── admin ────────────────

export const adminApi = {
  async getUsers() {
    // Return ALL profiles (incl. staff) so role-management UI can show them.
    // The is_admin=false filter previously hid admins from the players list,
    // which broke the role hierarchy controls added in migration 007.
    const [profRes, walletRes, entryRes] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      supabase.from("wallets").select("user_id, balance"),
      supabase.from("tournament_entries").select("user_id"),
    ]);
    if (profRes.error) throw rpcError(profRes.error);
    if (walletRes.error) throw rpcError(walletRes.error);
    if (entryRes.error) throw rpcError(entryRes.error);
    const balMap = new Map<string, number>();
    (walletRes.data || []).forEach((w: any) => balMap.set(w.user_id, Number(w.balance)));
    const cntMap = new Map<string, number>();
    (entryRes.data || []).forEach((e: any) => cntMap.set(e.user_id, (cntMap.get(e.user_id) || 0) + 1));
    const users: AdminUser[] = (profRes.data || []).map((p: any) => ({
      ...profileToUser(p),
      balance: balMap.get(p.id) || 0,
      registrations: cntMap.get(p.id) || 0,
    }));
    return { users };
  },

  async getStats() {
    const now60Iso = new Date(Date.now() - 60_000).toISOString();
    const todayIso = (() => { const d = new Date(); d.setHours(0,0,0,0); return d.toISOString(); })();
    // q() wraps a Supabase PromiseLike as a real Promise so .catch() works.
    // On failure returns a safe fallback object that downstream code treats as empty.
    const q = (p: PromiseLike<any>): Promise<any> => Promise.resolve(p).catch(() => ({ data: null, error: null, count: null }));
    const [tot, online, today, ts, regs, deps, wds] = await Promise.all([
      q(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user")),
      q(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user").gte("last_active", now60Iso)),
      q(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user").gte("last_active", todayIso)),
      q(supabase.from("tournaments").select("status, prize_pool")),
      q(supabase.from("tournament_entries").select("id", { count: "exact", head: true })),
      q(supabase.from("deposit_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
      q(supabase.from("withdrawal_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
    ]);
    const tournaments = ts.data || [];
    return {
      total_players: tot.count || 0,
      online_players: online.count || 0,
      active_today: today.count || 0,
      total_tournaments: tournaments.length,
      live_tournaments: tournaments.filter((t: any) => t.status === "live").length,
      upcoming_tournaments: tournaments.filter((t: any) => t.status === "upcoming").length,
      total_registrations: regs.count || 0,
      total_prize: tournaments.reduce((s: number, t: any) => s + Number(t.prize_pool), 0),
      pending_deposits: deps.count || 0,
      pending_withdrawals: wds.count || 0,
    };
  },

  async getDepositRequests() {
    const { data, error } = await supabase.from("deposit_requests")
      .select("*, profiles:profiles!deposit_requests_user_id_fkey(display_name, email)")
      .order("created_at", { ascending: false });
    if (error) throw rpcError(error);
    const requests: AdminDepositRequest[] = (data || []).map((r: any) => ({
      id: r.id, user_id: r.user_id, amount: Number(r.amount), utr_number: r.utr_number,
      status: r.status, created_at: r.created_at, proof_url: r.proof_url || "",
      display_name: r.profiles?.display_name || "Player", email: r.profiles?.email || "",
    }));
    return { requests };
  },
  async approveDeposit(id: string) {
    const { error } = await supabase.rpc("admin_approve_deposit", { p_id: id });
    if (error) throw rpcError(error);
    return { success: true as const };
  },
  async rejectDeposit(id: string) {
    const { error } = await supabase.rpc("admin_reject_deposit", { p_id: id });
    if (error) throw rpcError(error);
    return { success: true as const };
  },

  async getWithdrawalRequests() {
    // Try with bank_qr_url join first (needs migration). If column missing, fallback to basic join.
    let res = await supabase.from("withdrawal_requests")
      .select("*, profiles:profiles!withdrawal_requests_user_id_fkey(display_name, email, bank_qr_url)")
      .order("created_at", { ascending: false });
    if (res.error && /bank_qr_url|column.*does not exist/i.test(res.error.message || "")) {
      res = await supabase.from("withdrawal_requests")
        .select("*, profiles:profiles!withdrawal_requests_user_id_fkey(display_name, email)")
        .order("created_at", { ascending: false });
    }
    if (res.error) throw rpcError(res.error);
    const requests: AdminWithdrawalRequest[] = ((res.data) || []).map((r: any) => ({
      id: r.id, user_id: r.user_id, amount: Number(r.amount), upi_id: r.upi_id,
      status: r.status, created_at: r.created_at,
      paid_utr: r.paid_utr || "", paid_proof_url: r.paid_proof_url || "",
      display_name: r.profiles?.display_name || "Player", email: r.profiles?.email || "",
      bank_qr_url: r.profiles?.bank_qr_url || "",
      payment_initiated_at: r.payment_initiated_at || null,
      paid_at: r.paid_at || null,
      paid_by: r.paid_by || null,
    }));
    return { requests };
  },
  async approveWithdrawal(id: string) {
    const { error } = await supabase.rpc("admin_approve_withdrawal", { p_id: id });
    if (error) throw rpcError(error);
    return { success: true as const };
  },
  async rejectWithdrawal(id: string) {
    const { error } = await supabase.rpc("admin_reject_withdrawal", { p_id: id });
    if (error) throw rpcError(error);
    return { success: true as const };
  },

  async manualWallet(userId: string, amount: number, type: string, description?: string) {
    const { data, error } = await supabase.rpc("admin_manual_wallet", {
      p_user: userId, p_amount: amount, p_type: type, p_desc: description || "",
    });
    if (error) throw rpcError(error);
    const balance = data?.balance ?? 0;
    return { wallet: { id: "", user_id: userId, balance, updated_at: new Date().toISOString() } as Wallet };
  },

  /**
   * manualWalletV2 — supports balance_type ('winning' | 'bonus').
   * Falls back to legacy manualWallet if new RPC not yet deployed.
   */
  async manualWalletV2(userId: string, amount: number, type: string, description: string, balanceType: "winning" | "bonus" | "deposit" = "deposit") {
    // Try new RPC first
    const { data, error } = await supabase.rpc("admin_manual_wallet_v2", {
      p_user: userId, p_amount: amount, p_type: type,
      p_desc: description || "", p_balance_type: balanceType,
    });
    if (!error) {
      const balance = (data as any)?.balance ?? 0;
      return { wallet: { id: "", user_id: userId, balance, updated_at: new Date().toISOString() } as Wallet };
    }
    // Fallback to legacy RPC (ignores balanceType)
    if ((error.message || "").includes("does not exist") || (error.message || "").includes("PGRST")) {
      return adminApi.manualWallet(userId, amount, type, description);
    }
    throw rpcError(error);
  },

  /** Admin grants game_id or kyc bonus to a user. */
  async grantBonus(userId: string, bonusType: "game_id" | "kyc"): Promise<{ granted: boolean; amount: number }> {
    try {
      const { data, error } = await supabase.rpc("admin_grant_bonus", {
        p_user_id: userId, p_bonus_type: bonusType,
      });
      if (error) {
        if ((error.message || "").includes("does not exist") || (error.message || "").includes("PGRST")) return { granted: false, amount: 0 };
        throw rpcError(error);
      }
      return (data as { granted: boolean; amount: number }) || { granted: false, amount: 0 };
    } catch {
      return { granted: false, amount: 0 };
    }
  },

  async getWallet(userId: string) {
    const { data, error } = await supabase.from("wallets").select("*").eq("user_id", userId).maybeSingle();
    if (error) throw rpcError(error);
    return { wallet: (data || { id: "", user_id: userId, balance: 0, updated_at: new Date().toISOString() }) as Wallet };
  },

  async updateLeaderboard(userId: string, stats: { total_kills: number; total_wins: number; total_points: number; matches_played: number }) {
    const { error } = await supabase.rpc("admin_update_leaderboard", {
      p_user: userId, p_kills: stats.total_kills, p_wins: stats.total_wins,
      p_points: stats.total_points, p_matches: stats.matches_played,
    });
    if (error) throw rpcError(error);
    const { data } = await supabase.from("leaderboard_entries")
      .select("*, profiles:profiles!leaderboard_entries_user_id_fkey(display_name, ff_uid, photo_url)")
      .eq("user_id", userId).single();
    const entry: LeaderboardEntry = {
      id: data.id, user_id: data.user_id,
      display_name: data.profiles?.display_name || "", ff_uid: data.profiles?.ff_uid ?? null,
      photo_url: data.profiles?.photo_url || "", total_kills: data.total_kills,
      total_wins: data.total_wins, total_points: data.total_points,
      matches_played: data.matches_played, updated_at: data.updated_at,
    };
    return { entry };
  },

  async banUser(userId: string) {
    const { error } = await supabase.from("profiles").update({ is_banned: true }).eq("id", userId);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async unbanUser(userId: string) {
    const { error } = await supabase.from("profiles").update({ is_banned: false }).eq("id", userId);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async muteUser(userId: string) {
    const { error } = await supabase.from("profiles").update({ is_muted: true }).eq("id", userId);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async unmuteUser(userId: string) {
    const { error } = await supabase.from("profiles").update({ is_muted: false }).eq("id", userId);
    if (error) throw rpcError(error); return { success: true as const };
  },

  async setChatEnabled(tournamentId: string, enabled: boolean) {
    const { error } = await supabase.from("tournaments").update({ chat_enabled: enabled }).eq("id", tournamentId);
    if (error) throw rpcError(error); return { success: true as const };
  },

  async getAuditLogs(limit = 200) {
    const { data, error } = await supabase
      .from("audit_logs")
      .select("id, action, target_id, note, created_at, admin_id, profiles:profiles!audit_logs_admin_id_fkey(display_name)")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) {
      // Graceful: table may not exist yet
      return { logs: [] as Array<{ id: string; action: string; target_id: string | null; note: string | null; created_at: string; admin_name: string | null }> };
    }
    const logs = (data || []).map((l: any) => ({
      id: l.id,
      action: l.action,
      target_id: l.target_id || null,
      note: l.note || null,
      created_at: l.created_at,
      admin_name: (l.profiles as any)?.display_name || null,
    }));
    return { logs };
  },

  async sendNotificationToSelected(userIds: string[], title: string, body: string) {
    if (!title.trim() || !body.trim()) throw new Error("Title and body required");
    const ids = [...new Set(userIds)].filter(Boolean);
    if (!ids.length) throw new Error("No users selected");
    const rows = ids.map(uid => ({ user_id: uid, type: "admin_message", title: title.trim(), body: body.trim() }));
    const { error } = await supabase.from("notifications").insert(rows);
    if (error) throw rpcError(error);
    return { success: true as const };
  },
};

// ──────────────── chat ────────────────

const chatCooldowns = new Map<string, number>();
const chatLastText = new Map<string, string>();

export const chatMessagesApi = {
  async list(tournamentId: string) {
    const { data, error } = await supabase.from("chat_messages")
      .select("*").eq("tournament_id", tournamentId)
      .order("created_at", { ascending: false }).limit(CHAT_MSG_LIMIT);
    if (error) throw rpcError(error);
    const messages: ChatMessage[] = (data || []).reverse().map((m: any) => ({
      id: m.id, tournament_id: m.tournament_id, user_id: m.user_id,
      display_name: m.display_name, text: m.text, pinned: m.pinned, created_at: m.created_at,
    }));
    return { messages };
  },

  async send(tournamentId: string, text: string) {
    const uid = await getAuthUserId();
    const trimmed = text.trim();
    if (!trimmed) throw new Error("Message empty hai");
    if (trimmed.length > 200) throw new Error("Message bahut lamba hai (max 200 chars)");

    const now_ms = Date.now();
    const lastSent = chatCooldowns.get(uid) || 0;
    if (now_ms - lastSent < 2500) throw new Error("Thoda ruko, ek baar mein bahut fast message mat bhejo");

    const lastText = chatLastText.get(uid) || "";
    if (lastText === trimmed) throw new Error("Same message dobara mat bhejo");

    const filtered = filterChatText(trimmed);
    const { data, error } = await supabase.rpc("send_chat_message", { p_tournament: tournamentId, p_text: filtered });
    if (error) throw rpcError(error);
    chatCooldowns.set(uid, now_ms);
    chatLastText.set(uid, trimmed);

    const message: ChatMessage = {
      id: data?.id || "", tournament_id: tournamentId, user_id: uid,
      display_name: "", text: filtered, pinned: false, created_at: new Date().toISOString(),
    };
    return { message };
  },

  async deleteMessage(messageId: string) {
    const { error } = await supabase.from("chat_messages").delete().eq("id", messageId);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async clearChat(tournamentId: string) {
    const { error } = await supabase.from("chat_messages").delete().eq("tournament_id", tournamentId);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async pinMessage(messageId: string) {
    const { error } = await supabase.from("chat_messages").update({ pinned: true }).eq("id", messageId);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async unpinMessage(messageId: string) {
    const { error } = await supabase.from("chat_messages").update({ pinned: false }).eq("id", messageId);
    if (error) throw rpcError(error); return { success: true as const };
  },
};

// ──────────────── notifications ────────────────

export const notificationApi = {
  async getMyNotifications() {
    const uid = await getAuthUserId();
    const { data, error } = await supabase.from("notifications")
      .select("*").eq("user_id", uid)
      .order("created_at", { ascending: false }).limit(NOTIF_LIMIT);
    if (error) throw rpcError(error);
    return { notifications: (data || []) as Notification[] };
  },
  async markRead(id: string) {
    const { error } = await supabase.from("notifications").update({ read: true }).eq("id", id);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async markAllRead() {
    const uid = await getAuthUserId();
    const { error } = await supabase.from("notifications").update({ read: true }).eq("user_id", uid);
    if (error) throw rpcError(error); return { success: true as const };
  },
  async clearAll() {
    const uid = await getAuthUserId();
    const { error } = await supabase.from("notifications").delete().eq("user_id", uid);
    if (error) throw rpcError(error); return { success: true as const };
  },

  async sendToUser(userId: string, title: string, body: string) {
    if (!title.trim() || !body.trim()) throw new Error("Title and body required");
    const { error } = await supabase.from("notifications").insert({
      user_id: userId, type: "admin_message", title: title.trim(), body: body.trim(),
    });
    if (error) throw rpcError(error); return { success: true as const };
  },
  async sendToAll(title: string, body: string) {
    if (!title.trim() || !body.trim()) throw new Error("Title and body required");
    const { data, error } = await supabase.from("profiles").select("id").eq("is_admin", false);
    if (error) throw rpcError(error);
    const rows = (data || []).map((u: any) => ({
      user_id: u.id, type: "admin_broadcast", title: title.trim(), body: body.trim(),
    }));
    if (rows.length) {
      const { error: insErr } = await supabase.from("notifications").insert(rows);
      if (insErr) throw rpcError(insErr);
    }
    return { success: true as const };
  },
  async sendToTournamentPlayers(tournamentId: string, title: string, body: string) {
    if (!title.trim() || !body.trim()) throw new Error("Title and body required");
    const { data, error } = await supabase.from("tournament_entries").select("user_id").eq("tournament_id", tournamentId);
    if (error) throw rpcError(error);
    const ids = [...new Set((data || []).map((e: any) => e.user_id))];
    if (ids.length) {
      const rows = ids.map(uid => ({ user_id: uid, type: "tournament_alert", title: title.trim(), body: body.trim() }));
      const { error: insErr } = await supabase.from("notifications").insert(rows);
      if (insErr) throw rpcError(insErr);
    }
    return { success: true as const };
  },
};

// ──────────────── announcements (chatApi) ────────────────

export const chatApi = {
  async getAnnouncements(tournamentId: string) {
    const { data, error } = await supabase.from("announcements")
      .select("*").eq("tournament_id", tournamentId)
      .order("created_at", { ascending: false });
    if (error) throw rpcError(error);
    return { announcements: (data || []) as Announcement[] };
  },
  async postAnnouncement(tournamentId: string, message: string) {
    const msg = message.trim();
    if (!msg) throw new Error("Message empty hai");
    const { data, error } = await supabase.from("announcements")
      .insert({ tournament_id: tournamentId, message: msg }).select("*").single();
    if (error) throw rpcError(error);
    // Best-effort notify joined players (admin can do this via RLS)
    try {
      const t = await supabase.from("tournaments").select("name").eq("id", tournamentId).single();
      const players = await supabase.from("tournament_entries").select("user_id").eq("tournament_id", tournamentId);
      const ids = [...new Set((players.data || []).map((e: any) => e.user_id))];
      if (ids.length) {
        await supabase.from("notifications").insert(ids.map(uid => ({
          user_id: uid, type: "announcement", title: t.data?.name || "Tournament", body: msg,
        })));
      }
    } catch { /* non-fatal */ }
    return { announcement: data as Announcement };
  },
  async deleteAnnouncement(id: string) {
    const { error } = await supabase.from("announcements").delete().eq("id", id);
    if (error) throw rpcError(error); return { success: true as const };
  },
};

// ──────────────── results ────────────────

export const resultsApi = {
  async getResults(tournamentId: string) {
    const { data, error } = await supabase.from("match_results")
      .select("*").eq("tournament_id", tournamentId).order("rank", { ascending: true });
    if (error) throw rpcError(error);
    return { results: (data || []).map((r: any) => ({
      id: r.id, tournament_id: r.tournament_id, rank: r.rank,
      display_name: r.display_name, ff_uid: r.ff_uid || "",
      kills: r.kills, points: r.points, prize: Number(r.prize), created_at: r.created_at,
    })) as TournamentResult[] };
  },
  async saveResult(data: Omit<TournamentResult, "id" | "created_at">) {
    if (data.prize < 0) throw new Error("Prize cannot be negative");
    if (data.prize > PRIZE_MAX) throw new Error(`Prize too large (max C${PRIZE_MAX.toLocaleString()})`);
    if (data.rank < 1) throw new Error("Rank must be positive");
    const { error } = await supabase.rpc("admin_save_result", {
      p_tournament: data.tournament_id, p_rank: data.rank,
      p_display_name: data.display_name, p_ff_uid: data.ff_uid || "",
      p_kills: data.kills, p_points: data.points, p_prize: data.prize,
    });
    if (error) throw rpcError(error);
    return { success: true as const };
  },
  async deleteResult(id: string) {
    const { error } = await supabase.from("match_results").delete().eq("id", id);
    if (error) throw rpcError(error); return { success: true as const };
  },
};

// ──────────────── reports ────────────────

export const reportApi = {
  async submitReport(tournamentId: string, reportedUid: string, reason: string, proofUrl?: string) {
    const uid = await getAuthUserId();
    const ru = reportedUid.trim(); const rr = reason.trim();
    if (!ru) throw new Error("Reported UID required");
    if (!rr) throw new Error("Reason required");
    const insertRow: Record<string, unknown> = { reporter_id: uid, tournament_id: tournamentId, reported_uid: ru, reason: rr };
    if (proofUrl) insertRow.proof_url = proofUrl;
    let { data, error } = await supabase.from("reports").insert(insertRow).select("*").single();
    // Graceful fallback if proof_url column doesn't exist yet (pre-migration)
    if (error && proofUrl && /proof_url/i.test(error.message || "")) {
      delete insertRow.proof_url;
      const retry = await supabase.from("reports").insert(insertRow).select("*").single();
      data = retry.data; error = retry.error;
    }
    if (error) {
      if ((error.message || "").includes("duplicate")) throw new Error("Is player ko is tournament mein already report kar chuke ho");
      throw rpcError(error);
    }
    return { report: data as AntiCheatReport };
  },
  async getReports() {
    const { data, error } = await supabase.from("reports")
      .select("*, profiles:profiles!reports_reporter_id_fkey(display_name)")
      .order("created_at", { ascending: false });
    if (error) throw rpcError(error);
    const reports = (data || []).map((r: any) => ({
      id: r.id, reporter_id: r.reporter_id, tournament_id: r.tournament_id,
      reported_uid: r.reported_uid, reason: r.reason, status: r.status, created_at: r.created_at,
      reporter_name: r.profiles?.display_name || "Player",
    }));
    return { reports };
  },
  async updateReport(id: string, status: "reviewed" | "dismissed") {
    const { error } = await supabase.from("reports").update({ status }).eq("id", id);
    if (error) throw rpcError(error); return { success: true as const };
  },
};

// ──────────────── kyc ────────────────

export interface KycPayout {
  bank_first_name?: string;
  bank_last_name?: string;
  bank_upi_id?: string;
  bank_qr_url?: string;
}

export const kycApi = {
  async submitKyc(ff_uid: string, payout?: KycPayout) {
    const uid = await getAuthUserId();
    const { data: prof } = await supabase.from("profiles").select("kyc_status").eq("id", uid).single();
    if (prof?.kyc_status === "verified") throw new Error("KYC pehle se verified hai");
    if (prof?.kyc_status === "pending") throw new Error("KYC pending hai");
    if (!ff_uid.trim()) throw new Error("Free Fire UID required");
    const update: Record<string, unknown> = { kyc_status: "pending", ff_uid: ff_uid.trim() };
    if (payout) {
      if (payout.bank_first_name !== undefined) update.bank_first_name = payout.bank_first_name.trim() || null;
      if (payout.bank_last_name  !== undefined) update.bank_last_name  = payout.bank_last_name.trim()  || null;
      if (payout.bank_upi_id     !== undefined) update.bank_upi_id     = payout.bank_upi_id.trim()     || null;
      if (payout.bank_qr_url     !== undefined) update.bank_qr_url     = payout.bank_qr_url            || null;
    }
    const { error } = await supabase.from("profiles").update(update).eq("id", uid);
    if (error) {
      // Graceful fallback if bank columns don't exist yet (migration not run)
      if (/column .* does not exist/i.test(error.message)) {
        const { error: e2 } = await supabase.from("profiles")
          .update({ kyc_status: "pending", ff_uid: ff_uid.trim() }).eq("id", uid);
        if (e2) throw rpcError(e2);
      } else {
        throw rpcError(error);
      }
    }
    // Verify the update actually saved (catches silent RLS failures)
    const { data: verify } = await supabase.from("profiles").select("kyc_status").eq("id", uid).single();
    if (verify?.kyc_status !== "pending") {
      throw new Error("KYC update save nahi hua — profile refresh karein. Agar issue rahe to admin se contact karo.");
    }
    return { status: "pending" as const };
  },
  async getMyKyc() {
    const uid = await getAuthUserId();
    // Try with bank columns; fall back if migration not run
    let { data, error } = await supabase.from("profiles")
      .select("kyc_status, ff_uid, bank_first_name, bank_last_name, bank_upi_id, bank_qr_url")
      .eq("id", uid).single();
    if (error && /column .* does not exist/i.test(error.message)) {
      const r = await supabase.from("profiles").select("kyc_status, ff_uid").eq("id", uid).single();
      data = r.data as any; error = r.error;
    }
    if (error) throw rpcError(error);
    return {
      kyc_status: (data?.kyc_status || "none") as "none"|"pending"|"verified"|"rejected",
      ff_uid: data?.ff_uid ?? null,
      bank_first_name: (data as any)?.bank_first_name ?? null,
      bank_last_name:  (data as any)?.bank_last_name  ?? null,
      bank_upi_id:     (data as any)?.bank_upi_id     ?? null,
      bank_qr_url:     (data as any)?.bank_qr_url     ?? null,
    };
  },
  async adminApprove(userId: string) {
    // Uses the new RPC: it sets kyc_status='verified', credits the welcome
    // bonus the very first time, and writes the notification + admin log
    // atomically. Falls back to the old direct-update if the RPC isn't
    // available yet (i.e. migration #002 not applied).
    const { error } = await supabase.rpc("admin_verify_kyc", { p_user: userId });
    if (error) {
      console.warn("[fearplay api] admin_verify_kyc RPC failed, falling back:", error.message);
      const { error: e2 } = await supabase.from("profiles").update({ kyc_status: "verified" }).eq("id", userId);
      if (e2) throw rpcError(e2);
      await supabase.from("notifications").insert({
        user_id: userId, type: "kyc_verified", title: "KYC Verified!", body: "Aapka KYC verify ho gaya hai.",
      });
    }
    return { success: true as const };
  },
  async adminReject(userId: string) {
    const { error } = await supabase.from("profiles").update({ kyc_status: "rejected" }).eq("id", userId);
    if (error) throw rpcError(error);
    await supabase.from("notifications").insert({
      user_id: userId, type: "kyc_rejected", title: "KYC Rejected", body: "Aapka KYC reject ho gaya. Dobara submit karo.",
    });
    return { success: true as const };
  },
  async getAllPending() {
    // Try RPC first — bypasses RLS so admin can see all pending requests
    try {
      const { data, error } = await supabase.rpc("admin_get_pending_kyc");
      if (!error && Array.isArray(data)) return { users: data };
    } catch { /* fall through to direct query */ }

    // Direct query fallback (works if RLS allows or no RLS set)
    const { data, error } = await supabase.from("profiles")
      .select("id, display_name, ff_uid, email, bank_first_name, bank_last_name, bank_upi_id, bank_qr_url")
      .eq("kyc_status", "pending");
    if (error && /column .* does not exist/i.test(error.message)) {
      const r = await supabase.from("profiles").select("id, display_name, ff_uid, email").eq("kyc_status", "pending");
      if (r.error) throw rpcError(r.error);
      return { users: r.data || [] };
    }
    if (error) throw rpcError(error);
    return { users: data || [] };
  },
  async getAllKyc() {
    const { data, error } = await supabase.from("profiles")
      .select("id, display_name, ff_uid, email, kyc_status, bank_first_name, bank_last_name, bank_upi_id, bank_qr_url")
      .in("kyc_status", ["pending", "verified", "rejected"])
      .order("created_at", { ascending: false });
    if (error && /column .* does not exist/i.test(error.message)) {
      const r = await supabase.from("profiles")
        .select("id, display_name, ff_uid, email, kyc_status")
        .in("kyc_status", ["pending", "verified", "rejected"])
        .order("created_at", { ascending: false });
      if (r.error) throw rpcError(r.error);
      return { users: r.data || [] };
    }
    if (error) throw rpcError(error);
    return { users: (data || []) as Array<{id:string;display_name:string;ff_uid:string|null;email:string;kyc_status:string;bank_first_name?:string|null;bank_last_name?:string|null;bank_upi_id?:string|null;bank_qr_url?:string|null}> };
  },
  async adminRejectWithReason(userId: string, reason: string) {
    const { error } = await supabase.from("profiles").update({ kyc_status: "rejected" }).eq("id", userId);
    if (error) throw rpcError(error);
    const body = reason.trim() ? `Reason: ${reason.trim()}` : "Dobara submit karo.";
    await supabase.from("notifications").insert({
      user_id: userId, type: "kyc_rejected", title: "KYC Rejected", body,
    });
    return { success: true as const };
  },

  async cancelKyc() {
    const uid = await getAuthUserId();
    const { error } = await supabase.from("profiles")
      .update({ kyc_status: "none" })
      .eq("id", uid);
    if (error) throw rpcError(error);
    // Verify the cancel actually worked (catches silent RLS failures)
    const { data: check } = await supabase.from("profiles").select("kyc_status").eq("id", uid).single();
    if (check?.kyc_status === "pending") {
      throw new Error("KYC cancel nahi ho paya — admin se contact karo ya baad mein try karo.");
    }
    return { success: true as const };
  },
};

// ──────────────── sync (no-op now — Supabase is the source of truth) ────────────────

export const syncApi = {
  exportData() { return "{}"; },
  importData(_jsonStr: string) {
    throw new Error("Import disabled — data ab Supabase pe hai");
  },
};

export const securityApi = {
  async recordDeviceSignal(signal: string) {
    const { data, error } = await supabase.rpc("record_device_signal", { p_signal: signal, p_source: "web" });
    if (error) throw rpcError(error);
    return data as { accounts?: number };
  },
};

// ──────────────── types ────────────────

export interface PrizeRank { rank: number; prize: number; }
export interface User {
  id: string; email: string; display_name: string; ff_uid: string | null;
  photo_url?: string; is_admin: number; is_banned?: number; is_muted?: number;
  last_active?: string; created_at: string;
  kyc_status?: "none"|"pending"|"verified"|"rejected";
  /** 4-level role: owner | admin | moderator | user. Backed by migration 007. */
  role?: "owner" | "admin" | "moderator" | "user";
  /** Game ID verification status — gates tournament join. */
  game_id_status?: "unverified"|"pending"|"verified"|"rejected";
  free_fire_name?: string | null;
  game_id_verified_at?: string | null;
  /** Registered phone number (normalized +91XXXXXXXXXX). */
  phone?: string;
}
export interface VisualSettings {
  brightness: number;   // 0.5–1.5, default 1.0
  contrast: number;     // 0.5–1.5, default 1.0
  scale: number;        // 1.0–2.0, default 1.0
  posX: number;         // 0–100 %, default 50
  posY: number;         // 0–100 %, default 50
  overlay: number;      // 0–0.85 opacity, default 0.35
  sideFade: number;     // 0–1, default 0.5
  centerFocus: number;  // 0–1 vignette, default 0
}
export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  brightness: 1.0, contrast: 1.0, scale: 1.0,
  posX: 50, posY: 50, overlay: 0.35, sideFade: 0.5, centerFocus: 0,
};
export interface TournamentVisual {
  id: string;
  name: string;
  category: "BR" | "CS" | "Headshot" | "LoneWolf" | "Universal" | "Custom";
  storage_path: string;
  url: string;
  thumbnail_url?: string | null;
  file_size_kb?: number | null;
  created_at: string;
}
export interface Tournament {
  id: string; name: string; mode: string; map: string; entry_fee: number; prize_pool: number;
  max_slots: number; filled_slots: number; scheduled_at: string;
  status: "upcoming"|"live"|"completed"|"cancelled"; per_kill_prize: number;
  room_id: string | null; room_password: string | null; created_by: string | null;
  created_at: string; prize_ranks: PrizeRank[]; chat_enabled?: boolean;
  visual_url?: string | null;
  visual_settings?: VisualSettings | null;
}
export interface Registration { id: string; user_id: string; tournament_id: string; registered_at: string; display_name?: string; ff_uid?: string | null; }
export interface MyRegistration extends Registration { tournament_name: string; tournament_status: string; mode: string; map: string; scheduled_at: string; prize_pool: number; entry_fee: number; }
export interface Wallet {
  id: string; user_id: string; balance: number; updated_at: string;
  winning_balance?: number; bonus_balance?: number;
}
export interface Transaction { id: string; user_id: string; type: string; amount: number; description: string; created_at: string; }
export interface LeaderboardEntry { id: string; user_id: string; display_name: string; ff_uid: string | null; photo_url: string; total_kills: number; total_wins: number; total_points: number; matches_played: number; updated_at: string; }
export interface DepositRequest { id: string; user_id: string; amount: number; utr_number: string; status: "pending"|"approved"|"rejected"; created_at: string; proof_url?: string; }
export interface WithdrawalRequest { id: string; user_id: string; amount: number; upi_id: string; status: "pending"|"payment_initiated"|"approved"|"rejected"|"paid"; created_at: string; paid_utr?: string; paid_proof_url?: string; payment_initiated_at?: string | null; }
export interface DepositConfig { upi_id: string; payee_name: string; amount: number; currency: string; upi_uri: string; }
export interface PublicStats { total_players: number; total_matches: number; total_prize_pool: number; }
export interface AdminUser extends User { balance: number; registrations: number; }
export interface AdminDepositRequest extends DepositRequest { display_name: string; email: string; }
export interface AdminWithdrawalRequest extends WithdrawalRequest { display_name: string; email: string; bank_qr_url?: string; payment_initiated_at?: string | null; paid_at?: string | null; paid_by?: string | null; }
export interface Announcement { id: string; tournament_id: string; message: string; created_at: string; }
export interface TournamentResult { id: string; tournament_id: string; rank: number; display_name: string; ff_uid: string; kills: number; points: number; prize: number; created_at: string; }
export interface AntiCheatReport { id: string; reporter_id: string; tournament_id: string; reported_uid: string; reason: string; status: "pending"|"reviewed"|"dismissed"; created_at: string; }
export interface ChatMessage { id: string; tournament_id: string; user_id: string; display_name: string; text: string; pinned: boolean; created_at: string; }
export interface Notification { id: string; user_id: string; type: string; title: string; body: string; read: boolean; created_at: string; }

// Used by old code — kept exported for compatibility (no real hashing needed now).
export async function hashPassword(pw: string): Promise<string> {
  const buf = new TextEncoder().encode(pw);
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// =============================================================================
// Migration 004 additions — password reset, reasoned admin actions, audit log,
// admin role grants, broadcast/DM with rate limit, withdrawal caps, my reports.
// All wrappers are attached to existing namespaces so pages don't need new imports.
// =============================================================================

// Friendlier error mapping for the new admin RPCs.
function mapAdminError(e: unknown): Error {
  const msg = (e as Error)?.message || String(e);
  const map: Record<string, string> = {
    reason_required:        "Reject karne ka reason zaroori hai (kam se kam 3 chars)",
    title_required:         "Title required",
    message_required:       "Message required",
    title_too_long:         "Title bahut lamba hai (max 100 chars)",
    message_too_long:       "Message bahut lamba hai (max 1000 chars)",
    rate_limit_broadcast:   "Broadcast limit reach ho gayi — 1 ghante mein sirf 5 baar bhej sakte ho",
    rate_limit_dm:          "DM limit reach ho gayi — 1 ghante mein sirf 30 DM bhej sakte ho",
    already_admin:          "Yeh user pehle se admin hai",
    not_admin:              "Yeh user admin nahi hai",
    cannot_revoke_self:     "Apna khud ka admin role revoke nahi kar sakte",
    last_admin_protected:   "Yeh aakhri admin hai — revoke nahi kar sakte",
    admin_required:         "Admin login required",
    login_required:         "Login required",
    not_found:              "Not found",
    owner_required:         "Sirf Owner yeh action kar sakta hai",
    owner_required_to_grant_admin:  "Sirf Owner kisi ko admin bana sakta hai",
    owner_required_to_revoke_admin: "Sirf Owner admin role hata sakta hai",
    last_owner_protected:   "Yeh aakhri Owner hai — demote nahi kar sakte",
    pinned_owner_cannot_be_demoted: "Yeh pinned Owner hai (super-admin email) — demote nahi kar sakte",
    cannot_demote_self:     "Apne aap ko demote nahi kar sakte",
    cannot_modify_self:     "Apna role khud nahi badal sakte",
    cannot_modify_higher_role: "Apne se higher role wale ko modify nahi kar sakte",
    admin_can_only_set_moderator_or_user: "Admin sirf Moderator ya User role set kar sakta hai",
    role_change_forbidden:  "Role change forbidden — proper RPC use karo",
    invalid_role:           "Invalid role value",
    email_taken:            "Yeh email pehle se registered hai",
    display_name_taken:     "Yeh player naam already lagaya hua hai",
    rate_limited:           "Bahut zyada requests — thodi der ruk ke try karo",
    captcha_required:       "Security check complete karo",
    invalid_utr:            "Valid UTR number dalo",
    invalid_upi:            "Valid UPI ID dalo",
  };
  for (const k of Object.keys(map)) if (msg.includes(k)) return new Error(map[k]);
  return e instanceof Error ? e : new Error(msg);
}

// ── auth: password reset ────────────────────────────────────────────────────
(authApi as any).requestPasswordReset = async (email: string): Promise<void> => {
  const redirectTo = `${window.location.origin}/reset-password`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw rpcError(error, "Reset link bhejne mein dikkat aayi");
};

(authApi as any).updatePassword = async (newPassword: string): Promise<void> => {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw rpcError(error, "Password update fail ho gaya");
};

// ── admin: reasoned reject + role mgmt + announcements + audit ──────────────
(adminApi as any).rejectDepositWithReason = async (id: string, reason: string): Promise<void> => {
  try {
    const { error } = await supabase.rpc("admin_reject_deposit_with_reason", { p_request_id: id, p_reason: reason });
    if (error) throw error;
  } catch (e) { throw mapAdminError(e); }
};

(adminApi as any).rejectWithdrawalWithReason = async (id: string, reason: string): Promise<void> => {
  try {
    const { error } = await supabase.rpc("admin_reject_withdrawal_with_reason", { p_request_id: id, p_reason: reason });
    if (error) throw error;
  } catch (e) { throw mapAdminError(e); }
};

// ── wallet: initiate withdrawal payment (sets status to payment_initiated) ───
// Semi-automatic UPI flow: admin clicks PAY NOW → this is called → UPI deep link opens.
// Handles CHECK constraint gracefully if payment_initiated is not in DB enum yet.
(adminApi as any).initiateWithdrawalPayment = async (id: string): Promise<void> => {
  // Attempt to set status to payment_initiated + record timestamp
  const now = new Date().toISOString();
  // First try with payment_initiated_at column (requires migration)
  let res = await supabase
    .from("withdrawal_requests")
    .update({ status: "payment_initiated", payment_initiated_at: now })
    .eq("id", id)
    .in("status", ["pending"]); // Only initiate if currently pending
  if (res.error) {
    // If column/enum doesn't exist, fall back to status-only update
    res = await supabase
      .from("withdrawal_requests")
      .update({ status: "payment_initiated" })
      .eq("id", id)
      .in("status", ["pending"]);
    if (res.error) {
      // If payment_initiated is not in the DB CHECK constraint yet, just log and continue.
      // The local UI state will track it instead.
      console.warn("[fearplay withdrawal] initiateWithdrawalPayment fallback (DB constraint):", res.error.message);
    }
  }
};

// ── wallet: mark withdrawal as paid (with UTR + optional proof upload) ───────
(adminApi as any).markWithdrawalPaid = async (id: string, paidUtr: string, proofFile?: File): Promise<void> => {
  if (!paidUtr.trim()) throw new Error("UTR number required hai paid mark karne ke liye");
  // FIX #10 — Admin withdrawal payment proof: private bucket, signed URL REQUIRED.
  // No public URL fallback. If signed URL generation fails → block the mark-paid action
  // so admin knows the bucket policy is misconfigured. Proof is required for audit trail.
  let proofUrl: string | null = null;
  if (proofFile) {
    const raw = (proofFile.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const ext = raw || "jpg";
    const path = `withdrawals/admin-paid/${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("wallet-proofs")
      .upload(path, proofFile, { cacheControl: "3600", upsert: true, contentType: proofFile.type || "image/jpeg" });
    if (upErr) {
      throw new Error(
        `Payment proof upload fail: ${upErr.message}. ` +
        `'wallet-proofs' bucket exist karta hai? Admin storage check karo.`
      );
    }
    const { data: signedData, error: signErr } = await supabase.storage
      .from("wallet-proofs")
      .createSignedUrl(path, 60 * 60 * 24 * 365); // 1-year signed URL for admin audit
    if (signErr || !signedData?.signedUrl) {
      throw new Error(
        `Payment proof URL generate nahi ho paya: ${signErr?.message || "signed URL empty"}. ` +
        `'wallet-proofs' bucket private hai? Supabase Storage settings check karo.`
      );
    }
    proofUrl = signedData.signedUrl;
  }
  const { error } = await supabase.rpc("admin_mark_withdrawal_paid", {
    p_request_id: id,
    p_paid_utr: paidUtr.trim(),
    p_paid_proof_url: proofUrl,
  });
  if (error) throw rpcError(error);
};

(adminApi as any).makeAdmin = async (userId: string): Promise<void> => {
  try {
    const { error } = await supabase.rpc("admin_make_admin", { p_user_id: userId });
    if (error) throw error;
  } catch (e) { throw mapAdminError(e); }
};

(adminApi as any).revokeAdmin = async (userId: string): Promise<void> => {
  try {
    const { error } = await supabase.rpc("admin_revoke_admin", { p_user_id: userId });
    if (error) throw error;
  } catch (e) { throw mapAdminError(e); }
};

(adminApi as any).broadcast = async (
  title: string,
  message: string,
  kind: string = "info",
): Promise<{ sent_to: number; remaining_this_hour: number }> => {
  try {
    const { data, error } = await supabase.rpc("admin_broadcast", { p_title: title, p_message: message, p_kind: kind });
    if (error) throw error;
    return data as { sent_to: number; remaining_this_hour: number };
  } catch (e) { throw mapAdminError(e); }
};

(adminApi as any).notifyUser = async (
  userId: string, title: string, message: string, kind: string = "info",
): Promise<void> => {
  try {
    const { error } = await supabase.rpc("admin_notify_user", {
      p_user_id: userId, p_title: title, p_message: message, p_kind: kind,
    });
    if (error) throw error;
  } catch (e) { throw mapAdminError(e); }
};

export interface AuditLogEntry {
  id: string;
  admin_id: string;
  admin_name: string | null;
  action: string;
  target_id: string | null;
  note: string | null;
  created_at: string;
}

(adminApi as any).getAuditLogs = async (limit = 100, offset = 0): Promise<{ logs: AuditLogEntry[] }> => {
  // Try RPC first — if it exists
  try {
    const { data, error } = await supabase.rpc("get_audit_logs", { p_limit: limit, p_offset: offset });
    if (!error) {
      // RPC may return an array OR a JSON object { logs: [...] } depending on SQL definition
      const raw = Array.isArray(data) ? data : ((data as any)?.logs ?? []);
      return { logs: (raw as AuditLogEntry[]) };
    }
  } catch { /* fall through to direct query */ }

  // Fallback: direct table query — no RPC needed, works even without migration
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, action, target_id, note, created_at, admin_id, profiles:profiles!audit_logs_admin_id_fkey(display_name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { logs: [] }; // table may not exist yet
  const logs = (data || []).map((l: any) => ({
    id: l.id,
    admin_id: l.admin_id || null,
    action: l.action,
    target_id: l.target_id || null,
    note: l.note || null,
    created_at: l.created_at,
    admin_name: (l.profiles as any)?.display_name || l.admin_name || null,
  }));
  return { logs };
};

// ── user: my reports ───────────────────────────────────────────────────────
(reportApi as any).getMyReports = async (): Promise<{ reports: Array<{
  id: string; tournament_id: string; tournament_name: string;
  reported_uid: string; reason: string; status: string; created_at: string;
}> }> => {
  const { data, error } = await supabase.rpc("get_my_reports");
  if (error) throw rpcError(error);
  return { reports: (data as any[]) || [] };
};

// ── wallet: withdrawal caps + cooldown status ──────────────────────────────
(walletApi as any).getWithdrawalCapsStatus = async (): Promise<{ caps: {
  daily_used: number; daily_limit: number; daily_remaining: number;
  monthly_used: number; monthly_limit: number; monthly_remaining: number;
  cooldown_seconds_remaining: number;
} }> => {
  const { data, error } = await supabase.rpc("get_withdrawal_caps_status");
  if (error) throw rpcError(error);
  return { caps: data as any };
};


// =============================================================================
// Migration 007 additions — 4-level role hierarchy + live signup validation.
// =============================================================================

(adminApi as any).setRole = async (
  userId: string,
  role: "owner" | "admin" | "moderator" | "user",
  isOwnerCaller: boolean,
): Promise<void> => {
  try {
    // Owner uses owner_set_role (can set any role).
    // Admin uses admin_set_role (only moderator/user).
    const fn = isOwnerCaller ? "owner_set_role" : "admin_set_role";
    const { error } = await supabase.rpc(fn, { p_user: userId, p_role: role });
    if (error) throw error;
  } catch (e) { throw mapAdminError(e); }
};

/** Live signup validation: returns true if email is already taken. */
(authApi as any).checkEmailExists = async (email: string): Promise<boolean> => {
  const v = (email || "").trim().toLowerCase();
  if (!v || !v.includes("@")) return false;
  const { data, error } = await supabase.rpc("check_email_exists", { p_email: v });
  if (error) throw mapAdminError(error);
  return Boolean(data);
};

(authApi as any).checkDisplayNameExists = async (name: string): Promise<boolean> => {
  const v = (name || "").trim().replace(/\s+/g, " ");
  if (v.length < 2) return false;
  const { data, error } = await supabase.rpc("check_display_name_exists", { p_name: v });
  if (error) throw mapAdminError(error);
  return Boolean(data);
};

(authApi as any).suggestDisplayNames = async (base: string, n = 5): Promise<string[]> => {
  const v = (base || "").trim().replace(/\s+/g, " ");
  if (v.length < 2) return [];
  const { data, error } = await supabase.rpc("suggest_display_names", { p_base: v, p_n: n });
  if (error) throw mapAdminError(error);
  return Array.isArray(data) ? (data as string[]) : [];
};

// =============================================================================
// Game ID Verification API
// =============================================================================

export interface GameIdStatus {
  game_id_status: "unverified"|"pending"|"verified"|"rejected";
  ff_uid: string | null;
  ff_name?: string | null;
  free_fire_name: string | null;
  game_id_verified_at: string | null;
  verif_request: {
    id: string; status: string; reject_reason: string | null; created_at: string;
  } | null;
  change_request: {
    id: string; status: string; reject_reason: string | null;
    new_uid: string; new_name: string; created_at: string;
  } | null;
}

export interface GameIdVerifRequest {
  id: string; user_id: string; ff_uid: string; ff_name: string;
  proof_url: string | null; status: string; reject_reason: string | null;
  reviewed_by: string | null; created_at: string;
  user_name: string; user_email: string; user_photo: string | null;
  request_type: string;
}

export interface GameIdChangeRequest {
  id: string; user_id: string; old_uid: string; old_name: string;
  new_uid: string; new_name: string; fee_amount: number;
  payment_status: string; status: string; reject_reason: string | null;
  reviewed_by: string | null; created_at: string;
  user_name: string; user_email: string; user_photo: string | null;
}

export const gameIdApi = {
  async getStatus(): Promise<GameIdStatus> {
    const { data, error } = await supabase.rpc("get_my_game_id_status");
    if (!error) return data as GameIdStatus;

    // Fallback: read directly from profiles table
    const uid = await getAuthUserId();
    const { data: profile } = await supabase
      .from("profiles")
      .select("game_id_status, ff_uid, free_fire_name, game_id_verified_at")
      .eq("id", uid)
      .single();
    return {
      game_id_status: (profile?.game_id_status as GameIdStatus["game_id_status"]) || "unverified",
      ff_uid: profile?.ff_uid || null,
      ff_name: profile?.free_fire_name || null,
      free_fire_name: profile?.free_fire_name || null,
      game_id_verified_at: profile?.game_id_verified_at || null,
      verif_request: null,
      change_request: null,
    };
  },

  async submitVerification(ff_uid: string, ff_name: string, proof_url?: string): Promise<{ request_id: string; status: string }> {
    const { data, error } = await supabase.rpc("submit_game_id_verification", {
      p_ff_uid: ff_uid.trim(),
      p_ff_name: ff_name.trim(),
      p_proof_url: proof_url || null,
    });
    if (!error) return data as { request_id: string; status: string };

    const m = error.message || "";
    if (m.includes("game_id_already_verified")) throw new Error("Aapka Game ID pehle se verified hai");
    if (m.includes("game_id_pending")) throw new Error("Ek verification request pehle se pending hai");
    if (m.includes("uid_already_used")) throw new Error("Yeh Free Fire UID kisi aur ke account se linked hai");

    // Fallback: insert directly into table if RPC missing
    if (m.includes("does not exist") || m.includes("PGRST") || m.includes("function")) {
      const uid = await getAuthUserId();
      // Check if already pending
      const { data: existing } = await supabase
        .from("game_id_verification_requests")
        .select("id, status")
        .eq("user_id", uid)
        .eq("status", "pending")
        .maybeSingle();
      if (existing) throw new Error("Ek verification request pehle se pending hai");

      const { data: inserted, error: insErr } = await supabase
        .from("game_id_verification_requests")
        .insert({ user_id: uid, ff_uid: ff_uid.trim(), ff_name: ff_name.trim(), proof_url: proof_url || null, status: "pending" })
        .select("id, status")
        .single();
      if (insErr) throw rpcError(insErr, "Verification submit nahi ho paya");
      // Update profile game_id_status to pending
      await supabase.from("profiles").update({ game_id_status: "pending" }).eq("id", uid);
      return { request_id: (inserted as any).id, status: "pending" };
    }
    throw rpcError(error, "Verification submit nahi ho paya");
  },

  async cancelVerification(): Promise<void> {
    const uid = await getCurrentUserId();
    if (!uid) throw new Error("Login required");
    // Delete the pending request from the table
    const { error } = await supabase
      .from("game_id_verification_requests")
      .delete()
      .eq("user_id", uid)
      .eq("status", "pending");
    if (error) throw new Error(error.message);
    // Reset profile game_id_status
    await supabase.from("profiles").update({ game_id_status: "unverified" }).eq("id", uid);
    // Verify the cancel actually worked (catches silent RLS failures)
    const { data: check } = await supabase
      .from("profiles").select("game_id_status").eq("id", uid).single();
    if (check?.game_id_status === "pending") {
      throw new Error("Game ID cancel nahi ho paya — Admin se contact karo ya kuch der baad try karo.");
    }
  },

  async initiateChange(): Promise<{ fee_deducted: number }> {
    const { data, error } = await supabase.rpc("initiate_game_id_change");
    if (error) {
      const m = error.message || "";
      if (m.includes("not_verified")) throw new Error("Pehle Game ID verify karao tournament join karne ke liye");
      if (m.includes("change_request_pending")) throw new Error("Ek change request pehle se pending hai — admin review karega");
      if (m.includes("insufficient_balance")) throw new Error("Wallet mein C10 Coins nahi hain. Pehle deposit karein.");
      throw rpcError(error, "Game ID change initiate nahi ho paya");
    }
    return data as { fee_deducted: number };
  },

  async submitChange(new_uid: string, new_name: string, proof_url?: string): Promise<{ request_id: string; status: string }> {
    const { data, error } = await supabase.rpc("submit_game_id_change", {
      p_new_uid: new_uid.trim(),
      p_new_name: new_name.trim(),
      p_proof_url: proof_url || null,
    });
    if (error) {
      const m = error.message || "";
      if (m.includes("change_request_pending")) throw new Error("Ek change request pehle se pending hai");
      if (m.includes("same_uid")) throw new Error("Naya UID purane UID jaisa hi hai");
      if (m.includes("uid_already_used")) throw new Error("Yeh Free Fire UID kisi aur ke account se linked hai");
      throw rpcError(error, "Change request submit nahi ho paya");
    }
    return data as { request_id: string; status: string };
  },

  admin: {
    async getVerificationRequests(status?: string): Promise<GameIdVerifRequest[]> {
      // First try RPC, fallback to direct table query if RPC missing
      const { data, error } = await supabase.rpc("admin_get_game_id_verification_requests", {
        p_status: status || null,
        p_limit: 100,
        p_offset: 0,
      });
      if (!error) return (data as GameIdVerifRequest[]) || [];

      // Fallback: direct table query (works even if RPC not created yet)
      // Fix #19: explicit FK to avoid "profiles(*)" ambiguity error
      let q = supabase
        .from("game_id_verification_requests")
        .select("*, profiles:profiles!game_id_verification_requests_user_id_fkey(display_name, email, photo_url)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (status) q = q.eq("status", status);
      const { data: rows, error: tblErr } = await q;
      if (tblErr) throw rpcError(tblErr, "Requests fetch nahi ho payi");
      return ((rows || []) as any[]).map((r: any) => ({
        id: r.id,
        user_id: r.user_id,
        ff_uid: r.ff_uid,
        ff_name: r.ff_name,
        proof_url: r.proof_url,
        status: r.status,
        reject_reason: r.reject_reason,
        created_at: r.created_at,
        updated_at: r.updated_at,
        reviewed_by: r.reviewed_by || null,
        request_type: r.request_type || "verification",
        user_name: r.profiles?.display_name || "Unknown",
        user_email: r.profiles?.email || "",
        user_photo: r.profiles?.photo_url || null,
      })) as GameIdVerifRequest[];
    },

    async getChangeRequests(status?: string): Promise<GameIdChangeRequest[]> {
      // First try RPC, fallback to direct table query if RPC missing
      const { data, error } = await supabase.rpc("admin_get_game_id_change_requests", {
        p_status: status || null,
        p_limit: 100,
        p_offset: 0,
      });
      if (!error) return (data as GameIdChangeRequest[]) || [];

      // FIX #8 — Fallback: explicit FK alias to avoid Supabase "ambiguous relationship" error.
      // game_id_change_requests.user_id → profiles (FK: game_id_change_requests_user_id_fkey)
      let q = supabase
        .from("game_id_change_requests")
        .select("*, profiles:profiles!game_id_change_requests_user_id_fkey(display_name, email, photo_url)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (status) q = q.eq("status", status);
      const { data: rows, error: tblErr } = await q;
      if (tblErr) throw rpcError(tblErr, "Change requests fetch nahi ho payi");
      return ((rows || []) as any[]).map((r: any) => ({
        id: r.id,
        user_id: r.user_id,
        old_uid: r.old_uid,
        old_name: r.old_name,
        new_uid: r.new_uid,
        new_name: r.new_name,
        proof_url: r.proof_url,
        status: r.status,
        reject_reason: r.reject_reason,
        fee_amount: r.fee_amount,
        payment_status: r.payment_status,
        created_at: r.created_at,
        updated_at: r.updated_at,
        reviewed_by: r.reviewed_by || null,
        user_name: r.profiles?.display_name || "Unknown",
        user_email: r.profiles?.email || "",
        user_photo: r.profiles?.photo_url || null,
      })) as GameIdChangeRequest[];
    },

    async approveVerification(id: string): Promise<void> {
      const { error } = await supabase.rpc("admin_approve_game_id_verification", { p_request_id: id });
      if (error) {
        if (error.message?.includes("uid_already_used")) throw new Error("Yeh UID kisi aur ke verified account mein already hai");
        throw rpcError(error, "Approve nahi ho paya");
      }
    },

    async rejectVerification(id: string, reason: string): Promise<void> {
      const { error } = await supabase.rpc("admin_reject_game_id_verification", {
        p_request_id: id, p_reason: reason.trim(),
      });
      if (error) throw rpcError(error, "Reject nahi ho paya");
    },

    async approveChange(id: string): Promise<void> {
      const { error } = await supabase.rpc("admin_approve_game_id_change", { p_request_id: id });
      if (error) {
        if (error.message?.includes("uid_already_used")) throw new Error("Yeh UID kisi aur ke verified account mein already hai");
        throw rpcError(error, "Approve nahi ho paya");
      }
    },

    async rejectChange(id: string, reason: string): Promise<void> {
      const { error } = await supabase.rpc("admin_reject_game_id_change", {
        p_request_id: id, p_reason: reason.trim(),
      });
      if (error) throw rpcError(error, "Reject nahi ho paya");
    },
  },
};

// =============================================================================
// Custom Game Modes API
// Admin can create custom game modes shown in the Home screen MORE section.
// Gracefully returns [] if the game_modes table doesn't exist yet.
// =============================================================================

export interface GameMode {
  id: string;
  name: string;        // Internal key matching tournament.mode (e.g. "headshot2")
  label: string;       // Display label (e.g. "HEADSHOT 2.0")
  color: string;       // Hex or hsl color (e.g. "#4ADE80")
  icon_emoji: string;  // Emoji used as icon (e.g. "🎯")
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export const gameModeApi = {
  /** Fetch all active custom modes (public — used on Home screen). */
  async listActive(): Promise<GameMode[]> {
    const { data, error } = await supabase
      .from("game_modes")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) return []; // Graceful fallback if table missing
    return (data || []) as GameMode[];
  },

  /** Fetch all custom modes including inactive (admin only). */
  async listAll(): Promise<GameMode[]> {
    const { data, error } = await supabase
      .from("game_modes")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) return [];
    return (data || []) as GameMode[];
  },

  /** Create a new custom game mode. */
  async create(mode: Omit<GameMode, "id" | "created_at">): Promise<GameMode> {
    const { data, error } = await supabase
      .from("game_modes")
      .insert(mode)
      .select("*")
      .single();
    if (error) throw rpcError(error, "Game mode create nahi ho paya");
    return data as GameMode;
  },

  /** Update an existing custom game mode. */
  async update(id: string, patch: Partial<Omit<GameMode, "id" | "created_at">>): Promise<GameMode> {
    const { data, error } = await supabase
      .from("game_modes")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw rpcError(error, "Game mode update nahi ho paya");
    return data as GameMode;
  },

  /** Delete a custom game mode. */
  async delete(id: string): Promise<void> {
    const { error } = await supabase.from("game_modes").delete().eq("id", id);
    if (error) throw rpcError(error, "Game mode delete nahi ho paya");
  },
};

// =============================================================================
// Tournament Visual Gallery API
// Manages tournament_visuals table + tournament-visuals storage bucket.
// =============================================================================
export const tournamentVisualApi = {
  /** List all visuals, optionally filtered by category. */
  async list(category?: string): Promise<TournamentVisual[]> {
    let q = supabase
      .from("tournament_visuals")
      .select("id,name,category,storage_path,url,thumbnail_url,file_size_kb,created_at")
      .order("created_at", { ascending: false });
    if (category && category !== "All") q = q.eq("category", category);
    const { data, error } = await q;
    if (error) {
      // Graceful fallback if table doesn't exist yet
      if (error.code === "42P01") return [];
      throw new Error(error.message || "Visuals fetch nahi ho payi");
    }
    return (data || []) as TournamentVisual[];
  },

  /** Upload a new visual image. Stores in Supabase Storage + inserts row. */
  async upload(
    file: File,
    name: string,
    category: TournamentVisual["category"],
  ): Promise<TournamentVisual> {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const safeName = name.trim().replace(/[^a-zA-Z0-9_-]/g, "_").substring(0, 40);
    const storagePath = `${category.toLowerCase()}/${safeName}_${Date.now()}.${ext}`;

    // Upload to storage bucket "tournament-visuals"
    const { error: uploadError } = await supabase.storage
      .from("tournament-visuals")
      .upload(storagePath, file, { upsert: false, contentType: file.type });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

    // Get public URL
    const { data: urlData } = supabase.storage
      .from("tournament-visuals")
      .getPublicUrl(storagePath);
    const url = urlData.publicUrl;

    // Insert metadata row
    const { data, error } = await supabase
      .from("tournament_visuals")
      .insert({
        name: name.trim(),
        category,
        storage_path: storagePath,
        url,
        file_size_kb: Math.round(file.size / 1024),
      })
      .select("id,name,category,storage_path,url,thumbnail_url,file_size_kb,created_at")
      .single();
    if (error) {
      // Clean up storage if DB insert fails
      await supabase.storage.from("tournament-visuals").remove([storagePath]).catch(() => {});
      throw new Error(error.message || "Visual metadata save nahi ho paya");
    }
    return data as TournamentVisual;
  },

  /** Delete a visual — removes storage file and DB row. */
  async delete(id: string, storagePath: string): Promise<void> {
    // Delete from DB first
    const { error } = await supabase.from("tournament_visuals").delete().eq("id", id);
    if (error) throw new Error(error.message || "Visual delete nahi ho paya");
    // Remove from storage (best effort)
    await supabase.storage.from("tournament-visuals").remove([storagePath]).catch(() => {});
  },
};
