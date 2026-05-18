import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { authApi } from "@/lib/api";

const inputClass = "w-full px-4 py-3 rounded-xl font-body text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/30";
const inputStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

export default function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Supabase fires PASSWORD_RECOVERY when the user lands here from the email link.
    // The hash params are auto-consumed by the SDK.
    const { data: sub } = supabase.auth.onAuthStateChange((evt) => {
      if (evt === "PASSWORD_RECOVERY" || evt === "SIGNED_IN") setReady(true);
    });
    // If they refreshed the page after recovery, the session is already present.
    supabase.auth.getSession().then(({ data }) => { if (data.session) setReady(true); });
    return () => sub.subscription.unsubscribe();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    if (pw.length < 6) { setErr("Password kam se kam 6 chars ka rakho"); return; }
    if (pw !== pw2)    { setErr("Dono passwords match nahi karte"); return; }
    setLoading(true);
    try {
      await (authApi as any).updatePassword(pw);
      setMsg("Password update ho gaya! Redirecting...");
      setTimeout(() => navigate("/login", { replace: true }), 1200);
    } catch (e2) {
      setErr((e2 as Error).message || "Password update fail ho gaya");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="app-screen flex flex-col items-center justify-center px-6"
      style={{ background: "hsl(250 25% 8%)" }}
    >
      <div className="w-full max-w-sm">
        <button
          onClick={() => navigate("/login")}
          className="inline-flex items-center gap-2 mb-6 text-xs font-body"
          style={{ color: "hsl(250 10% 65%)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Login
        </button>

        <h1 className="font-display text-2xl font-bold mb-2" style={{ color: "hsl(0 0% 95%)" }}>
          Naya Password
        </h1>
        <p className="text-xs font-body mb-6" style={{ color: "hsl(250 10% 60%)" }}>
          {ready
            ? "Apna naya password set karo."
            : "Reset link verify ho raha hai..."}
        </p>

        <form onSubmit={submit} className="space-y-3">
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "hsl(250 10% 55%)" }} />
            <input
              type="password" value={pw} onChange={(e) => setPw(e.target.value)}
              placeholder="Naya password"
              className={inputClass + " pl-10"}
              style={inputStyle}
              autoComplete="new-password"
              disabled={!ready}
            />
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "hsl(250 10% 55%)" }} />
            <input
              type="password" value={pw2} onChange={(e) => setPw2(e.target.value)}
              placeholder="Confirm password"
              className={inputClass + " pl-10"}
              style={inputStyle}
              autoComplete="new-password"
              disabled={!ready}
            />
          </div>

          {err && (
            <p className="text-xs font-body p-2 rounded-lg text-center"
              style={{ background: "hsl(0 80% 55% / 0.1)", color: "hsl(0 80% 70%)" }}>{err}</p>
          )}
          {msg && (
            <p className="text-xs font-body p-2 rounded-lg text-center"
              style={{ background: "hsl(120 60% 45% / 0.1)", color: "hsl(120 60% 60%)" }}>{msg}</p>
          )}

          <button
            type="submit"
            disabled={!ready || loading}
            className="w-full py-3 rounded-xl font-display text-xs tracking-widest disabled:opacity-50 flex items-center justify-center gap-2"
            style={{ background: "hsl(270 100% 65%)", color: "white" }}
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : null}
            {loading ? "UPDATE HO RAHA..." : "PASSWORD UPDATE KARO"}
          </button>
        </form>
      </div>
    </div>
  );
}
