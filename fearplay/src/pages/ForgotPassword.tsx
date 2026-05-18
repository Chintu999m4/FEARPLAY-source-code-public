import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, ArrowLeft, Check, KeyRound, Eye, EyeOff } from "lucide-react";
import { authApi } from "@/lib/api";

const inputClass = "w-full px-4 py-3 rounded-xl font-body text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/30";
const inputStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 20%)", color: "hsl(0 0% 95%)" };

type Phase = "form" | "otp_sent" | "set_password" | "done";

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("form");

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const sendOtp = async () => {
    setErr(""); setMsg("");
    if (!email.trim() || !email.includes("@")) { setErr("Valid email daalo"); return; }
    setLoading(true);
    try {
      await (authApi as any).sendEmailForgotOtp(email.trim());
    } catch {
      /* always show success to avoid revealing registered emails */
    }
    setPhase("otp_sent");
    setResendCooldown(60);
    setMsg("OTP aapke email pe bheja gaya. Inbox + spam check karo.");
    setLoading(false);
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    if (!otp.trim() || otp.trim().length !== 6) { setErr("6-digit OTP daalo"); return; }
    setLoading(true);
    try {
      await (authApi as any).verifyEmailForgotOtp(email.trim(), otp.trim());
      setPhase("set_password");
      setMsg("OTP verified! Ab naya password set karo.");
    } catch (e2) {
      setErr((e2 as Error).message || "OTP galat hai ya expire ho gaya. Dobara try karo.");
    } finally {
      setLoading(false);
    }
  };

  const setPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    if (!newPassword || newPassword.length < 6) { setErr("Password minimum 6 characters ka hona chahiye"); return; }
    if (newPassword !== confirmPassword) { setErr("Dono passwords match nahi kar rahe"); return; }
    setLoading(true);
    try {
      await (authApi as any).setNewForgotPassword(newPassword);
      setPhase("done");
      setMsg("Password successfully set ho gaya! Ab login kar sakte ho.");
    } catch (e2) {
      setErr((e2 as Error).message || "Password set nahi ho paya. Dobara try karo.");
    } finally {
      setLoading(false);
    }
  };

  const resendOtp = async () => {
    setErr(""); setMsg(""); setLoading(true);
    try { await (authApi as any).sendEmailForgotOtp(email.trim()); } catch {}
    setResendCooldown(60);
    setMsg("OTP dobara bhej diya gaya.");
    setLoading(false);
  };

  return (
    <div className="app-screen flex flex-col items-center justify-center px-6" style={{ background: "hsl(250 25% 8%)" }}>
      <div className="w-full max-w-sm">
        <Link
          to="/login"
          className="inline-flex items-center gap-2 mb-6 text-xs font-body transition-colors hover:opacity-80"
          style={{ color: "hsl(250 15% 72%)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Login pe wapas jao
        </Link>

        <h1 className="font-display text-2xl font-bold mb-1" style={{ color: "hsl(0 0% 95%)" }}>
          Password Reset
        </h1>
        <p className="text-xs font-body mb-5" style={{ color: "hsl(250 10% 62%)" }}>
          Email pe OTP bhejenge, phir naya password set karo
        </p>

        {/* Step indicator */}
        {phase !== "form" && phase !== "done" && (
          <div className="flex items-center gap-2 mb-5">
            {[
              { label: "1. Send OTP" },
              { label: "2. Verify OTP" },
              { label: "3. New Password" },
            ].map((s, i) => {
              const idx = ["form", "otp_sent", "set_password"].indexOf(phase);
              const done = i < idx;
              const active = i === idx;
              return (
                <div key={i} className="flex items-center gap-1 flex-1">
                  <div className="flex-1 flex flex-col items-center">
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-display font-bold mb-0.5"
                      style={{
                        background: done || active ? "hsl(270 100% 65%)" : "hsl(255 15% 18%)",
                        color: done || active ? "white" : "hsl(250 10% 40%)",
                      }}
                    >
                      {done ? <Check className="w-3 h-3" /> : i + 1}
                    </div>
                    <span className="text-[8px] font-body text-center leading-tight" style={{ color: active ? "hsl(270 100% 75%)" : "hsl(250 10% 40%)" }}>
                      {s.label}
                    </span>
                  </div>
                  {i < 2 && <div className="w-4 h-px mb-4" style={{ background: done ? "hsl(270 100% 65%)" : "hsl(255 15% 20%)" }} />}
                </div>
              );
            })}
          </div>
        )}

        {/* STEP 1: Enter email & send OTP */}
        {phase === "form" && (
          <div className="space-y-3">
            <p className="text-xs font-body mb-3" style={{ color: "hsl(250 10% 60%)" }}>
              Registered email daalo — 6-digit OTP bhejenge.
            </p>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "hsl(250 10% 55%)" }} />
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={`${inputClass} pl-10`}
                style={inputStyle}
                autoComplete="email"
                onKeyDown={e => e.key === "Enter" && sendOtp()}
              />
            </div>
            {err && (
              <p className="text-xs font-body p-2 rounded-lg text-center" style={{ background: "hsl(0 80% 55% / 0.1)", color: "hsl(0 80% 70%)" }}>
                {err}
              </p>
            )}
            <button
              type="button"
              onClick={sendOtp}
              disabled={loading || !email.trim() || !email.includes("@")}
              className="w-full py-3 rounded-xl font-display text-xs tracking-widest disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ background: "hsl(270 100% 65%)", color: "white" }}
            >
              {loading
                ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                : <Mail className="w-3.5 h-3.5" />}
              {loading ? "OTP BHEJ RAHA HAI..." : "OTP BHEJO"}
            </button>
          </div>
        )}

        {/* STEP 2: Verify OTP */}
        {phase === "otp_sent" && (
          <form onSubmit={verifyOtp} className="space-y-3">
            {msg && (
              <div className="p-2 rounded-xl text-xs font-body text-center" style={{ background: "hsl(270 80% 65% / 0.1)", border: "1px solid hsl(270 80% 65% / 0.25)", color: "hsl(250 15% 75%)" }}>
                {msg}
              </div>
            )}
            <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
              Email: <strong style={{ color: "hsl(0 0% 85%)" }}>{email}</strong>
            </p>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={otp}
              onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className={inputClass}
              style={{ ...inputStyle, textAlign: "center", letterSpacing: "0.4em", fontSize: "20px" }}
              placeholder="000000"
              autoComplete="one-time-code"
              autoFocus
            />
            {err && (
              <p className="text-xs font-body p-2 rounded-lg text-center" style={{ background: "hsl(0 80% 55% / 0.1)", color: "hsl(0 80% 70%)" }}>
                {err}
              </p>
            )}
            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full py-3 rounded-xl font-display text-xs tracking-widest disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ background: "hsl(270 100% 65%)", color: "white" }}
            >
              {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
              {loading ? "VERIFY HO RAHA HAI..." : "OTP VERIFY KARO"}
            </button>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => { setPhase("form"); setOtp(""); setErr(""); setMsg(""); }}
                className="text-xs font-body"
                style={{ color: "hsl(250 10% 60%)" }}
              >
                ← Wapas
              </button>
              <button
                type="button"
                disabled={resendCooldown > 0 || loading}
                onClick={resendOtp}
                className="text-xs font-body disabled:opacity-40"
                style={{ color: "hsl(270 100% 72%)" }}
              >
                {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : "OTP Resend karo"}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: Set new password */}
        {phase === "set_password" && (
          <form onSubmit={setPassword} className="space-y-3">
            {msg && (
              <div className="p-2 rounded-xl text-xs font-body text-center" style={{ background: "hsl(120 60% 45% / 0.1)", border: "1px solid hsl(120 60% 45% / 0.25)", color: "hsl(120 60% 65%)" }}>
                <Check className="w-3.5 h-3.5 inline mr-1" />{msg}
              </div>
            )}
            <div>
              <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Naya Password</label>
              <div className="relative">
                <input
                  type={showPw ? "text" : "password"}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className={`${inputClass} pr-10`}
                  style={inputStyle}
                  autoComplete="new-password"
                  autoFocus
                />
                <button type="button" onClick={() => setShowPw(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: "hsl(250 10% 55%)" }}>
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Password Confirm Karo</label>
              <div className="relative">
                <input
                  type={showConfirmPw ? "text" : "password"}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Same password dobara daalo"
                  className={`${inputClass} pr-10`}
                  style={inputStyle}
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowConfirmPw(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: "hsl(250 10% 55%)" }}>
                  {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword && newPassword !== confirmPassword && (
                <p className="text-[10px] font-body mt-1" style={{ color: "hsl(0 80% 70%)" }}>Passwords match nahi kar rahe</p>
              )}
              {confirmPassword && newPassword === confirmPassword && newPassword.length >= 6 && (
                <p className="text-[10px] font-body mt-1" style={{ color: "hsl(120 60% 65%)" }}>✓ Passwords match</p>
              )}
            </div>
            {err && (
              <p className="text-xs font-body p-2 rounded-lg text-center" style={{ background: "hsl(0 80% 55% / 0.1)", color: "hsl(0 80% 70%)" }}>
                {err}
              </p>
            )}
            <button
              type="submit"
              disabled={loading || newPassword.length < 6 || newPassword !== confirmPassword}
              className="w-full py-3 rounded-xl font-display text-xs tracking-widest disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ background: "hsl(270 100% 65%)", color: "white" }}
            >
              {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
              {loading ? "PASSWORD SET HO RAHA HAI..." : "PASSWORD SET KARO"}
            </button>
          </form>
        )}

        {/* DONE */}
        {phase === "done" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl text-sm font-body text-center space-y-2" style={{ background: "hsl(120 60% 45% / 0.1)", border: "1px solid hsl(120 60% 45% / 0.25)", color: "hsl(120 60% 65%)" }}>
              <Check className="w-8 h-8 mx-auto mb-2" />
              <p className="font-display font-bold">Password Set Ho Gaya!</p>
              <p className="text-xs" style={{ color: "hsl(250 10% 65%)" }}>{msg}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="w-full py-3 rounded-xl font-display text-xs tracking-widest flex items-center justify-center gap-2"
              style={{ background: "hsl(270 100% 65%)", color: "white" }}
            >
              LOGIN KARO
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
