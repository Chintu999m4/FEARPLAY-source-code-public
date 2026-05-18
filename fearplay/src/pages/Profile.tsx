import { useState, useEffect, useCallback, useRef } from "react";
import { Trophy, Swords, Star, Gamepad2, Edit3, Save, X, Camera, Shield, CheckCircle, Clock, Download, Upload, LogOut, Flag, Mail, MessageCircle, QrCode, Info, Lock, Gift } from "lucide-react";
import TopBar from "@/components/TopBar";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { authApi, tournamentApi, leaderboardApi, kycApi, syncApi, reportApi, gameIdApi, type MyRegistration, type LeaderboardEntry, type GameIdStatus } from "@/lib/api";
import GameIdVerificationModal from "@/components/GameIdVerificationModal";

const ADMIN_EMAIL = "fearplayadmin95566@gmail.com";
const ADMIN_WHATSAPP = ""; // optional — leave blank to hide WhatsApp button

interface MyReport {
  id: string; tournament_id: string; tournament_name: string;
  reported_uid: string; reason: string; status: string; created_at: string;
}

const inputClass = "w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/30";
const inputStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

const Profile = () => {
  const { user, updateProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"stats" | "matches" | "reports" | "kyc" | "sync" | "gameid">("stats");
  type MyReport = { id: string; tournament_id: string; tournament_name: string; reported_uid: string; reason: string; status: string; created_at: string };
  const [myReports, setMyReports] = useState<MyReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editUid, setEditUid] = useState("");
  const [editPhoto, setEditPhoto] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [editMsg, setEditMsg] = useState("");
  const [nameChecking, setNameChecking] = useState(false);
  const [nameTaken, setNameTaken] = useState(false);
  const [nameSuggestions, setNameSuggestions] = useState<string[]>([]);
  const nameCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [myRegs, setMyRegs] = useState<MyRegistration[]>([]);
  const [lbEntry, setLbEntry] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [kycStatus, setKycStatus] = useState<"none"|"pending"|"verified"|"rejected">("none");
  const [kycUid, setKycUid] = useState("");
  const [kycMsg, setKycMsg] = useState("");
  const [kycFirstName, setKycFirstName] = useState("");
  const [kycLastName, setKycLastName] = useState("");
  const [kycUpiId, setKycUpiId] = useState("");
  const [kycQr, setKycQr] = useState("");
  /* Bug #15: KYC rejection reason */
  const [kycRejectionReason, setKycRejectionReason] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState("");

  // Fix #24: broken profile image fallback
  const [imgError, setImgError] = useState(false);
  // Fix #22: phone OTP verification states
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneOtpCode, setPhoneOtpCode] = useState("");
  const [phoneOtpBusy, setPhoneOtpBusy] = useState(false);
  const [phoneOtpMsg, setPhoneOtpMsg] = useState("");
  const [pendingPhone, setPendingPhone] = useState("");

  // Game ID state
  const [gameIdStatus, setGameIdStatus] = useState<GameIdStatus | null>(null);
  const [showGameIdModal, setShowGameIdModal] = useState(false);
  const [showChangeFlow, setShowChangeFlow] = useState(false);
  const [changeStep, setChangeStep] = useState<"confirm"|"form">("confirm");
  const [changeNewUid, setChangeNewUid] = useState("");
  const [changeNewName, setChangeNewName] = useState("");
  const [changeMsg, setChangeMsg] = useState("");
  const [changeBusy, setChangeBusy] = useState(false);

  /* Redirect unauthenticated users via effect (cannot early-return before hooks). */
  useEffect(() => {
    if (!user) navigate("/login");
  }, [user, navigate]);

  const fetchData = useCallback(async () => {
    try {
      const [regRes, lbRes, kycRes, gameIdRes] = await Promise.all([
        tournamentApi.myRegistrations().catch(() => ({ registrations: [] as MyRegistration[] })),
        leaderboardApi.list().catch(() => ({ leaderboard: [] as LeaderboardEntry[] })),
        kycApi.getMyKyc().catch(() => ({ kyc_status: "none" as const, ff_uid: null })),
        gameIdApi.getStatus().catch(() => null),
      ]);
      setMyRegs(regRes.registrations);
      const entry = lbRes.leaderboard.find(e => e.user_id === user?.id) || null;
      setLbEntry(entry);
      setKycStatus(kycRes.kyc_status as "none"|"pending"|"verified"|"rejected");
      setKycRejectionReason((kycRes as any).rejection_reason || null);
      setKycFirstName((kycRes as any).bank_first_name || "");
      setKycLastName((kycRes as any).bank_last_name || "");
      setKycUpiId((kycRes as any).bank_upi_id || "");
      setKycQr((kycRes as any).bank_qr_url || "");
      setGameIdStatus(gameIdRes);
    } catch {
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const fetchMyReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const r = await (reportApi as any).getMyReports();
      setMyReports(r.reports as MyReport[]);
    } catch {
      setMyReports([]);
    } finally { setReportsLoading(false); }
  }, []);

  useEffect(() => {
    if (activeTab === "reports") fetchMyReports();
  }, [activeTab, fetchMyReports]);

  if (!user) return null;

  const startEdit = () => {
    setEditName(user.display_name || "");
    setEditUid(user.ff_uid || "");
    setEditPhoto(user.photo_url || "");
    setEditPhone((user.phone || "").replace(/^\+91/, "").replace(/\D/g, ""));
    setEditing(true);
    setEditMsg("");
    setNameTaken(false);
    setNameSuggestions([]);
  };

  const handleNameChange = (val: string) => {
    setEditName(val);
    setNameTaken(false);
    setNameSuggestions([]);
    if (nameCheckTimer.current) clearTimeout(nameCheckTimer.current);
    const trimmed = val.trim();
    if (!trimmed || trimmed === (user.display_name || "").trim()) return;
    if (trimmed.length < 2) return;
    setNameChecking(true);
    nameCheckTimer.current = setTimeout(async () => {
      try {
        const taken = await (authApi as any).checkDisplayNameExists(trimmed);
        setNameTaken(taken);
        if (taken) {
          const suggestions = await (authApi as any).suggestDisplayNames(trimmed, 4).catch(() => []);
          setNameSuggestions(suggestions);
        }
      } catch { /* ignore */ }
      finally { setNameChecking(false); }
    }, 600);
  };

  // Auto-compress any image to <=300KB jpeg, max 800x800. No size errors thrown.
  const handlePhotoFile = (file?: File) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/bmp"];
    if (!allowed.includes(file.type)) { setEditMsg("Sirf image file allow hai (JPG/PNG/WEBP/GIF/BMP)"); return; }
    setEditMsg("Photo compress ho rahi hai…");
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl.startsWith("data:image/")) { setEditMsg("Image file corrupt lag rahi hai. Dusri try karo."); return; }
      const img = new Image();
      img.onload = () => {
        try {
          const MAX = 800;
          let w = img.width, h = img.height;
          if (w > MAX || h > MAX) {
            if (w >= h) { h = Math.round((h * MAX) / w); w = MAX; }
            else        { w = Math.round((w * MAX) / h); h = MAX; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) { setEditMsg("Browser canvas nahi support karta"); return; }
          ctx.drawImage(img, 0, 0, w, h);
          // Iteratively reduce quality till <=300KB
          let q = 0.9;
          let out = canvas.toDataURL("image/jpeg", q);
          while (out.length > 400_000 && q > 0.4) {
            q -= 0.1;
            out = canvas.toDataURL("image/jpeg", q);
          }
          setEditPhoto(out);
          setEditMsg("");
        } catch {
          setEditMsg("Photo compress nahi ho payi. Dusri try karo.");
        }
      };
      img.onerror = () => setEditMsg("Image valid nahi hai");
      img.src = dataUrl;
    };
    reader.onerror = () => setEditMsg("Photo load nahi ho paya");
    reader.readAsDataURL(file);
  };

  // FIX #9 — Phone OTP: was using broken `(window as any).__supabaseClient`
  // Now uses proper supabase import and supabase.auth.updateUser({ phone })
  // which triggers Supabase to send an OTP to verify the new phone number.
  const handleRequestPhoneOtp = async () => {
    const phone = `+91${editPhone}`;
    setPhoneOtpBusy(true); setPhoneOtpMsg("");
    try {
      const { supabase: sb } = await import("@/lib/supabase");
      const { error } = await sb.auth.updateUser({ phone });
      if (error) throw error;
      setPendingPhone(phone);
      setPhoneOtpSent(true);
      setPhoneOtpMsg("OTP bhej diya gaya — check karo");
    } catch (e) {
      const msg = (e as Error)?.message || "";
      // Supabase phone auth may not be enabled in project settings —
      // graceful fallback: save phone directly without OTP (admin can enable later).
      if (
        msg.includes("Phone provider") ||
        msg.includes("not enabled") ||
        msg.includes("Twilio") ||
        msg.includes("phone_provider") ||
        msg.includes("422")
      ) {
        setPendingPhone(phone);
        setPhoneOtpSent(false);
        await doSaveProfile(phone);
      } else {
        setPhoneOtpMsg(msg || "OTP bhejne mein problem — dobara try karo");
      }
    } finally { setPhoneOtpBusy(false); }
  };

  const handleVerifyPhoneOtp = async () => {
    if (!phoneOtpCode.trim()) { setPhoneOtpMsg("OTP daalo"); return; }
    setPhoneOtpBusy(true); setPhoneOtpMsg("");
    try {
      const { supabase } = await import("@/lib/supabase");
      const { error } = await supabase.auth.verifyOtp({
        phone: pendingPhone,
        token: phoneOtpCode.trim(),
        type: "phone_change",
      });
      if (error) { setPhoneOtpMsg("OTP galat hai — dobara try karo"); return; }
      setPhoneOtpSent(false);
      setPhoneOtpCode("");
      await doSaveProfile(pendingPhone);
    } catch (e) {
      setPhoneOtpMsg((e as Error).message);
    } finally { setPhoneOtpBusy(false); }
  };

  const doSaveProfile = async (phoneToSave?: string) => {
    setSaving(true);
    const { error } = await updateProfile(editName.trim(), editUid.trim(), editPhoto, phoneToSave);
    setSaving(false);
    if (error) { setEditMsg(error); return; }
    setEditing(false);
    setEditMsg("");
    setNameTaken(false);
    setNameSuggestions([]);
    setPhoneOtpSent(false);
    setPhoneOtpCode("");
    setPhoneOtpMsg("");
  };

  const handleSave = async () => {
    if (!editName.trim()) { setEditMsg("Name required"); return; }
    // Fix #23: if Game ID is verified, skip UID validation (it's locked anyway)
    if (user.game_id_status !== "verified") {
      if (!editUid.trim()) { setEditMsg("Free Fire UID required"); return; }
      if (!/^\d{9,12}$/.test(editUid.trim())) { setEditMsg("FF UID 9-12 digits hona chahiye (sirf numbers, koi space/letter nahi)"); return; }
    }
    if (nameTaken) { setEditMsg("Yeh naam already kisi ne le liya hai. Dusra naam chuno."); return; }
    if (editPhone && (editPhone.length !== 10 || !/^\d{10}$/.test(editPhone))) { setEditMsg("Phone number 10 digits ka hona chahiye"); return; }

    const currentPhone = (user.phone || "").replace(/^\+91/, "").replace(/\D/g, "");
    const phoneChanged = editPhone && editPhone !== currentPhone;

    if (phoneChanged) {
      // Fix #22: phone changed — trigger OTP verification
      await handleRequestPhoneOtp();
      return;
    }
    const phoneToSave = editPhone ? `+91${editPhone}` : (user.phone || undefined);
    await doSaveProfile(phoneToSave);
  };

  const handleKycSubmit = async () => {
    const uid = kycUid.trim() || user.ff_uid || "";
    if (!uid) { setKycMsg("Free Fire UID dena zaroori hai"); return; }
    try {
      await kycApi.submitKyc(uid, {
        bank_first_name: kycFirstName,
        bank_last_name: kycLastName,
        bank_upi_id: kycUpiId,
        bank_qr_url: kycQr,
      });
      setKycStatus("pending");
      setKycMsg("KYC request bhej di! Admin verify karega.");
    } catch (e) {
      setKycMsg((e as Error).message);
    }
  };

  // Auto-compress QR upload similar to profile photo (max 600x600 jpg <=300KB)
  const handleQrFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl.startsWith("data:image/")) { setKycMsg("QR file invalid hai"); return; }
      const img = new Image();
      img.onload = () => {
        try {
          const MAX = 600;
          let w = img.width, h = img.height;
          if (w > MAX || h > MAX) {
            if (w >= h) { h = Math.round((h * MAX) / w); w = MAX; }
            else        { w = Math.round((w * MAX) / h); h = MAX; }
          }
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          const ctx = c.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          let q = 0.9;
          let out = c.toDataURL("image/jpeg", q);
          while (out.length > 350_000 && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
          setKycQr(out); setKycMsg("");
        } catch { setKycMsg("QR compress nahi ho payi"); }
      };
      img.onerror = () => setKycMsg("QR image invalid hai");
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleExport = () => {
    const data = syncApi.exportData();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fearplay-backup.json"; a.click();
    URL.revokeObjectURL(url);
    setSyncMsg("Data download ho gaya! Dusre device par import karo.");
  };

  const handleImport = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        syncApi.importData(String(reader.result));
        setSyncMsg("Data import ho gaya! Page reload karo.");
        setTimeout(() => window.location.reload(), 1500);
      } catch (e) {
        setSyncMsg("Invalid file - sahi backup file use karo");
      }
    };
    reader.readAsText(file);
  };

  return (
    <>
    <div className="app-screen">
      <TopBar title="PROFILE" />
      <div className="screen-content">
        <div className="px-4 pt-4">
          <div className="glass-card p-5" style={{ position: "relative" }}>
            <div style={{ position: "relative", zIndex: 1 }} className="flex items-center gap-4">
              {/* Fix #24: broken image fallback — if photo_url fails to load, show initial avatar */}
              {user.photo_url && !imgError ? (
                <img
                  src={user.photo_url}
                  alt={user.display_name}
                  className="w-16 h-16 rounded-full object-cover flex-shrink-0"
                  style={{ border: "2px solid hsl(270 100% 65% / 0.55)" }}
                  onError={() => setImgError(true)}
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center font-display text-2xl font-black flex-shrink-0"
                  style={{
                    background: "linear-gradient(135deg, hsl(270 100% 65% / 0.3), hsl(200 100% 55% / 0.2))",
                    border: "1px solid hsl(270 100% 65% / 0.4)",
                    color: "hsl(270 100% 65%)"
                  }}
                >
                  {(user.display_name || "?")[0].toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h2 className="font-display text-lg font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>
                  {user.display_name || "Player"}
                </h2>
                <p className="text-xs font-body" style={{ color: "hsl(250 10% 55%)" }}>
                  FF UID: {user.ff_uid || "—"}
                </p>
                <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(250 10% 40%)" }}>
                  {user.email}
                </p>
                {user.phone && (
                  <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(250 10% 40%)" }}>
                    📱 {user.phone}
                  </p>
                )}
              </div>
              <button
                onClick={startEdit}
                className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ background: "hsl(270 100% 65% / 0.15)", border: "1px solid hsl(270 100% 65% / 0.3)" }}
                title="Edit Profile"
              >
                <Edit3 className="w-3.5 h-3.5" style={{ color: "hsl(270 100% 65%)" }} />
              </button>
            </div>
          </div>
        </div>

        {editing && (
          <div className="px-4 mt-3">
            <div className="glass-card p-4 space-y-3" style={{ border: "1px solid hsl(270 100% 65% / 0.3)" }}>
              <div className="flex items-center justify-between">
                <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>EDIT PROFILE</p>
                <button onClick={() => setEditing(false)}>
                  <X className="w-4 h-4" style={{ color: "hsl(250 10% 55%)" }} />
                </button>
              </div>
              <div>
                <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Player Name</label>
                <div className="relative">
                  <input
                    type="text"
                    value={editName}
                    onChange={e => handleNameChange(e.target.value)}
                    className={inputClass}
                    style={{
                      ...inputStyle,
                      borderColor: nameTaken ? "hsl(0 80% 55%)" : nameChecking ? "hsl(270 100% 65% / 0.5)" : undefined,
                      paddingRight: "2rem",
                    }}
                    placeholder="Your player name"
                  />
                  {nameChecking && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
                  )}
                  {!nameChecking && nameTaken && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-display" style={{ color: "hsl(0 80% 70%)" }}>✗</span>
                  )}
                  {!nameChecking && !nameTaken && editName.trim() && editName.trim() !== (user.display_name || "").trim() && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-display" style={{ color: "hsl(120 60% 60%)" }}>✓</span>
                  )}
                </div>
                {nameTaken && (
                  <p className="text-[10px] font-body mt-1" style={{ color: "hsl(0 80% 70%)" }}>Yeh naam already kisi ne le liya hai</p>
                )}
                {nameTaken && nameSuggestions.length > 0 && (
                  <div className="mt-1.5">
                    <p className="text-[9px] font-body mb-1" style={{ color: "hsl(250 10% 55%)" }}>Suggestions:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {nameSuggestions.map(s => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => { setEditName(s); setNameTaken(false); setNameSuggestions([]); }}
                          className="px-2.5 py-1 rounded-lg font-display text-[10px]"
                          style={{ background: "hsl(270 100% 65% / 0.15)", border: "1px solid hsl(270 100% 65% / 0.35)", color: "hsl(270 100% 75%)" }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {/* Fix #23: FF UID locked when Game ID is verified */}
              <div>
                <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Free Fire UID</label>
                {user.game_id_status === "verified" ? (
                  <>
                    <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl" style={{ background: "hsl(120 60% 45% / 0.08)", border: "1px solid hsl(120 60% 45% / 0.25)" }}>
                      <Lock className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "hsl(120 60% 55%)" }} />
                      <span className="font-body text-sm flex-1" style={{ color: "hsl(0 0% 85%)" }}>{user.ff_uid}</span>
                      <span className="text-[9px] font-display px-1.5 py-0.5 rounded-full" style={{ background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)" }}>VERIFIED</span>
                    </div>
                    <p className="text-[9px] font-body mt-1" style={{ color: "hsl(250 10% 45%)" }}>UID verify hai — change ke liye Game ID tab use karo (C10 Coins fee)</p>
                  </>
                ) : (
                  <input type="text" value={editUid} onChange={e => setEditUid(e.target.value)} className={inputClass} style={inputStyle} placeholder="Your FF UID" />
                )}
              </div>
              <div>
                <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Mobile Number</label>
                {phoneOtpSent ? (
                  /* Fix #22: OTP verification UI */
                  <div className="space-y-2">
                    <div className="p-2.5 rounded-xl text-center" style={{ background: "hsl(270 100% 65% / 0.08)", border: "1px solid hsl(270 100% 65% / 0.25)" }}>
                      <p className="text-[10px] font-body" style={{ color: "hsl(270 100% 75%)" }}>OTP +91{editPhone} par bheja gaya</p>
                    </div>
                    <input
                      type="tel" inputMode="numeric"
                      className={inputClass}
                      style={{ ...inputStyle, letterSpacing: "0.3em", textAlign: "center" }}
                      placeholder="6-digit OTP"
                      value={phoneOtpCode}
                      onChange={e => setPhoneOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    />
                    {phoneOtpMsg && <p className="text-[10px] font-body" style={{ color: phoneOtpMsg.includes("bhej") ? "hsl(120 60% 60%)" : "hsl(0 80% 70%)" }}>{phoneOtpMsg}</p>}
                    <div className="flex gap-2">
                      <button type="button" onClick={() => { setPhoneOtpSent(false); setPhoneOtpCode(""); setPhoneOtpMsg(""); }}
                        className="flex-1 py-2 rounded-xl font-display text-xs" style={{ background: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)" }}>
                        Cancel
                      </button>
                      <button type="button" onClick={handleVerifyPhoneOtp} disabled={phoneOtpBusy || phoneOtpCode.length < 4}
                        className="flex-1 py-2 rounded-xl font-display text-xs disabled:opacity-50" style={{ background: "hsl(270 100% 65%)", color: "white" }}>
                        {phoneOtpBusy ? "..." : "VERIFY"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-body text-sm select-none" style={{ color: "hsl(250 10% 55%)" }}>+91</span>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={e => setEditPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      className={`${inputClass} pl-12`}
                      style={{ ...inputStyle, ...(editPhone.length === 10 ? { borderColor: "hsl(120 60% 45% / 0.5)" } : {}) }}
                      placeholder="10-digit number"
                      inputMode="tel"
                      autoComplete="tel"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Profile Photo</label>
                <label className="flex items-center gap-3 rounded-xl p-3 cursor-pointer" style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)" }}>
                  {editPhoto ? (
                    <img src={editPhoto} alt="Preview" className="w-12 h-12 rounded-full object-cover" />
                  ) : (
                    <span className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 75%)" }}><Camera className="w-5 h-5" /></span>
                  )}
                  <span className="text-xs font-body" style={{ color: "hsl(250 10% 70%)" }}>Photo choose karke save karo</span>
                  <input type="file" accept="image/*" className="hidden" onChange={e => handlePhotoFile(e.target.files?.[0])} />
                </label>
              </div>
              {editMsg && <p className="text-xs font-body" style={{ color: "hsl(0 80% 70%)" }}>{editMsg}</p>}
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full py-2.5 rounded-xl font-display text-xs tracking-wider flex items-center justify-center gap-2 disabled:opacity-50"
                style={{ background: "hsl(270 100% 65%)", color: "white" }}
              >
                {saving ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <><Save className="w-3.5 h-3.5" /> SAVE CHANGES</>}
              </button>
            </div>
          </div>
        )}

        <div className="px-4 mt-4 flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
          {([
            { id: "stats", label: "STATS" },
            { id: "matches", label: "MATCHES" },
            { id: "gameid", label: user.game_id_status === "verified" ? "✓ GAME ID" : user.game_id_status === "pending" ? "⏳ GAME ID" : "GAME ID" },
            { id: "kyc", label: kycStatus === "verified" ? "✓ KYC" : kycStatus === "pending" ? "⏳ KYC" : "KYC" },
            { id: "sync", label: "SYNC" },
          ] as const).map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="flex-1 py-2 rounded-xl font-display text-xs tracking-wider transition-all whitespace-nowrap px-2"
              style={activeTab === tab.id
                ? { background: "hsl(270 100% 65%)", color: "white" }
                : { background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
          </div>
        ) : activeTab === "stats" ? (
          <div className="px-4 mt-4 pb-4">
            {lbEntry ? (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Total Kills", val: lbEntry.total_kills, icon: Swords, color: "hsl(0 80% 55%)" },
                  { label: "Total Wins", val: lbEntry.total_wins, icon: Trophy, color: "hsl(40 100% 55%)" },
                  { label: "Total Points", val: lbEntry.total_points, icon: Star, color: "hsl(270 100% 65%)" },
                  { label: "Matches Played", val: lbEntry.matches_played, icon: Gamepad2, color: "hsl(200 100% 55%)" },
                ].map(s => (
                  <div key={s.label} className="glass-card p-4 text-center">
                    <s.icon className="w-5 h-5 mx-auto mb-1" style={{ color: s.color }} />
                    <p className="font-display text-2xl font-bold" style={{ color: "hsl(0 0% 95%)" }}>{s.val}</p>
                    <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>{s.label}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="glass-card p-8 text-center">
                <Trophy className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 40%)" }} />
                <p className="text-sm font-body" style={{ color: "hsl(250 10% 55%)" }}>No stats yet</p>
                <p className="text-xs font-body mt-1" style={{ color: "hsl(250 10% 40%)" }}>Join tournaments to see your stats here</p>
              </div>
            )}
          </div>
        ) : activeTab === "gameid" ? (
          <div className="px-4 mt-4 pb-4 space-y-3">
            {/* Status card */}
            <div className="glass-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4" style={{ color: user.game_id_status === "verified" ? "hsl(120 60% 55%)" : "hsl(270 100% 65%)" }} />
                <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>GAME ID VERIFICATION</p>
                {user.game_id_status === "verified" && (
                  <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)" }}>VERIFIED</span>
                )}
                {user.game_id_status === "pending" && (
                  <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(40 100% 55% / 0.2)", color: "hsl(40 100% 65%)" }}>PENDING</span>
                )}
                {(user.game_id_status === "unverified" || !user.game_id_status) && (
                  <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)" }}>NOT VERIFIED</span>
                )}
                {user.game_id_status === "rejected" && (
                  <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)" }}>REJECTED</span>
                )}
              </div>

              <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(250 10% 55%)" }}>
                Tournament join karne ke liye Free Fire Game ID verify karana zaroori hai. Ek baar verify hone ke baad UID lock ho jata hai.
              </p>

              {/* Verified state */}
              {user.game_id_status === "verified" && (
                <>
                  <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: "hsl(120 60% 45% / 0.1)", border: "1px solid hsl(120 60% 45% / 0.2)" }}>
                    <CheckCircle className="w-5 h-5 flex-shrink-0" style={{ color: "hsl(120 60% 55%)" }} />
                    <div>
                      <p className="font-display text-xs font-bold" style={{ color: "hsl(120 60% 60%)" }}>Verified!</p>
                      <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 65%)" }}>
                        FF UID: <span style={{ color: "hsl(0 0% 90%)" }}>{user.ff_uid || gameIdStatus?.ff_uid || "—"}</span>
                      </p>
                      {(gameIdStatus?.free_fire_name || user.free_fire_name) && (
                        <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 65%)" }}>
                          In-game: <span style={{ color: "hsl(0 0% 90%)" }}>{gameIdStatus?.free_fire_name || user.free_fire_name}</span>
                        </p>
                      )}
                      {gameIdStatus?.game_id_verified_at && (
                        <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 45%)" }}>
                          Verified on {new Date(gameIdStatus.game_id_verified_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Change Game ID section */}
                  {!showChangeFlow ? (
                    <button
                      onClick={() => { setShowChangeFlow(true); setChangeStep("confirm"); setChangeMsg(""); }}
                      className="w-full py-2.5 rounded-xl font-display text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
                      style={{ background: "hsl(270 100% 65% / 0.12)", border: "1px solid hsl(270 100% 65% / 0.3)", color: "hsl(270 100% 75%)" }}
                    >
                      <Edit3 className="w-3.5 h-3.5" /> GAME ID CHANGE KARO (C10 Coins fee)
                    </button>
                  ) : (
                    <div className="space-y-3 pt-2 border-t" style={{ borderColor: "hsl(260 15% 18%)" }}>
                      <div className="flex items-center justify-between">
                        <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>GAME ID CHANGE</p>
                        <button onClick={() => { setShowChangeFlow(false); setChangeMsg(""); }} style={{ color: "hsl(250 10% 55%)" }}>
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {changeStep === "confirm" && (
                        <>
                          <div className="p-3 rounded-xl space-y-1" style={{ background: "hsl(40 100% 55% / 0.08)", border: "1px solid hsl(40 100% 55% / 0.25)" }}>
                            <p className="font-display text-[11px] font-bold" style={{ color: "hsl(40 100% 65%)" }}>C10 Coins Fee Lagegi</p>
                            <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(40 80% 75%)" }}>
                              Wallet se C10 Coins katenge aur ek change request create hogi. Admin approve karega tab nayi UID active hogi.
                            </p>
                          </div>
                          {changeMsg && <p className="text-[11px] font-body" style={{ color: "hsl(0 80% 68%)" }}>{changeMsg}</p>}
                          <button
                            onClick={async () => {
                              setChangeBusy(true); setChangeMsg("");
                              try {
                                await gameIdApi.initiateChange();
                                setChangeStep("form");
                              } catch (e) { setChangeMsg((e as Error).message); }
                              finally { setChangeBusy(false); }
                            }}
                            disabled={changeBusy}
                            className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2 disabled:opacity-50"
                            style={{ background: "hsl(270 100% 65%)", color: "white" }}
                          >
                            {changeBusy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : null}
                            C10 COINS KATO AUR AAGE BADO
                          </button>
                        </>
                      )}

                      {changeStep === "form" && (
                        <>
                          <div className="p-2.5 rounded-lg text-center" style={{ background: "hsl(120 60% 45% / 0.1)", border: "1px solid hsl(120 60% 45% / 0.25)" }}>
                            <p className="text-[10px] font-body" style={{ color: "hsl(120 60% 60%)" }}>C10 Coins kaat li gayi. Ab nayi details daalo.</p>
                          </div>
                          <div>
                            <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Naya Free Fire UID</label>
                            <input
                              type="text" inputMode="numeric"
                              className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none"
                              style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }}
                              placeholder="9-12 digit UID"
                              value={changeNewUid}
                              onChange={e => setChangeNewUid(e.target.value.replace(/\D/g, "").slice(0, 12))}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Naya In-Game Naam</label>
                            <input
                              type="text"
                              className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none"
                              style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }}
                              placeholder="Naya Free Fire naam"
                              value={changeNewName}
                              onChange={e => setChangeNewName(e.target.value.slice(0, 50))}
                            />
                          </div>
                          {changeMsg && <p className="text-[11px] font-body" style={{ color: changeMsg.includes("bhej") ? "hsl(120 60% 60%)" : "hsl(0 80% 68%)" }}>{changeMsg}</p>}
                          <button
                            onClick={async () => {
                              if (!changeNewUid.trim() || !/^\d{9,12}$/.test(changeNewUid.trim())) { setChangeMsg("Valid UID dalo (9-12 digits)"); return; }
                              if (!changeNewName.trim()) { setChangeMsg("Naya naam daalo"); return; }
                              setChangeBusy(true); setChangeMsg("");
                              try {
                                await gameIdApi.submitChange(changeNewUid.trim(), changeNewName.trim());
                                setChangeMsg("Change request bhej di! Admin review karega.");
                                setShowChangeFlow(false);
                                await fetchData();
                              } catch (e) { setChangeMsg((e as Error).message); }
                              finally { setChangeBusy(false); }
                            }}
                            disabled={changeBusy}
                            className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2 disabled:opacity-50"
                            style={{ background: "hsl(270 100% 65%)", color: "white" }}
                          >
                            {changeBusy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : null}
                            CHANGE REQUEST BHEJO
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Pending state */}
              {user.game_id_status === "pending" && (
                <div className="space-y-2">
                  <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: "hsl(40 100% 55% / 0.08)", border: "1px solid hsl(40 100% 55% / 0.2)" }}>
                    <Clock className="w-5 h-5 flex-shrink-0" style={{ color: "hsl(40 100% 65%)" }} />
                    <div className="flex-1 min-w-0">
                      <p className="font-display text-xs font-bold" style={{ color: "hsl(40 100% 65%)" }}>Review Pending</p>
                      <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 60%)" }}>Admin 24 ghante mein verify karega</p>
                      {gameIdStatus?.ff_uid && (
                        <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(250 10% 50%)" }}>Submitted UID: {gameIdStatus.ff_uid}</p>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      if (!confirm("Kya aap yeh verification request cancel karna chahte ho?")) return;
                      try {
                        await gameIdApi.cancelVerification();
                        await fetchData();
                      } catch (e) {
                        alert((e as Error).message);
                      }
                    }}
                    className="w-full py-2 rounded-xl font-display text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
                    style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.3)", color: "hsl(0 80% 70%)" }}
                  >
                    <X className="w-3.5 h-3.5" /> REQUEST CANCEL KARO
                  </button>
                </div>
              )}

              {/* Unverified/rejected state */}
              {(user.game_id_status === "unverified" || user.game_id_status === "rejected" || !user.game_id_status) && (
                <>
                  {/* Bonus banner — same style as KYC tab */}
                  <div className="p-3 rounded-xl flex items-start gap-2.5" style={{ background: "linear-gradient(135deg, hsl(270 100% 65% / 0.15), hsl(40 100% 60% / 0.1))", border: "1px solid hsl(270 100% 65% / 0.35)" }}>
                    <Gift className="w-4 h-4 mt-0.5 shrink-0" style={{ color: "hsl(40 100% 65%)" }} />
                    <div>
                      <p className="font-display text-[11px] font-bold" style={{ color: "hsl(40 100% 65%)" }}>GAME ID VERIFY KARO — C5 COINS REWARD PAO!</p>
                      <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(250 10% 65%)" }}>Pehli baar verify hone par C5 Coins bonus seedha wallet mein add hoga.</p>
                    </div>
                  </div>
                  {user.game_id_status === "rejected" && gameIdStatus?.verif_request?.reject_reason && (
                    <div className="flex items-start gap-2 p-3 rounded-xl" style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.25)" }}>
                      <span className="text-sm">⚠️</span>
                      <div>
                        <p className="font-display text-xs font-bold" style={{ color: "hsl(0 80% 70%)" }}>Reject Reason:</p>
                        <p className="text-[10px] font-body" style={{ color: "hsl(0 70% 75%)" }}>{gameIdStatus.verif_request.reject_reason}</p>
                      </div>
                    </div>
                  )}
                  <button
                    onClick={() => setShowGameIdModal(true)}
                    className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2 transition-all active:scale-95"
                    style={{ background: "linear-gradient(135deg, hsl(270 100% 65%), hsl(200 100% 55%))", color: "white", boxShadow: "0 0 16px hsl(270 100% 65% / 0.3)" }}
                  >
                    <Shield className="w-4 h-4" /> VERIFY KARO — TOURNAMENTS KHELO
                  </button>
                </>
              )}
            </div>

            <div className="p-3 rounded-xl" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
              <p className="font-display text-[10px] font-bold mb-1.5" style={{ color: "hsl(250 10% 55%)" }}>ℹ️ Game ID Verification Kyon Zaroori Hai?</p>
              <ul className="space-y-1">
                {[
                  "Cheating aur fake accounts rokne ke liye",
                  "Prize winners ka sahi Free Fire account confirm karna",
                  "Ek player ek hi account se khele — fairness ke liye",
                ].map((t, i) => (
                  <li key={i} className="text-[10px] font-body flex items-start gap-1.5" style={{ color: "hsl(250 10% 55%)" }}>
                    <span style={{ color: "hsl(270 100% 65%)" }}>•</span> {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : activeTab === "matches" ? (
          <div className="px-4 mt-4 space-y-2 pb-4">
            {myRegs.length === 0 ? (
              <div className="glass-card p-8 text-center">
                <Gamepad2 className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 40%)" }} />
                <p className="text-sm font-body" style={{ color: "hsl(250 10% 55%)" }}>No matches joined yet</p>
              </div>
            ) : myRegs.map(reg => (
              <div
                key={reg.id}
                className="glass-card p-3 flex items-center justify-between cursor-pointer"
                onClick={() => navigate(`/tournament/${reg.tournament_id}`)}
              >
                <div>
                  <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>{reg.tournament_name}</p>
                  <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
                    {new Date(reg.registered_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
                <span
                  className="text-[10px] font-display px-2 py-1 rounded-full"
                  style={
                    reg.tournament_status === "live"
                      ? { background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)" }
                      : reg.tournament_status === "upcoming"
                      ? { background: "hsl(200 100% 55% / 0.2)", color: "hsl(200 100% 55%)" }
                      : { background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }
                  }
                >
                  {reg.tournament_status?.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        ) : activeTab === "reports" ? (
          <div className="px-4 mt-4 pb-4 space-y-2">
            {reportsLoading ? (
              <div className="flex justify-center py-8">
                <div className="w-5 h-5 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
              </div>
            ) : myReports.length === 0 ? (
              <div className="glass-card p-8 text-center">
                <Flag className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 40%)" }} />
                <p className="text-sm font-body" style={{ color: "hsl(250 10% 55%)" }}>Aapne abhi tak kisi player ko report nahi kiya</p>
                <p className="text-[10px] font-body mt-1" style={{ color: "hsl(250 10% 40%)" }}>Cheaters ko tournament page se report karo</p>
              </div>
            ) : myReports.map(r => {
              const badge = r.status === "reviewed"
                ? { bg: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)", label: "REVIEWED" }
                : r.status === "dismissed"
                ? { bg: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)", label: "DISMISSED" }
                : { bg: "hsl(40 100% 55% / 0.2)", color: "hsl(40 100% 65%)", label: "PENDING" };
              return (
                <div key={r.id} className="glass-card p-3">
                  <div className="flex items-center justify-between mb-1">
                    <div className="min-w-0">
                      <p className="font-display text-xs font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>{r.tournament_name}</p>
                      <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>Reported FF UID: {r.reported_uid}</p>
                    </div>
                    <span className="text-[9px] font-display px-2 py-0.5 rounded-full whitespace-nowrap"
                      style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
                  </div>
                  <p className="text-[11px] font-body" style={{ color: "hsl(250 10% 70%)" }}>{r.reason}</p>
                  <p className="text-[9px] font-body mt-1" style={{ color: "hsl(250 10% 40%)" }}>
                    {new Date(r.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* ============ KYC TAB ============ */}
        {activeTab === "kyc" && (
          <div className="px-4 mt-4 pb-4 space-y-3">
            {/* KYC Reward Info Card */}
            {kycStatus !== "verified" && (
              <div className="rounded-xl p-4 flex items-center gap-3" style={{ background: "linear-gradient(135deg, hsl(40 100% 55% / 0.18), hsl(40 100% 40% / 0.08))", border: "1px solid hsl(40 100% 55% / 0.4)" }}>
                <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: "hsl(40 100% 55% / 0.2)", border: "1px solid hsl(40 100% 55% / 0.4)" }}>
                  <span className="text-xl">🎁</span>
                </div>
                <div className="flex-1">
                  <p className="font-display text-xs font-bold" style={{ color: "hsl(40 100% 65%)" }}>KYC COMPLETE KARO — C10 COINS BONUS PAO!</p>
                  <p className="text-[10px] font-body mt-0.5 leading-relaxed" style={{ color: "hsl(40 80% 75%)" }}>
                    Pehli baar KYC verify hone par C10 Coins bonus seedha wallet mein add hoga.
                  </p>
                </div>
              </div>
            )}
            <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
              <div className="flex items-center gap-2 mb-1">
                <Shield className="w-4 h-4" style={{ color: kycStatus === "verified" ? "hsl(120 60% 55%)" : "hsl(270 100% 65%)" }} />
                <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>KYC VERIFICATION</p>
                {kycStatus === "verified" && <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)" }}>VERIFIED</span>}
                {kycStatus === "pending" && <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(40 100% 55% / 0.2)", color: "hsl(40 100% 65%)" }}>PENDING</span>}
                {kycStatus === "rejected" && <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)" }}>REJECTED</span>}
              </div>
              <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(250 10% 55%)" }}>
                Prize withdraw karne ke liye KYC verification zaroori hai. Apna Free Fire UID verify karwao.
              </p>
              {/* Bug #15: show rejection reason when KYC is rejected */}
              {kycStatus === "rejected" && kycRejectionReason && (
                <div className="flex items-start gap-2 p-3 rounded-xl" style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.25)" }}>
                  <span className="text-sm">⚠️</span>
                  <div>
                    <p className="font-display text-xs font-bold mb-0.5" style={{ color: "hsl(0 80% 70%)" }}>Reject Reason:</p>
                    <p className="text-[11px] font-body" style={{ color: "hsl(0 70% 75%)" }}>{kycRejectionReason}</p>
                  </div>
                </div>
              )}
              {kycStatus === "verified" ? (
                <div className="flex items-center gap-2 p-3 rounded-xl" style={{ background: "hsl(120 60% 45% / 0.1)", border: "1px solid hsl(120 60% 45% / 0.2)" }}>
                  <CheckCircle className="w-5 h-5" style={{ color: "hsl(120 60% 55%)" }} />
                  <div>
                    <p className="font-display text-xs font-bold" style={{ color: "hsl(120 60% 60%)" }}>Aapka account verified hai!</p>
                    <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>FF UID: {user.ff_uid || "—"}</p>
                  </div>
                </div>
              ) : kycStatus === "pending" ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 p-3 rounded-xl" style={{ background: "hsl(40 100% 55% / 0.1)", border: "1px solid hsl(40 100% 55% / 0.2)" }}>
                    <Clock className="w-5 h-5" style={{ color: "hsl(40 100% 65%)" }} />
                    <div>
                      <p className="font-display text-xs font-bold" style={{ color: "hsl(40 100% 65%)" }}>Review ho raha hai...</p>
                      <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>Admin 24 ghante mein verify karega</p>
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      if (!confirm("KYC request cancel karna chahte ho? Dobara submit karna padega.")) return;
                      try {
                        await kycApi.cancelKyc();
                        setKycStatus("none");
                        setKycMsg("KYC request cancel ho gayi.");
                      } catch (e) {
                        setKycMsg((e as Error).message);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl font-display text-[11px] flex items-center justify-center gap-1.5 transition-all active:scale-95"
                    style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.3)", color: "hsl(0 80% 70%)" }}
                  >
                    <X className="w-3.5 h-3.5" /> KYC CANCEL KARO
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-[10px] font-body mb-1.5 block" style={{ color: "hsl(250 10% 55%)" }}>Free Fire UID (agar profile mein nahi hai)</label>
                    <input
                      className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none"
                      style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }}
                      placeholder={user.ff_uid || "Apna FF UID daalo"}
                      value={kycUid}
                      onChange={e => setKycUid(e.target.value)}
                    />
                  </div>

                  {/* Bank / payout details */}
                  <div className="pt-2 border-t" style={{ borderColor: "hsl(260 15% 18%)" }}>
                    <p className="font-display text-[11px] font-bold mb-2" style={{ color: "hsl(0 0% 95%)" }}>BANK / PAYOUT DETAILS</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>First Name</label>
                        <input className="w-full px-3 py-2 rounded-xl font-body text-sm outline-none" style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }} placeholder="Bank account first name" value={kycFirstName} onChange={e => setKycFirstName(e.target.value)} />
                      </div>
                      <div>
                        <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Last Name</label>
                        <input className="w-full px-3 py-2 rounded-xl font-body text-sm outline-none" style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }} placeholder="Bank account last name" value={kycLastName} onChange={e => setKycLastName(e.target.value)} />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Apna UPI ID (jahan paisa aana hai)</label>
                    <input className="w-full px-3 py-2 rounded-xl font-body text-sm outline-none" style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }} placeholder="yourname@upi" value={kycUpiId} onChange={e => setKycUpiId(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>UPI QR Code (optional)</label>
                    <label className="flex items-center gap-3 rounded-xl p-3 cursor-pointer" style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)" }}>
                      {kycQr ? (
                        <img src={kycQr} alt="QR" className="w-14 h-14 rounded-lg object-cover bg-white" />
                      ) : (
                        <span className="w-14 h-14 rounded-lg flex items-center justify-center" style={{ background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 75%)" }}><QrCode className="w-6 h-6" /></span>
                      )}
                      <span className="text-xs font-body flex-1" style={{ color: "hsl(250 10% 70%)" }}>{kycQr ? "QR uploaded — change" : "QR image upload karo"}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={e => handleQrFile(e.target.files?.[0])} />
                    </label>
                  </div>

                  <div className="flex items-start gap-2 p-2.5 rounded-lg" style={{ background: "hsl(40 100% 55% / 0.08)", border: "1px solid hsl(40 100% 55% / 0.25)" }}>
                    <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" style={{ color: "hsl(40 100% 65%)" }} />
                    <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(40 100% 75%)" }}>
                      <strong>Note:</strong> Agar auto withdrawal kaam na kare to admin <strong>manually paisa bhej dega</strong> aapke diye gaye UPI ya QR par. Sahi bank / UPI details daalo.
                    </p>
                  </div>

                  {kycMsg && <p className="text-[10px] font-body" style={{ color: kycMsg.includes("bhej") ? "hsl(120 60% 60%)" : "hsl(0 80% 70%)" }}>{kycMsg}</p>}
                  <button
                    onClick={handleKycSubmit}
                    className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2"
                    style={{ background: "hsl(270 100% 65%)", color: "white" }}
                  >
                    <Shield className="w-3.5 h-3.5" /> KYC REQUEST BHEJO
                  </button>
                </>
              )}
            </div>

            {/* Admin contact card */}
            <div className="rounded-xl p-4 space-y-2" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
              <p className="font-display text-xs font-bold flex items-center gap-1.5" style={{ color: "hsl(0 0% 95%)" }}>
                <MessageCircle className="w-3.5 h-3.5" style={{ color: "hsl(270 100% 65%)" }} /> ADMIN SE BAAT KARO
              </p>
              <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
                KYC ya withdrawal mein dikkat ho to admin se contact karo:
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={`mailto:${ADMIN_EMAIL}?subject=FearPlay KYC / Withdrawal Help`}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg font-display text-[11px] font-bold"
                  style={{ background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 75%)", border: "1px solid hsl(270 100% 65% / 0.35)" }}
                >
                  <Mail className="w-3.5 h-3.5" /> {ADMIN_EMAIL}
                </a>
                {ADMIN_WHATSAPP && (
                  <a
                    href={`https://wa.me/${ADMIN_WHATSAPP}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg font-display text-[11px] font-bold"
                    style={{ background: "hsl(120 60% 45% / 0.18)", color: "hsl(120 60% 70%)", border: "1px solid hsl(120 60% 45% / 0.35)" }}
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ============ SYNC TAB ============ */}
        {activeTab === "sync" && (
          <div className="px-4 mt-4 pb-4 space-y-3">
            <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
              <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>DATA BACKUP & SYNC</p>
              <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(250 10% 55%)" }}>
                Apna data dusre device par copy karne ke liye, pehle yahan se backup download karo, phir dusre device par import karo.
              </p>
              {syncMsg && (
                <p className="text-[10px] font-body p-2 rounded-lg text-center" style={{ background: "hsl(120 60% 45% / 0.1)", color: "hsl(120 60% 60%)" }}>{syncMsg}</p>
              )}
              <button
                onClick={handleExport}
                className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2"
                style={{ background: "hsl(270 100% 65%)", color: "white" }}
              >
                <Download className="w-3.5 h-3.5" /> DATA DOWNLOAD KARO (Backup)
              </button>
              <label className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2 cursor-pointer" style={{ background: "hsl(200 100% 55% / 0.15)", color: "hsl(200 100% 60%)", border: "1px solid hsl(200 100% 55% / 0.3)" }}>
                <Upload className="w-3.5 h-3.5" /> BACKUP FILE IMPORT KARO
                <input type="file" accept=".json" className="hidden" onChange={e => handleImport(e.target.files?.[0])} />
              </label>
              <p className="text-[9px] font-body text-center" style={{ color: "hsl(250 10% 40%)" }}>
                ⚠️ Import karne se current data replace ho jayega
              </p>
            </div>
          </div>
        )}

        {/* Logout Button */}
        <div className="px-4 mt-4 mb-4">
          <button
            onClick={() => { signOut(); navigate("/login"); }}
            className="w-full py-3 rounded-xl font-display text-xs tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95"
            style={{ background: "hsl(0 80% 55% / 0.15)", border: "1px solid hsl(0 80% 55% / 0.3)", color: "hsl(0 80% 70%)" }}
          >
            <LogOut className="w-4 h-4" /> LOGOUT
          </button>
        </div>

      </div>
    </div>

    {/* Game ID Verification Modal */}
    {showGameIdModal && (
      <GameIdVerificationModal
        status={gameIdStatus}
        onClose={() => setShowGameIdModal(false)}
        onSuccess={async () => {
          setShowGameIdModal(false);
          await fetchData();
        }}
      />
    )}
    </>
  );
};

export default Profile;
