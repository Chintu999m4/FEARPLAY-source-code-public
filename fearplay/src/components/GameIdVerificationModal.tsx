import { useState } from "react";
import { Shield, CheckCircle, Clock, X, AlertTriangle, Gamepad2 } from "lucide-react";
import { gameIdApi, type GameIdStatus } from "@/lib/api";

interface Props {
  status: GameIdStatus | null;
  onClose: () => void;
  onSuccess: () => void;
}

const inputCls = "w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none focus:ring-2 focus:ring-purple-500/30 transition-all";
const inputSt = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

export default function GameIdVerificationModal({ status, onClose, onSuccess }: Props) {
  const [uid, setUid] = useState(status?.ff_uid || "");
  const [name, setName] = useState(status?.free_fire_name || "");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");
  const [success, setSuccess] = useState(false);

  const gameStatus = status?.game_id_status || "unverified";
  const rejection = status?.verif_request?.reject_reason || null;

  const handleSubmit = async () => {
    setMsg("");
    if (!uid.trim()) { setMsg("Free Fire UID zaroori hai"); return; }
    if (!/^\d{9,12}$/.test(uid.trim())) { setMsg("UID sirf 9-12 digits ka hona chahiye"); return; }
    if (!name.trim()) { setMsg("Free Fire mein apna in-game naam daalo"); return; }
    if (name.trim().length < 2) { setMsg("Naam bahut chhota hai"); return; }

    setSubmitting(true);
    try {
      await gameIdApi.submitVerification(uid.trim(), name.trim());
      setSuccess(true);
      setTimeout(() => { onSuccess(); }, 1800);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl p-5 pb-8 space-y-4"
        style={{ background: "hsl(250 25% 10%)", border: "1px solid hsl(260 15% 22%)", borderBottom: "none" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: "hsl(270 100% 65% / 0.15)", border: "1px solid hsl(270 100% 65% / 0.3)" }}>
              <Shield className="w-4 h-4" style={{ color: "hsl(270 100% 65%)" }} />
            </div>
            <div>
              <p className="font-display text-sm font-bold" style={{ color: "hsl(0 0% 95%)" }}>GAME ID VERIFICATION</p>
              <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 50%)" }}>Tournament join karne ke liye zaroori</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: "hsl(255 15% 16%)" }}>
            <X className="w-4 h-4" style={{ color: "hsl(250 10% 55%)" }} />
          </button>
        </div>

        {/* Already pending */}
        {gameStatus === "pending" && (
          <div className="flex items-start gap-3 p-4 rounded-2xl"
            style={{ background: "hsl(40 100% 55% / 0.1)", border: "1px solid hsl(40 100% 55% / 0.25)" }}>
            <Clock className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: "hsl(40 100% 65%)" }} />
            <div>
              <p className="font-display text-sm font-bold" style={{ color: "hsl(40 100% 65%)" }}>Review Ho Raha Hai</p>
              <p className="text-xs font-body mt-1 leading-relaxed" style={{ color: "hsl(40 80% 75%)" }}>
                Aapka Game ID verification request admin ke paas bhej di gayi hai. Admin 24 ghante mein review karega.
                Approval ke baad aap tournaments join kar sakenge.
              </p>
            </div>
          </div>
        )}

        {/* Already verified */}
        {gameStatus === "verified" && (
          <div className="flex items-start gap-3 p-4 rounded-2xl"
            style={{ background: "hsl(120 60% 45% / 0.1)", border: "1px solid hsl(120 60% 45% / 0.2)" }}>
            <CheckCircle className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: "hsl(120 60% 55%)" }} />
            <div>
              <p className="font-display text-sm font-bold" style={{ color: "hsl(120 60% 60%)" }}>Game ID Verified!</p>
              <p className="text-xs font-body mt-1" style={{ color: "hsl(120 50% 70%)" }}>
                FF UID: {status?.ff_uid} · {status?.free_fire_name}
              </p>
            </div>
          </div>
        )}

        {/* Rejected — show reason + let re-submit */}
        {gameStatus === "rejected" && (
          <div className="flex items-start gap-3 p-3 rounded-2xl"
            style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.25)" }}>
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: "hsl(0 80% 65%)" }} />
            <div>
              <p className="font-display text-xs font-bold" style={{ color: "hsl(0 80% 70%)" }}>Pehli Request Reject Ho Gayi</p>
              {rejection && <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(0 70% 75%)" }}>Reason: {rejection}</p>}
              <p className="text-[10px] font-body mt-1" style={{ color: "hsl(250 10% 60%)" }}>Sahi details ke saath dobara submit karein.</p>
            </div>
          </div>
        )}

        {/* Success */}
        {success && (
          <div className="flex items-center gap-3 p-4 rounded-2xl"
            style={{ background: "hsl(120 60% 45% / 0.12)", border: "1px solid hsl(120 60% 45% / 0.3)" }}>
            <CheckCircle className="w-5 h-5" style={{ color: "hsl(120 60% 55%)" }} />
            <p className="font-display text-sm font-bold" style={{ color: "hsl(120 60% 60%)" }}>Request Bhej Di! Admin review karega.</p>
          </div>
        )}

        {/* Form — show if unverified or rejected */}
        {(gameStatus === "unverified" || gameStatus === "rejected") && !success && (
          <>
            {/* Reward Info Card */}
            <div className="flex items-center gap-3 p-3 rounded-2xl"
              style={{ background: "linear-gradient(135deg, hsl(40 100% 55% / 0.18), hsl(40 100% 40% / 0.08))", border: "1px solid hsl(40 100% 55% / 0.4)" }}>
              <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ background: "hsl(40 100% 55% / 0.2)", border: "1px solid hsl(40 100% 55% / 0.4)" }}>
                <span className="text-lg">🎁</span>
              </div>
              <div>
                <p className="font-display text-[11px] font-bold" style={{ color: "hsl(40 100% 65%)" }}>GAME ID VERIFY KARO — C5 COINS REWARD PAO!</p>
                <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(40 80% 75%)" }}>
                  Pehli baar verify hone par C5 Coins bonus wallet mein add hoga.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 p-3 rounded-xl"
              style={{ background: "hsl(270 100% 65% / 0.06)", border: "1px solid hsl(270 100% 65% / 0.15)" }}>
              <Gamepad2 className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: "hsl(270 100% 70%)" }} />
              <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(270 80% 80%)" }}>
                Apna <strong>Free Fire UID</strong> aur <strong>in-game naam</strong> enter karo. Admin verify karega aur approve hone ke baad aap tournaments join kar sakoge.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-body mb-1.5 block font-medium" style={{ color: "hsl(250 10% 55%)" }}>
                  Free Fire UID <span style={{ color: "hsl(0 80% 65%)" }}>*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className={inputCls}
                  style={inputSt}
                  placeholder="9-12 digit ka UID (e.g. 1234567890)"
                  value={uid}
                  onChange={e => setUid(e.target.value.replace(/\D/g, "").slice(0, 12))}
                  maxLength={12}
                />
                <p className="text-[9px] font-body mt-1" style={{ color: "hsl(250 10% 40%)" }}>
                  Free Fire app → Profile → UID number (numbers only)
                </p>
              </div>

              <div>
                <label className="text-[10px] font-body mb-1.5 block font-medium" style={{ color: "hsl(250 10% 55%)" }}>
                  Free Fire In-Game Naam <span style={{ color: "hsl(0 80% 65%)" }}>*</span>
                </label>
                <input
                  type="text"
                  className={inputCls}
                  style={inputSt}
                  placeholder="Apna FF naam daalo (jaise dikha ho game mein)"
                  value={name}
                  onChange={e => setName(e.target.value.slice(0, 50))}
                  maxLength={50}
                />
              </div>
            </div>

            {msg && (
              <p className="text-[11px] font-body px-1" style={{ color: "hsl(0 80% 68%)" }}>{msg}</p>
            )}

            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-all active:scale-95"
              style={{
                background: "linear-gradient(135deg, hsl(270 100% 65%), hsl(200 100% 55%))",
                color: "white",
                boxShadow: "0 0 20px hsl(270 100% 65% / 0.3)",
              }}
            >
              {submitting ? (
                <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> SUBMIT HO RAHA...</>
              ) : (
                <><Shield className="w-4 h-4" /> VERIFICATION REQUEST BHEJO</>
              )}
            </button>

            <p className="text-[9px] font-body text-center" style={{ color: "hsl(250 10% 40%)" }}>
              ⚡ Admin typically 24 ghante mein review karta hai
            </p>
          </>
        )}
      </div>
    </div>
  );
}
