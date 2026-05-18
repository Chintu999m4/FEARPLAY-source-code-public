import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Eye, EyeOff, LogIn, UserPlus, Check, AlertCircle,
  Loader2, Sparkles, RefreshCw, Phone, Mail, ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useDebouncedValidation, type ValidationState } from "@/lib/useDebouncedValidation";
import { assetUrl } from "@/lib/assetUrl";
import { authApi } from "@/lib/api";

// ─── helpers ───────────────────────────────────────────────────────────────
function ageFromDob(dob: string): number {
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return 0;
  const t = new Date();
  let a = t.getFullYear() - d.getFullYear();
  const m = t.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < d.getDate())) a--;
  return a;
}

function friendlyError(msg: string): string {
  const m = msg.toLowerCase();
  // Only show DB_PAUSED banner for the exact sentinel thrown by api.ts for PostgreSQL
  // read-only transaction errors — NOT for any generic "read" string match.
  if (m === "database_paused") return "DB_PAUSED";
  // EMAIL_ALREADY_REGISTERED is a separate sentinel from api.ts
  if (m === "email_already_registered") return "Yeh email pehle se registered hai. Login try karo.";
  if (m.includes("rate") || m.includes("too many") || m.includes("limit exceeded"))
    return "Bahut zyada attempts. 1 minute baad dobara try karo.";
  if (m.includes("invalid login") || m.includes("invalid credentials") || m.includes("invalid email or password"))
    return "Email ya password galat hai.";
  if (m.includes("email not confirmed"))
    return "Email verify nahi hui. Pehle OTP se verify karo.";
  if (m.includes("user not found") || m.includes("no user"))
    return "Koi account nahi mila. Pehle register karo.";
  if (m.includes("already registered") || m.includes("already exists"))
    return "Yeh email pehle se registered hai. Login try karo.";
  if (m.includes("password") && m.includes("weak"))
    return "Password aur strong banao (minimum 6 characters).";
  if (m.includes("network") || m.includes("fetch") || m.includes("failed to fetch"))
    return "Network error. Internet connection check karo.";
  return msg;
}

const inputClass =
  "w-full px-4 py-3 rounded-xl font-body text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/40";
const inputStyle = {
  background: "hsl(255 15% 17%)",
  border: "1px solid hsl(260 15% 24%)",
  color: "hsl(0 0% 97%)",
};

interface LoginProps {
  defaultMode?: "login" | "register";
}

// ─── ValidationHint ─────────────────────────────────────────────────────────
function ValidationHint({
  v,
  onSuggest,
}: {
  v: ValidationState;
  onSuggest?: (s: string) => void;
}) {
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (v.status !== "taken") setShowSuggestions(false);
  }, [v.status, v.message]);

  if (v.status === "idle") return null;

  const color =
    v.status === "available"
      ? "hsl(120 60% 65%)"
      : v.status === "checking"
      ? "hsl(250 10% 65%)"
      : v.status === "error"
      ? "hsl(40 100% 65%)"
      : "hsl(0 80% 70%)";
  const Icon =
    v.status === "available"
      ? Check
      : v.status === "checking"
      ? Loader2
      : AlertCircle;

  return (
    <div className="px-1 mt-1.5 flex flex-col gap-2 text-[11px] font-body">
      <div className="flex items-center gap-1.5" style={{ color }}>
        <Icon
          className={`w-3 h-3 flex-shrink-0 ${
            v.status === "checking" ? "animate-spin" : ""
          }`}
        />
        <span>{v.message || v.status}</span>
      </div>

      {v.status === "taken" && v.suggestions !== undefined && (
        <>
          {!showSuggestions ? (
            <button
              type="button"
              onClick={() => setShowSuggestions(true)}
              className="self-start flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-display tracking-wide transition-all hover:opacity-90 active:scale-95"
              style={{
                background: "hsl(270 100% 65% / 0.15)",
                color: "hsl(270 100% 80%)",
                border: "1px solid hsl(270 100% 65% / 0.35)",
              }}
            >
              <Sparkles className="w-3 h-3" />
              Generate similar usernames
            </button>
          ) : (
            <div className="flex flex-col gap-1.5">
              {v.suggestions.length > 0 ? (
                <>
                  <p
                    className="text-[10px]"
                    style={{ color: "hsl(250 10% 60%)" }}
                  >
                    Choose one or enter another name:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {v.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          onSuggest?.(s);
                          setShowSuggestions(false);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-display tracking-wide transition-all hover:opacity-90 active:scale-95"
                        style={{
                          background: "hsl(270 100% 65% / 0.18)",
                          color: "hsl(270 100% 80%)",
                          border: "1px solid hsl(270 100% 65% / 0.35)",
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSuggestions(false)}
                    className="self-start flex items-center gap-1 text-[9px]"
                    style={{ color: "hsl(250 10% 50%)" }}
                  >
                    <RefreshCw className="w-2.5 h-2.5" /> Enter another name
                    instead
                  </button>
                </>
              ) : (
                <p
                  className="text-[10px]"
                  style={{ color: "hsl(250 10% 55%)" }}
                >
                  Koi available suggestion nahi mili. Please alag naam type karo.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── DB_PAUSED banner ────────────────────────────────────────────────────────
function DbPausedBanner() {
  return (
    <div
      className="px-4 py-3 rounded-xl text-xs font-body space-y-2"
      style={{
        background: "hsl(30 100% 50% / 0.12)",
        border: "1px solid hsl(30 100% 50% / 0.4)",
        color: "hsl(30 100% 80%)",
      }}
    >
      <p className="font-bold text-sm" style={{ color: "hsl(30 100% 75%)" }}>
        ⚠️ Database paused / read-only hai!
      </p>
      <p>Supabase free tier mein 7 din baad project pause ho jaata hai. Yeh karo:</p>
      <ol
        className="list-decimal list-inside space-y-1 pl-1"
        style={{ color: "hsl(30 100% 85%)" }}
      >
        <li>
          <a
            href="https://app.supabase.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-bold"
            style={{ color: "hsl(200 100% 70%)" }}
          >
            app.supabase.com
          </a>{" "}
          pe jao
        </li>
        <li>Apna project open karo</li>
        <li>
          <strong>"Restore project"</strong> button click karo
        </li>
        <li>2-3 minute wait karo phir dobara try karo</li>
      </ol>
      <p className="pt-1" style={{ color: "hsl(30 80% 70%)" }}>
        Restore ke baad bhi error aaye → SQL setup nahi hua.{" "}
        <code
          className="px-1 rounded"
          style={{ background: "rgba(255,255,255,0.1)" }}
        >
          supabase_setup.sql
        </code>{" "}
        file ko Supabase SQL Editor mein run karo.
      </p>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────
const Login = ({ defaultMode = "login" }: LoginProps) => {
  const navigate = useNavigate();
  const { signIn, user, isAdmin, loading } = useAuth();

  // authSucceededRef: set true when auth op completes successfully so the
  // login safeguard knows to navigate instead of showing a timeout error.
  const authSucceededRef = useRef(false);

  const [isLogin, setIsLogin] = useState(defaultMode === "login");

  // ── Login fields ──
  const [loginId, setLoginId] = useState("");

  // ── Register fields ──
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [dob, setDob] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);

  // ── Email OTP state (register) ──
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpResendCooldown, setOtpResendCooldown] = useState(0);

  // ── UI state ──
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Live debounced availability checks — only run on Register tab
  const emailV = useDebouncedValidation(email, "email", !isLogin);
  const nameV = useDebouncedValidation(name, "display_name", !isLogin);

  // ── Navigate when user + profile are ready ──
  useEffect(() => {
    if (!loading && user) {
      // During OTP verification, Supabase creates a session BEFORE
      // completeRegistration runs. Don't navigate early — let the submit
      // handler finish its work and call navigate() itself.
      if (!isLogin && otpStep) return;
      setSubmitting(false);
      navigate(isAdmin ? "/admin" : "/", { replace: true });
    }
  }, [loading, user, isAdmin, navigate, isLogin, otpStep]);

  // ── Safeguard for LOGIN only: if auth event never fires after 10s ──
  // (Register navigates manually so we only need this for login.)
  useEffect(() => {
    if (!submitting || !isLogin) return;
    const safeguard = setTimeout(() => {
      if (authSucceededRef.current) {
        setSubmitting(false);
        navigate(isAdmin ? "/admin" : "/", { replace: true });
      } else {
        setSubmitting(false);
        setError("Login mein problem ho gayi. Internet check karo aur dobara try karo.");
      }
    }, 10_000);
    return () => clearTimeout(safeguard);
  }, [submitting, isLogin, navigate, isAdmin]);

  // ── OTP resend cooldown countdown ──
  useEffect(() => {
    if (otpResendCooldown <= 0) return;
    const t = setTimeout(() => setOtpResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [otpResendCooldown]);

  // ── Detect if login input is phone or email ──
  const loginIsPhone = (): boolean => {
    const v = loginId.trim().replace(/\s/g, "");
    return /^[\d+\-]{10,15}$/.test(v) || /^\+?91\d{10}$/.test(v);
  };

  // ── Send email OTP for registration ──────────────────────────────────────
  const sendEmailOtp = async (): Promise<boolean> => {
    setError("");
    if (!email.trim() || !email.includes("@")) {
      setError("Pehle valid email dalo — OTP usi pe bheja jayega.");
      return false;
    }

    setOtpSending(true);
    try {
      // Live debounced validation already checked availability; we directly attempt
      // to send OTP — any "already registered" error comes back as EMAIL_ALREADY_REGISTERED
      // sentinel from api.ts and is mapped properly by friendlyError().
      await (authApi as any).sendRegistrationEmailOtp(email);
      setOtpStep(true);
      setOtpResendCooldown(60);
      return true;
    } catch (e) {
      const raw = (e as Error).message || "OTP bhejne mein error hua.";
      // Special handling: EMAIL_ALREADY_REGISTERED — pivot user to login mode
      if (raw === "EMAIL_ALREADY_REGISTERED") {
        setError("Yeh email pehle se registered hai. Login try karo ya 'LOGIN' tab pe jao.");
        return false;
      }
      setError(friendlyError(raw));
      return false;
    } finally {
      setOtpSending(false);
    }
  };

  // ── Handle form submit ───────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || otpSending) return;
    setError("");

    // ── LOGIN ──────────────────────────────────────────────────────────────
    if (isLogin) {
      const id = loginId.trim();
      if (!id) { setError("Email ya mobile number dalo."); return; }
      if (!password) { setError("Password dalo."); return; }

      setSubmitting(true);
      try {
        if (loginIsPhone()) {
          // Phone login: look up email by phone then sign in.
          // (Phone lookup preserved for future phone-login support.)
          const foundEmail = await (authApi as any).getEmailByPhone(id);
          if (!foundEmail) {
            setError("Is number se koi account nahi mila. Email se try karo.");
            setSubmitting(false);
            return;
          }
          const { error: err } = await signIn(foundEmail, password);
          if (err) { setError(friendlyError(err)); setSubmitting(false); return; }
        } else {
          const { error: err } = await signIn(id, password);
          if (err) { setError(friendlyError(err)); setSubmitting(false); return; }
        }
        authSucceededRef.current = true;
        // Navigation happens automatically via the user-watch effect above.
      } catch (e) {
        setError(friendlyError((e as Error)?.message || "Login failed."));
        setSubmitting(false);
      }
      return;
    }

    // ── REGISTER — Step 1: validate + send email OTP ───────────────────────
    if (!otpStep) {
      // Validate all fields first.
      if (!name.trim()) { setError("Player name required."); return; }
      if (nameV.status === "checking") { setError("Username check ho raha hai, thoda wait karo."); return; }
      if (nameV.status === "taken") { setError("Yeh player naam already liya hua hai. Naya naam dalo ya suggestion select karo."); return; }
      if (nameV.status === "invalid") { setError(nameV.message || "Player naam invalid hai."); return; }

      if (!email.trim() || !email.includes("@")) { setError("Valid email dalo."); return; }
      if (emailV.status === "checking") { setError("Email check ho raha hai, thoda wait karo."); return; }
      if (emailV.status === "taken") { setError("Yeh email pehle se registered hai. Login try karo."); return; }
      if (emailV.status === "invalid") { setError(emailV.message || "Email invalid hai."); return; }

      if (!dob) { setError("Date of birth required."); return; }
      if (ageFromDob(dob) < 18) { setError("Real-money tournaments ke liye 18+ hona zaruri hai."); return; }
      if (!password || password.length < 6) { setError("Password minimum 6 characters ka hona chahiye."); return; }
      if (!agree) { setError("Terms, Privacy aur Responsible Gaming policy accept karo."); return; }

      // Send OTP.
      await sendEmailOtp();
      return;
    }

    // ── REGISTER — Step 2: verify OTP + complete registration ──────────────
    if (!otp.trim() || otp.trim().length !== 6) {
      setError("6-digit OTP dalo jo email pe aaya hai.");
      return;
    }

    setSubmitting(true);
    try {
      // 2a. Verify email OTP — creates an active Supabase session.
      await (authApi as any).verifyRegistrationEmailOtp(email, otp.trim());

      // Mark auth as succeeded so the safeguard (if it fires) navigates
      // instead of showing a timeout error.
      authSucceededRef.current = true;

      // 2b. Complete registration: set password + upsert profile.
      // phone is intentionally empty here — will be collected later in profile
      // when phone auth feature is re-enabled.
      await (authApi as any).completeRegistration({
        email: email.trim().toLowerCase(),
        password,
        display_name: name.trim(),
        phone: "",   // preserved for future phone-auth re-enable
        dob,
      });

      // Done — navigate to dashboard.
      setOtpStep(false);
      setSubmitting(false);
      navigate("/", { replace: true });
    } catch (e) {
      const raw = (e as Error)?.message || "Registration failed. Dobara try karo.";
      const msg = friendlyError(raw);
      if (/email_taken|already registered/i.test(raw)) {
        setError("Yeh email abhi-abhi register ho gayi. Login try karo.");
      } else if (/display_name_taken|name_taken/i.test(raw)) {
        setError("Yeh naam abhi-abhi liya gaya. Naya naam dalo.");
      } else if (/otp|token|expired|invalid/i.test(raw)) {
        setError("OTP galat hai ya expire ho gaya. Naya OTP maango aur dobara try karo.");
        setOtpStep(false);
        setOtp("");
      } else {
        setError(msg);
        setOtpStep(false);
      }
      setSubmitting(false);
    }
  };

  // ── Full-page auth loading spinner (only until we know session status) ──
  if (loading) {
    return (
      <div
        className="app-screen flex items-center justify-center"
        style={{ background: "hsl(250 25% 8%)" }}
      >
        <div
          className="w-8 h-8 border-2 rounded-full animate-spin"
          style={{
            borderColor: "hsl(270 100% 65%)",
            borderTopColor: "transparent",
          }}
        />
      </div>
    );
  }

  // Disable submit when live availability checks are still running.
  const submitDisabled =
    submitting ||
    otpSending ||
    (!isLogin &&
      !otpStep &&
      (emailV.status === "checking" ||
        emailV.status === "taken" ||
        emailV.status === "invalid" ||
        nameV.status === "checking" ||
        nameV.status === "taken" ||
        nameV.status === "invalid"));

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div
      className="app-screen flex flex-col"
      style={{ position: "relative", overflow: "hidden" }}
    >
      {/* Background */}
      <img
        src={assetUrl("/fearplay-bg.png")}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover"
        style={{ objectPosition: "center top", zIndex: 0 }}
        draggable={false}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, rgba(0,0,0,0.55) 0%, rgba(10,5,20,0.82) 55%, rgba(10,5,20,0.95) 100%)",
          zIndex: 1,
        }}
      />

      <div
        className="flex-1 flex flex-col items-center justify-center px-6 overflow-y-auto py-8 relative"
        style={{ zIndex: 2 }}
      >
        {/* Logo */}
        <div className="text-center mb-8 relative z-10">
          <div className="flex items-center justify-center mb-4">
            <img
              src={assetUrl("/fearplay-icon.png")}
              alt="FEARPLAY"
              className="w-20 h-20 rounded-2xl object-cover"
              style={{
                boxShadow:
                  "0 0 32px hsl(270 100% 72% / 0.7), 0 0 64px hsl(270 100% 72% / 0.3)",
              }}
              onError={(e) => {
                (e.target as HTMLImageElement).src = assetUrl(
                  "/fearplay-icon.svg"
                );
              }}
            />
          </div>
          <h1
            className="font-display text-2xl font-black"
            style={{ color: "hsl(0 0% 97%)" }}
          >
            {isLogin ? "WELCOME BACK" : "JOIN THE ARENA"}
          </h1>
          <p
            className="text-sm font-body mt-1"
            style={{ color: "hsl(250 15% 80%)" }}
          >
            {isLogin ? "Login karke continue karo" : "Apna account banao"}
          </p>
        </div>

        {/* ── Form ── */}
        <form
          onSubmit={handleSubmit}
          className="w-full space-y-3 max-w-sm relative z-10"
        >
          {/* ══════════════ REGISTER FIELDS ══════════════ */}
          {!isLogin && (
            <>
              {/* Player Name */}
              <div>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  disabled={otpStep}
                  className={inputClass}
                  style={{
                    ...inputStyle,
                    ...(nameV.status === "available"
                      ? { borderColor: "hsl(120 60% 45% / 0.5)" }
                      : {}),
                    ...(nameV.status === "taken" || nameV.status === "invalid"
                      ? { borderColor: "hsl(0 80% 55% / 0.5)" }
                      : {}),
                    ...(otpStep ? { opacity: 0.5 } : {}),
                  }}
                  placeholder="Player Name"
                  autoComplete="name"
                />
                {!otpStep && <ValidationHint v={nameV} onSuggest={setName} />}
              </div>

              {/* Email */}
              <div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    // Reset OTP step if email changes
                    if (otpStep) { setOtpStep(false); setOtp(""); }
                  }}
                  required
                  disabled={otpStep}
                  className={inputClass}
                  style={{
                    ...inputStyle,
                    ...(emailV.status === "available"
                      ? { borderColor: "hsl(120 60% 45% / 0.5)" }
                      : {}),
                    ...(emailV.status === "taken" || emailV.status === "invalid"
                      ? { borderColor: "hsl(0 80% 55% / 0.5)" }
                      : {}),
                    ...(otpStep ? { opacity: 0.5 } : {}),
                  }}
                  placeholder="Email"
                  autoComplete="email"
                />
                {!otpStep && <ValidationHint v={emailV} />}
              </div>

              {/* ── Email OTP box (appears after OTP is sent) ── */}
              {otpStep && (
                <div
                  className="rounded-xl p-3 space-y-2"
                  style={{
                    background: "hsl(270 100% 65% / 0.08)",
                    border: "1px solid hsl(270 100% 65% / 0.25)",
                  }}
                >
                  <div
                    className="text-[11px] font-body flex items-center gap-1.5"
                    style={{ color: "hsl(120 60% 65%)" }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>
                      OTP bheja gaya:{" "}
                      <span style={{ color: "hsl(0 0% 92%)" }}>{email}</span> —
                      inbox (aur spam) check karo
                    </span>
                  </div>

                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    className={inputClass}
                    style={{
                      ...inputStyle,
                      textAlign: "center",
                      letterSpacing: "0.4em",
                      fontSize: "20px",
                      fontFamily: "'Orbitron', monospace",
                    }}
                    placeholder="0  0  0  0  0  0"
                    autoComplete="one-time-code"
                    autoFocus
                  />

                  <div className="flex items-center justify-between px-1">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpStep(false);
                        setOtp("");
                        setError("");
                      }}
                      className="text-[10px] font-body underline"
                      style={{ color: "hsl(250 10% 55%)" }}
                    >
                      ← Email change karo
                    </button>
                    <button
                      type="button"
                      disabled={otpResendCooldown > 0 || otpSending}
                      onClick={sendEmailOtp}
                      className="text-[10px] font-body disabled:opacity-40 transition-opacity"
                      style={{ color: "hsl(270 100% 75%)" }}
                    >
                      {otpSending ? (
                        <span className="flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Bhej rahe...
                        </span>
                      ) : otpResendCooldown > 0 ? (
                        `Resend (${otpResendCooldown}s)`
                      ) : (
                        "Resend karo"
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Date of Birth */}
              <div>
                <label
                  className="block text-xs font-body mb-1 px-1"
                  style={{ color: "hsl(250 10% 65%)" }}
                >
                  Date of Birth (18+ zaruri hai)
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  required
                  disabled={otpStep}
                  max={new Date(Date.now() - 18 * 365 * 86400000)
                    .toISOString()
                    .slice(0, 10)}
                  className={inputClass}
                  style={{
                    ...inputStyle,
                    colorScheme: "dark",
                    color: dob ? inputStyle.color : "hsl(250 10% 50%)",
                    ...(otpStep ? { opacity: 0.5 } : {}),
                  }}
                />
              </div>
            </>
          )}

          {/* ══════════════ LOGIN IDENTIFIER ══════════════ */}
          {isLogin && (
            <div className="relative">
              {loginIsPhone() ? (
                <Phone
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "hsl(250 10% 55%)" }}
                />
              ) : (
                <Mail
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "hsl(250 10% 55%)" }}
                />
              )}
              <input
                type="text"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                required
                className={`${inputClass} pl-10`}
                style={inputStyle}
                placeholder="Email ya Mobile Number"
                autoComplete="username"
                inputMode="email"
              />
            </div>
          )}

          {/* ══════════════ PASSWORD ══════════════ */}
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              disabled={!isLogin && otpStep}
              className={`${inputClass} pr-12`}
              style={{
                ...inputStyle,
                ...(!isLogin && otpStep ? { opacity: 0.5 } : {}),
              }}
              placeholder="Password (min 6 characters)"
              autoComplete={isLogin ? "current-password" : "new-password"}
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-4 top-1/2 -translate-y-1/2"
              style={{ color: "hsl(250 10% 65%)" }}
            >
              {showPw ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* ══════════════ AGREE CHECKBOX (register only) ══════════════ */}
          {!isLogin && (
            <label
              className="flex items-start gap-2 text-xs font-body"
              style={{ color: "hsl(250 10% 75%)" }}
            >
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="mt-0.5"
                style={{ accentColor: "hsl(270 100% 65%)" }}
              />
              <span>
                Mein 18+ hoon aur{" "}
                <Link
                  to="/terms"
                  className="underline"
                  style={{ color: "hsl(270 100% 72%)" }}
                >
                  Terms
                </Link>
                ,{" "}
                <Link
                  to="/privacy"
                  className="underline"
                  style={{ color: "hsl(270 100% 72%)" }}
                >
                  Privacy
                </Link>
                ,{" "}
                <Link
                  to="/refund"
                  className="underline"
                  style={{ color: "hsl(270 100% 72%)" }}
                >
                  Refund
                </Link>{" "}
                aur{" "}
                <Link
                  to="/responsible-gaming"
                  className="underline"
                  style={{ color: "hsl(270 100% 72%)" }}
                >
                  Responsible Gaming
                </Link>{" "}
                policy accept karta/karti hoon.
              </span>
            </label>
          )}

          {/* ══════════════ ERROR DISPLAY ══════════════ */}
          {error === "DB_PAUSED" ? (
            <DbPausedBanner />
          ) : error ? (
            <div
              className="px-4 py-2 rounded-xl text-sm font-body"
              style={{
                background: "hsl(0 80% 60% / 0.15)",
                border: "1px solid hsl(0 80% 60% / 0.35)",
                color: "hsl(0 80% 75%)",
              }}
            >
              {error}
            </div>
          ) : null}

          {/* ══════════════ SUBMIT BUTTON ══════════════ */}
          <button
            type="submit"
            disabled={submitDisabled}
            className="w-full py-4 font-display text-sm font-bold tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              background: "hsl(270 100% 72%)",
              color: "white",
              boxShadow: "0 0 24px hsl(270 100% 72% / 0.5)",
            }}
          >
            {submitting || otpSending ? (
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : isLogin ? (
              <>
                <LogIn className="w-4 h-4" /> LOGIN
              </>
            ) : otpStep ? (
              <>
                <ShieldCheck className="w-4 h-4" /> VERIFY & CREATE ACCOUNT
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" /> GET EMAIL OTP
              </>
            )}
          </button>
        </form>

        {/* ── Switch mode link ── */}
        <button
          onClick={() => {
            setIsLogin(!isLogin);
            setError("");
            setOtpStep(false);
            setOtp("");
            setLoginId("");
          }}
          className="mt-5 text-sm font-body transition-colors relative z-10"
          style={{ color: "hsl(270 100% 72%)" }}
        >
          {isLogin
            ? "Naye player? Register karo →"
            : "Pehle se account hai? Login karo →"}
        </button>

        {/* ── Forgot password (login only) ── */}
        {isLogin && (
          <Link
            to="/forgot-password"
            className="mt-2 text-xs font-body transition-colors relative z-10"
            style={{ color: "hsl(270 80% 75%)" }}
          >
            Password bhool gaye? Reset karo
          </Link>
        )}
      </div>
    </div>
  );
};

export default Login;
