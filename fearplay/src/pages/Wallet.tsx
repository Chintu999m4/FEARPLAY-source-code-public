import { useState, useEffect, useCallback } from "react";
import { ArrowUpRight, ArrowDownLeft, Coins, Wallet as WalletIcon, Plus, Send, Clock, AlertCircle, Trash2, History as HistoryIcon, ChevronRight, ImagePlus, X as XIcon, Gift, Zap, ShieldCheck, Gamepad2 } from "lucide-react";
import { fmtC, fmtCSigned } from "@/lib/coins";
import { CoinIcon, CoinAmt, CoinAmtSigned } from "@/components/CoinIcon";
import QRCode from "qrcode";
import { useAuth } from "@/contexts/AuthContext";
import TopBar from "@/components/TopBar";
import { useNavigate } from "react-router-dom";
import { walletApi, type Wallet, type Transaction, type DepositRequest, type WithdrawalRequest, type DepositConfig } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import CaptchaWidget from "@/components/CaptchaWidget";

const ic = "w-full px-4 py-3 rounded-xl font-body text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/30";
const icStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

const WalletPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"overview" | "add" | "withdraw">("overview");
  const RECENT_KEY = "fearplay:wallet:recentSince";
  const [recentSince, setRecentSince] = useState<number>(() => {
    const v = Number(localStorage.getItem(RECENT_KEY) || "0");
    return Number.isFinite(v) ? v : 0;
  });
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [walletRefresh, setWalletRefresh] = useState(0);
  const [addAmt, setAddAmt] = useState("");
  const [utrNum, setUtrNum] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState("");
  const [addMsg, setAddMsg] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const [depositConfig, setDepositConfig] = useState<DepositConfig | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrLoading, setQrLoading] = useState(false);
  const [depositCaptchaToken, setDepositCaptchaToken] = useState("");

  const [wdAmt, setWdAmt] = useState("");
  const [upiId, setUpiId] = useState("");
  const [wdMsg, setWdMsg] = useState("");
  const [wdLoading, setWdLoading] = useState(false);
  const [withdrawCaptchaToken, setWithdrawCaptchaToken] = useState("");
  /* Bug #8: UPI copy visual feedback */
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [caps, setCaps] = useState<{
    daily_used: number; daily_limit: number; daily_remaining: number;
    monthly_used: number; monthly_limit: number; monthly_remaining: number;
    cooldown_seconds_remaining: number;
  } | null>(null);

  /* Bug #11: removed console.error */
  const fetchWallet = useCallback(async () => {
    try {
      const [walletRes, reqRes] = await Promise.all([
        walletApi.get(),
        walletApi.getRequests().catch(() => ({ deposits: [], withdrawals: [] })),
      ]);
      setWallet(walletRes.wallet);
      setTransactions(walletRes.transactions);
      setDeposits(reqRes.deposits);
      setWithdrawals(reqRes.withdrawals);
    } catch {
      /* silent — wallet shows zero balance */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchWallet(); }, [fetchWallet, walletRefresh]);

  /* Signup bonus popup is now handled in Index.tsx (home page) via AuthContext.signupBonusAmount */

  /* Fallback direct RPC call — only refreshes wallet balance, popup is in Index.tsx */
  useEffect(() => {
    if (!user?.id || loading) return;
    let cancelled = false;
    walletApi.claimSignupBonus()
      .then(res => {
        if (!cancelled && res.granted && res.amount > 0) {
          setWalletRefresh(n => n + 1);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading]);

  useEffect(() => {
    if (tab !== "withdraw") return;
    let cancelled = false;
    (walletApi as any).getWithdrawalCapsStatus()
      .then((res: any) => { if (!cancelled) setCaps(res.caps); })
      .catch(() => { if (!cancelled) setCaps(null); });
    return () => { cancelled = true; };
  }, [tab, walletRefresh]);

  useEffect(() => {
    if (!user) navigate("/login");
  }, [user, navigate]);

  useEffect(() => {
    if (!caps || caps.cooldown_seconds_remaining <= 0) return;
    const t = setInterval(() => {
      setCaps(c => c && c.cooldown_seconds_remaining > 0
        ? { ...c, cooldown_seconds_remaining: c.cooldown_seconds_remaining - 1 }
        : c);
    }, 1000);
    return () => clearInterval(t);
  }, [caps]);

  /* Bug #9: Supabase Realtime — live wallet balance + request status updates.
     Admin approves deposit → user sees updated balance instantly, no refresh. */
  useEffect(() => {
    if (!user?.id) return;
    const uid = user.id;
    const channel = supabase
      .channel(`wallet-live:${uid}`)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "wallets",
        filter: `user_id=eq.${uid}`,
      }, (payload) => {
        const d = payload.new as any;
        setWallet(w => w
          ? {
              ...w,
              balance: Number(d.balance),
              winning_balance: d.winning_balance !== undefined ? Number(d.winning_balance) : w.winning_balance,
              bonus_balance:   d.bonus_balance   !== undefined ? Number(d.bonus_balance)   : w.bonus_balance,
              updated_at: d.updated_at,
            }
          : {
              id: d.id || "", user_id: uid,
              balance: Number(d.balance),
              winning_balance: d.winning_balance !== undefined ? Number(d.winning_balance) : undefined,
              bonus_balance:   d.bonus_balance   !== undefined ? Number(d.bonus_balance)   : undefined,
              updated_at: d.updated_at,
            }
        );
      })
      .on("postgres_changes", {
        event: "*", schema: "public", table: "deposit_requests",
        filter: `user_id=eq.${uid}`,
      }, () => {
        walletApi.getRequests()
          .then(res => { setDeposits(res.deposits); setWithdrawals(res.withdrawals); })
          .catch(() => {});
      })
      .on("postgres_changes", {
        event: "*", schema: "public", table: "withdrawal_requests",
        filter: `user_id=eq.${uid}`,
      }, () => {
        walletApi.getRequests()
          .then(res => { setDeposits(res.deposits); setWithdrawals(res.withdrawals); })
          .catch(() => {});
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  useEffect(() => {
    const amt = Number(addAmt);
    if (tab !== "add" || !Number.isFinite(amt) || amt < 10 || amt > 10000) {
      setDepositConfig(null);
      setQrDataUrl("");
      return;
    }
    let cancelled = false;
    setQrLoading(true);
    walletApi.depositConfig(amt)
      .then(async res => {
        const qr = await QRCode.toDataURL(res.deposit.upi_uri, {
          width: 220, margin: 1,
          color: { dark: "#111827", light: "#ffffff" },
        });
        if (!cancelled) { setDepositConfig(res.deposit); setQrDataUrl(qr); setAddMsg(""); }
      })
      .catch(e => {
        if (!cancelled) { setDepositConfig(null); setQrDataUrl(""); setAddMsg((e as Error).message); }
      })
      .finally(() => { if (!cancelled) setQrLoading(false); });
    return () => { cancelled = true; };
  }, [addAmt, tab]);

  useEffect(() => {
    return () => { if (proofPreview) URL.revokeObjectURL(proofPreview); };
  }, [proofPreview]);

  const handleProofFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setAddMsg("Sirf image file allowed hai (jpg/png/webp)"); return; }
    if (file.size > 15 * 1024 * 1024) { setAddMsg("File 15MB se badi hai, chhoti file upload karo"); return; }
    if (proofPreview) URL.revokeObjectURL(proofPreview);
    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
    setAddMsg("");
  };

  const handleAddCash = async () => {
    const amt = Math.floor(Number(addAmt));
    if (!Number.isFinite(amt) || amt < 10) { setAddMsg("Minimum deposit C10 Coins"); return; }
    if (amt > 10000) { setAddMsg("Maximum deposit C10,000 Coins"); return; }
    if (!proofFile) { setAddMsg("Payment screenshot required hai — proof upload karo"); return; }
    if (!utrNum.trim()) { setAddMsg("UTR number required"); return; }
    if (!depositCaptchaToken) { setAddMsg("Security check complete karo"); return; }
    setAddLoading(true);
    try {
      await walletApi.depositRequest(amt, utrNum.trim(), depositCaptchaToken, proofFile);
      setAddMsg("Request submit ho gayi! Admin proof + UTR verify karke wallet mein add karega (24 ghante mein).");
      setAddAmt(""); setUtrNum(""); setProofFile(null); setProofPreview(""); setDepositCaptchaToken("");
      setWalletRefresh(n => n + 1);
    } catch (e) {
      setAddMsg((e as Error).message);
    } finally { setAddLoading(false); }
  };

  const handleWithdraw = async () => {
    const amt = Math.floor(Number(wdAmt));
    if (!Number.isFinite(amt) || amt < 50) { setWdMsg("Minimum withdrawal C50 Coins"); return; }
    const upi = upiId.trim();
    if (!upi) { setWdMsg("UPI ID required"); return; }
    // Client-side UPI format validation — accepts ALL valid Indian UPI formats:
    // fear-play@ybl, user@paytm, 9876543210@upi, name.surname@oksbi, abc+1@okicici, etc.
    if (!upi.includes("@") || upi.split("@").length !== 2) {
      setWdMsg("UPI ID format galat hai — example: yourname@upi, 9876543210@paytm, fear-play@ybl");
      return;
    }
    const [localPart, provider] = upi.split("@");
    if (localPart.length < 2 || provider.length < 2) {
      setWdMsg("UPI ID format galat hai — example: yourname@upi, 9876543210@paytm");
      return;
    }
    const withdrawable = wallet?.winning_balance ?? wallet?.balance ?? 0;
    if (!wallet || withdrawable < amt) { setWdMsg(`Insufficient withdrawable balance. Available: ${fmtC(withdrawable)} (Winning Balance only)`); return; }
    if (!withdrawCaptchaToken) { setWdMsg("Security check complete karo"); return; }
    if (wallet?.bonus_balance && wallet.bonus_balance > 0 && (wallet.winning_balance ?? wallet.balance) < amt) {
      setWdMsg(`Bonus balance (${fmtC(wallet.bonus_balance)}) withdraw nahi ho sakta — sirf tournament entry ke liye hai. Winning balance: ${fmtC(wallet.winning_balance ?? wallet.balance)}`);
      return;
    }
    setWdLoading(true);
    try {
      await walletApi.withdrawalRequest(amt, upi, withdrawCaptchaToken);
      setWdMsg("Withdrawal request submit ho gayi! 24 ghante mein process hogi.");
      setWdAmt(""); setUpiId(""); setWithdrawCaptchaToken("");
      setWalletRefresh(n => n + 1);
    } catch (e) {
      const raw = (e as Error).message || "";
      // Map server-side validation errors to friendly messages
      if (raw.toLowerCase().includes("invalid regular expression") || raw.toLowerCase().includes("invalid repetition")) {
        setWdMsg("UPI ID format galat hai — example: yourname@upi, 9876543210@paytm");
      } else {
        setWdMsg(raw);
      }
    } finally { setWdLoading(false); }
  };

  const txIcon = (type: string) => {
    if (type === "deposit") return <ArrowDownLeft className="w-4 h-4" style={{ color: "hsl(120 60% 60%)" }} />;
    if (type === "withdrawal" || type === "withdrawal_pending") return <ArrowUpRight className="w-4 h-4" style={{ color: "hsl(0 80% 70%)" }} />;
    if (type === "tournament_entry") return <ArrowUpRight className="w-4 h-4" style={{ color: "hsl(0 80% 70%)" }} />;
    if (type === "prize") return <ArrowDownLeft className="w-4 h-4" style={{ color: "hsl(40 100% 65%)" }} />;
    if (type === "withdrawal_refund" || type === "refund") return <ArrowDownLeft className="w-4 h-4" style={{ color: "hsl(120 60% 60%)" }} />;
    if (type === "signup_bonus" || type === "kyc_bonus" || type === "game_id_bonus") return <Gift className="w-4 h-4" style={{ color: "hsl(40 100% 65%)" }} />;
    if (type === "per_kill_reward") return <Zap className="w-4 h-4" style={{ color: "hsl(60 100% 65%)" }} />;
    if (type === "admin_adjustment") return <ArrowDownLeft className="w-4 h-4" style={{ color: "hsl(200 100% 65%)" }} />;
    return <Clock className="w-4 h-4" style={{ color: "hsl(250 10% 55%)" }} />;
  };

  const txColor = (type: string) => {
    const credits = ["deposit", "prize", "withdrawal_refund", "refund", "signup_bonus", "kyc_bonus", "game_id_bonus", "per_kill_reward", "admin_adjustment"];
    if (credits.includes(type)) return type === "signup_bonus" || type === "kyc_bonus" || type === "game_id_bonus" ? "hsl(40 100% 65%)" : "hsl(120 60% 60%)";
    return "hsl(0 80% 70%)";
  };

  const txSign = (type: string) => {
    const credits = ["deposit", "prize", "withdrawal_refund", "refund", "signup_bonus", "kyc_bonus", "game_id_bonus", "per_kill_reward", "admin_adjustment"];
    return credits.includes(type) ? "+" : "−";
  };

  /* Bug #5: "paid" status now shows green (same as approved) */
  const statusBadge = (s: string) => {
    const colors: Record<string, { bg: string; color: string }> = {
      pending:  { bg: "hsl(40 100% 55% / 0.15)",  color: "hsl(40 100% 65%)"  },
      approved: { bg: "hsl(120 60% 45% / 0.15)",  color: "hsl(120 60% 60%)" },
      paid:     { bg: "hsl(120 60% 45% / 0.15)",  color: "hsl(120 60% 60%)" },
      rejected: { bg: "hsl(0 80% 55% / 0.15)",    color: "hsl(0 80% 70%)"   },
    };
    const c = colors[s] || colors.pending;
    return (
      <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: c.bg, color: c.color }}>
        {s === "paid" ? "PAID ✓" : s.toUpperCase()}
      </span>
    );
  };

  if (!user) return null;

  return (
    <div className="app-screen">
      {/* Signup bonus popup moved to home page (Index.tsx) */}
      <TopBar title="WALLET" onWalletRefresh={walletRefresh} />
      <div className="screen-content">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
          </div>
        ) : (
          <>
            <div className="px-4 pt-4">
              <div
                className="rounded-2xl p-5 relative overflow-hidden"
                style={{ background: "linear-gradient(135deg, hsl(270 100% 30% / 0.6), hsl(200 100% 25% / 0.4))", border: "1px solid hsl(270 100% 65% / 0.3)" }}
              >
                <p className="text-xs font-body mb-1" style={{ color: "hsl(270 100% 80% / 0.7)" }}>Total Balance</p>
                <div className="flex items-baseline gap-2">
                  <CoinIcon size={28} className="mb-1" />
                  <span className="font-display text-4xl font-black" style={{ color: "hsl(0 0% 98%)" }}>
                    {(wallet?.balance ?? 0).toLocaleString("en-IN")}
                  </span>
                  <span className="font-display text-sm font-bold mb-1" style={{ color: "hsl(40 100% 65% / 0.75)" }}>COINS</span>
                </div>
                {/* 3-way balance breakdown: Deposit | Winning | Bonus */}
                <div className="flex gap-0 mt-3 rounded-xl overflow-hidden" style={{ border: "1px solid hsl(270 100% 65% / 0.18)" }}>
                  {/* Deposit Balance */}
                  <div className="flex-1 px-3 py-2 text-center" style={{ background: "hsl(200 100% 30% / 0.18)", borderRight: "1px solid hsl(270 100% 65% / 0.15)" }}>
                    <p className="text-[8px] font-display font-bold tracking-wider mb-0.5" style={{ color: "hsl(200 100% 70% / 0.75)" }}>DEPOSIT</p>
                    <p className="text-sm font-display font-black" style={{ color: "hsl(200 100% 72%)" }}>
                      <CoinAmt n={Math.max(0, (wallet?.balance ?? 0) - (wallet?.winning_balance ?? 0) - (wallet?.bonus_balance ?? 0))} size={13} />
                    </p>
                  </div>
                  {/* Winning Balance */}
                  <div className="flex-1 px-3 py-2 text-center" style={{ background: "hsl(120 60% 30% / 0.2)", borderRight: "1px solid hsl(270 100% 65% / 0.15)" }}>
                    <p className="text-[8px] font-display font-bold tracking-wider mb-0.5" style={{ color: "hsl(120 60% 60% / 0.8)" }}>WINNING</p>
                    <p className="text-sm font-display font-black" style={{ color: "hsl(120 60% 65%)" }}>
                      <CoinAmt n={wallet?.winning_balance ?? 0} size={13} />
                    </p>
                  </div>
                  {/* Bonus Balance */}
                  <div className="flex-1 px-3 py-2 text-center" style={{ background: "hsl(40 100% 40% / 0.15)" }}>
                    <p className="text-[8px] font-display font-bold tracking-wider mb-0.5" style={{ color: "hsl(40 100% 65% / 0.8)" }}>BONUS</p>
                    <p className="text-sm font-display font-black" style={{ color: "hsl(40 100% 65%)" }}>
                      <CoinAmt n={wallet?.bonus_balance ?? 0} size={13} />
                    </p>
                  </div>
                </div>
                <p className="text-[10px] font-body mt-2" style={{ color: "hsl(270 100% 80% / 0.4)" }}>ID: {user.id.slice(0, 12)}...</p>
                <WalletIcon className="absolute right-4 top-4 w-20 h-20 opacity-5" style={{ color: "white" }} />
              </div>
            </div>

            <div className="px-4 mt-4 flex gap-2 overflow-x-auto">
              {(["overview", "add", "withdraw"] as const).map(t => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className="px-4 py-2 rounded-xl font-display text-xs tracking-wider whitespace-nowrap transition-all"
                  style={tab === t
                    ? { background: "hsl(270 100% 65%)", color: "white" }
                    : { background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }
                  }
                >
                  {t === "add" ? "ADD CASH" : t === "withdraw" ? "WITHDRAW" : "OVERVIEW"}
                </button>
              ))}
              <button
                onClick={() => navigate("/wallet/history")}
                className="px-4 py-2 rounded-xl font-display text-xs tracking-wider whitespace-nowrap transition-all flex items-center gap-1"
                style={{ background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 75%)", border: "1px solid hsl(270 100% 65% / 0.35)" }}
              >
                <HistoryIcon className="w-3.5 h-3.5" /> HISTORY
              </button>
            </div>

            <div className="px-4 mt-3 pb-4">

              {/* ═══ OVERVIEW TAB ═══ */}
              {tab === "overview" && (
                <div className="space-y-3">
                  {/* Bug #6: withdrawal stats include "paid" status */}
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: "Deposits", val: deposits.filter(d => d.status === "approved").reduce((s, d) => s + d.amount, 0), color: "hsl(120 60% 60%)", isCoin: true },
                      { label: "Withdrawals", val: withdrawals.filter(w => w.status === "approved" || w.status === "paid").reduce((s, w) => s + w.amount, 0), color: "hsl(0 80% 70%)", isCoin: true },
                      { label: "Pending Deposits", val: deposits.filter(d => d.status === "pending").length, suffix: " req", color: "hsl(40 100% 65%)", isCoin: false },
                      { label: "Pending Withdrawals", val: withdrawals.filter(w => w.status === "pending").length, suffix: " req", color: "hsl(40 100% 65%)", isCoin: false },
                    ].map(s => (
                      <div key={s.label} className="glass-card p-3 text-center">
                        <p className="font-display text-lg font-bold flex items-center justify-center gap-1" style={{ color: s.color }}>
                          {s.isCoin ? <CoinAmt n={s.val} size={16} /> : `${s.val}${(s as any).suffix}`}
                        </p>
                        <p className="text-[10px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Bug #10: Pending requests prominently displayed */}
                  {(deposits.some(d => d.status === "pending") || withdrawals.some(w => w.status === "pending")) && (
                    <div className="space-y-2">
                      <p className="font-display text-[11px] font-bold tracking-wider px-1" style={{ color: "hsl(40 100% 65%)" }}>
                        ⏳ PENDING REQUESTS
                      </p>
                      {deposits.filter(d => d.status === "pending").slice(0, 3).map(d => (
                        <div key={d.id} className="glass-card p-3 flex items-center justify-between" style={{ border: "1px solid hsl(40 100% 55% / 0.25)" }}>
                          <div>
                            <p className="text-[10px] font-display font-bold" style={{ color: "hsl(120 60% 60%)" }}>DEPOSIT REQUEST</p>
                            <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 50%)" }}>UTR: {d.utr_number} · {new Date(d.created_at).toLocaleDateString("en-IN")}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-display text-sm font-bold" style={{ color: "hsl(120 60% 60%)" }}><CoinAmtSigned n={d.amount} sign="+" /></p>
                            {statusBadge(d.status)}
                          </div>
                        </div>
                      ))}
                      {withdrawals.filter(w => w.status === "pending").slice(0, 3).map(w => (
                        <div key={w.id} className="glass-card p-3 flex items-center justify-between" style={{ border: "1px solid hsl(40 100% 55% / 0.25)" }}>
                          <div>
                            <p className="text-[10px] font-display font-bold" style={{ color: "hsl(0 80% 70%)" }}>WITHDRAWAL REQUEST</p>
                            <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 50%)" }}>UPI: {w.upi_id} · {new Date(w.created_at).toLocaleDateString("en-IN")}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-display text-sm font-bold" style={{ color: "hsl(0 80% 70%)" }}><CoinAmtSigned n={w.amount} sign="−" /></p>
                            {statusBadge(w.status)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Bonus Hint Cards — earn more by completing profile */}
                  {(user?.kyc_status !== "verified" || user?.game_id_status !== "verified") && (
                    <div className="space-y-2 pb-1">
                      <p className="text-[9px] font-display font-bold tracking-widest px-1" style={{color:"hsl(40 100% 65%)"}}>
                        BONUS EARN KARO
                      </p>
                      {user?.kyc_status !== "verified" && (
                        <button
                          onClick={() => window.location.href = "/profile"}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl"
                          style={{background:"hsl(270 100% 65% / 0.08)",border:"1px solid hsl(270 100% 65% / 0.2)"}}>
                          <ShieldCheck className="w-5 h-5 flex-shrink-0" style={{color:"hsl(270 100% 72%)"}} />
                          <div className="flex-1 text-left">
                            <p className="font-display text-[10px] font-bold" style={{color:"hsl(0 0% 95%)"}}>KYC Verify Karo</p>
                            <p className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>
                              Identity verify karo · C10 Coins bonus wallet mein credited hoga
                            </p>
                          </div>
                          <div className="font-display text-xs font-bold" style={{color:"hsl(120 60% 60%)"}}>+C10</div>
                        </button>
                      )}
                      {user?.game_id_status !== "verified" && (
                        <button
                          onClick={() => window.location.href = "/profile"}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl"
                          style={{background:"hsl(200 100% 55% / 0.07)",border:"1px solid hsl(200 100% 55% / 0.2)"}}>
                          <Gamepad2 className="w-5 h-5 flex-shrink-0" style={{color:"hsl(200 100% 65%)"}} />
                          <div className="flex-1 text-left">
                            <p className="font-display text-[10px] font-bold" style={{color:"hsl(0 0% 95%)"}}>Game ID Verify Karo</p>
                            <p className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>
                              Free Fire UID link karo · C5 Coins pao
                            </p>
                          </div>
                          <div className="font-display text-xs font-bold" style={{color:"hsl(120 60% 60%)"}}>+C5</div>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Recent Transactions */}
                  {(() => {
                    const visible = transactions
                      .filter(tx => new Date(tx.created_at).getTime() > recentSince)
                      .slice(0, 5);
                    return (
                      <>
                        <div className="flex items-center justify-between px-1 pt-1">
                          <p className="font-display text-[11px] font-bold tracking-wider" style={{ color: "hsl(250 10% 55%)" }}>
                            RECENT TRANSACTIONS
                          </p>
                          <div className="flex items-center gap-2">
                            {visible.length > 0 && (
                              <button
                                onClick={() => {
                                  if (!confirm("Recent transactions hide kar du? (Lifetime History me hamesha rahega)")) return;
                                  const now = Date.now();
                                  localStorage.setItem(RECENT_KEY, String(now));
                                  setRecentSince(now);
                                }}
                                className="flex items-center gap-1 text-[10px] font-display font-bold px-2 py-1 rounded-lg"
                                style={{ background: "hsl(0 80% 55% / 0.12)", color: "hsl(0 80% 70%)", border: "1px solid hsl(0 80% 55% / 0.3)" }}
                              >
                                <Trash2 className="w-3 h-3" /> CLEAR
                              </button>
                            )}
                            <button
                              onClick={() => navigate("/wallet/history")}
                              className="flex items-center gap-1 text-[10px] font-display font-bold"
                              style={{ color: "hsl(270 100% 75%)" }}
                            >
                              VIEW ALL <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        {visible.length === 0 ? (
                          <div className="glass-card p-6 text-center">
                            <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" style={{ color: "hsl(250 10% 55%)" }} />
                            <p className="text-xs font-body" style={{ color: "hsl(250 10% 55%)" }}>
                              {recentSince > 0 ? "Recent saaf ho gaya" : "Abhi koi transaction nahi"}
                            </p>
                            <button
                              onClick={() => navigate("/wallet/history")}
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-display font-bold"
                              style={{ color: "hsl(270 100% 75%)" }}
                            >
                              <HistoryIcon className="w-3 h-3" /> Full History dekho
                            </button>
                          </div>
                        ) : visible.map(tx => (
                          <div key={tx.id} className="glass-card p-3 flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "hsl(255 15% 14%)" }}>
                              {txIcon(tx.type)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-display font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>{tx.description || tx.type}</p>
                              <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
                                {new Date(tx.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                              </p>
                            </div>
                            <span className="font-display text-sm font-bold" style={{ color: txColor(tx.type) }}>
                              <CoinAmtSigned n={tx.amount} sign={txSign(tx.type) as "+" | "−"} />
                            </span>
                          </div>
                        ))}
                      </>
                    );
                  })()}
                </div>
              )}

              {/* ═══ ADD CASH TAB ═══ */}
              {tab === "add" && (
                <div className="space-y-4">
                  {/* Step 1: Amount */}
                  <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center font-display text-xs font-bold" style={{ background: "hsl(270 100% 65%)", color: "white" }}>1</div>
                      <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 90%)" }}>Amount chuno ya likhein</p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {[50, 100, 200, 500, 1000].map(a => (
                        <button key={a} onClick={() => setAddAmt(String(a))}
                          className="px-3 py-1.5 rounded-full font-display text-xs transition-all"
                          style={addAmt === String(a) ? { background: "hsl(270 100% 65%)", color: "white" } : { background: "hsl(270 100% 65% / 0.12)", color: "hsl(270 100% 70%)" }}>
                          C{a}
                        </button>
                      ))}
                    </div>
                    <input type="number" value={addAmt} onChange={e => setAddAmt(e.target.value)} className={ic} style={icStyle} placeholder="Ya custom amount likhein (Min C10 Coins)" />
                  </div>

                  {/* Bug #7: Step 2 & 3 gated on amount >= 10 */}
                  {Number(addAmt) >= 10 && (
                    <>
                      {/* Step 2: UPI + QR */}
                      <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full flex items-center justify-center font-display text-xs font-bold" style={{ background: "hsl(270 100% 65%)", color: "white" }}>2</div>
                          <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 90%)" }}>Yahan ₹{Number(addAmt).toLocaleString()} pay karo</p>
                        </div>

                        {/* Bug #8: UPI copy with visual "COPIED ✓" feedback */}
                        <div className="flex items-center justify-between rounded-xl p-3" style={{ background: "hsl(255 20% 16%)", border: "1px solid hsl(270 100% 65% / 0.2)" }}>
                          <div>
                            <p className="text-[9px] font-body mb-0.5" style={{ color: "hsl(250 10% 45%)" }}>FEARPLAY UPI ID</p>
                            <p className="font-display text-sm font-bold" style={{ color: "hsl(270 100% 65%)" }}>
                              {depositConfig?.upi_id || "fear-play@ybl"}
                            </p>
                          </div>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(depositConfig?.upi_id || "fear-play@ybl").catch(() => {});
                              setCopiedUpi(true);
                              setTimeout(() => setCopiedUpi(false), 2000);
                            }}
                            className="px-3 py-1.5 rounded-lg font-display text-[10px] transition-all"
                            style={copiedUpi
                              ? { background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)" }
                              : { background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 65%)" }
                            }
                          >
                            {copiedUpi ? "COPIED ✓" : "COPY"}
                          </button>
                        </div>

                        {/* QR Code */}
                        <div className="text-center">
                          {qrLoading ? (
                            <div className="flex justify-center py-6">
                              <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
                            </div>
                          ) : depositConfig && qrDataUrl ? (
                            <div className="space-y-2">
                              <div className="inline-flex p-3 rounded-2xl bg-white mx-auto">
                                <img src={qrDataUrl} alt={`UPI QR ₹${depositConfig.amount}`} className="w-44 h-44" />
                              </div>
                              <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>
                                PhonePe / Google Pay / Paytm se scan karo
                              </p>
                              {/* UPI App Quick Pay Buttons */}
                              <div className="w-full mt-2">
                                <p className="text-[9px] font-display font-bold mb-2" style={{ color: "hsl(250 10% 55%)" }}>YA SEEDHA APP MEIN KHOLO:</p>
                                <div className="grid grid-cols-2 gap-2">
                                  {[
                                    { label: "Google Pay", scheme: "gpay://upi/pay", emoji: "🟢" },
                                    { label: "PhonePe", scheme: "phonepe://pay", emoji: "🟣" },
                                    { label: "Paytm", scheme: "paytmmp://pay", emoji: "🔵" },
                                    { label: "BHIM / Any", scheme: "upi://pay", emoji: "🟠" },
                                  ].map(app => {
                                    const upiUrl = `${app.scheme}?pa=${encodeURIComponent(depositConfig!.upi_id)}&pn=FEARPLAY&am=${encodeURIComponent(String(depositConfig!.amount))}&cu=INR&tn=FearPlay+Deposit`;
                                    return (
                                      <a
                                        key={app.label}
                                        href={upiUrl}
                                        className="flex items-center gap-2 px-3 py-2.5 rounded-xl font-display text-[10px] font-bold active:scale-95 transition-all"
                                        style={{ background: "hsl(255 20% 16%)", border: "1px solid hsl(270 100% 65% / 0.25)", color: "hsl(0 0% 90%)" }}
                                      >
                                        <span className="text-base">{app.emoji}</span>
                                        {app.label}
                                      </a>
                                    );
                                  })}
                                </div>
                                <p className="text-[9px] font-body mt-1.5" style={{ color: "hsl(250 10% 40%)" }}>
                                  ⚡ App open hoga with amount aur UPI ID auto-fill
                                </p>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Step 3: Proof + UTR */}
                      <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full flex items-center justify-center font-display text-xs font-bold" style={{ background: "hsl(270 100% 65%)", color: "white" }}>3</div>
                          <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 90%)" }}>Screenshot upload karo + UTR daalo</p>
                        </div>

                        <div>
                          <p className="text-[10px] font-body mb-1.5 flex items-center gap-1" style={{ color: "hsl(250 10% 55%)" }}>
                            <ImagePlus className="w-3 h-3" /> Payment Screenshot
                            <span className="text-[9px] px-1 rounded" style={{ background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)" }}>REQUIRED</span>
                          </p>
                          {proofPreview ? (
                            <div className="relative rounded-xl overflow-hidden" style={{ border: "1px solid hsl(120 60% 45% / 0.5)" }}>
                              <img src={proofPreview} alt="payment proof" className="w-full max-h-36 object-cover" />
                              <button
                                onClick={() => { setProofFile(null); setProofPreview(""); }}
                                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center"
                                style={{ background: "hsl(0 80% 55% / 0.85)" }}
                              >
                                <XIcon className="w-3.5 h-3.5 text-white" />
                              </button>
                              <div className="absolute bottom-1.5 left-1.5 text-[9px] font-display px-2 py-0.5 rounded-full" style={{ background: "hsl(120 60% 45% / 0.85)", color: "white" }}>
                                ✓ PROOF UPLOADED
                              </div>
                            </div>
                          ) : (
                            <label
                              htmlFor="proof-upload"
                              className="flex flex-col items-center gap-2 p-4 rounded-xl cursor-pointer active:scale-95 transition-all"
                              style={{ background: "hsl(255 20% 16%)", border: "2px dashed hsl(270 100% 65% / 0.4)" }}
                            >
                              <ImagePlus className="w-6 h-6" style={{ color: "hsl(270 100% 65%)" }} />
                              <span className="font-display text-[10px] text-center leading-relaxed" style={{ color: "hsl(270 100% 75%)" }}>
                                TAP TO UPLOAD PAYMENT SCREENSHOT<br />
                                <span className="font-body" style={{ color: "hsl(250 10% 50%)" }}>PhonePe / GPay / Paytm receipt</span>
                              </span>
                              <input id="proof-upload" type="file" accept="image/*" className="hidden" onChange={e => handleProofFile(e.target.files?.[0])} />
                            </label>
                          )}
                        </div>

                        <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 50%)" }}>
                          UTR aapke UPI app mein transaction detail mein milega (12 digit)
                        </p>
                        <input
                          value={utrNum}
                          onChange={e => setUtrNum(e.target.value)}
                          className={ic} style={icStyle}
                          placeholder="UTR Number (12 digit)"
                          maxLength={12}
                        />
                        <CaptchaWidget onVerify={setDepositCaptchaToken} onExpired={() => setDepositCaptchaToken("")} />
                        {addMsg && (
                          <p className="text-xs font-body p-2 rounded-lg text-center"
                            style={{
                              background: addMsg.startsWith("Request submit ho gayi") ? "hsl(120 60% 45% / 0.1)" : "hsl(0 80% 55% / 0.1)",
                              color: addMsg.startsWith("Request submit ho gayi") ? "hsl(120 60% 60%)" : "hsl(0 80% 70%)"
                            }}>{addMsg}</p>
                        )}
                        <button onClick={handleAddCash} disabled={addLoading || !addAmt || !proofFile || !utrNum || !depositCaptchaToken}
                          className="w-full py-3.5 rounded-xl font-display text-xs tracking-widest disabled:opacity-50 flex items-center justify-center gap-2"
                          style={{ background: "hsl(270 100% 65%)", color: "white" }}>
                          {addLoading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Plus className="w-4 h-4" />}
      {addLoading ? "UPLOADING & SUBMITTING..." : "SUBMIT — ADMIN VERIFY KAREGA"}
                        </button>
                      </div>
                    </>
                  )}

                  {deposits.length > 0 && (
                    <div>
                      <p className="text-[10px] font-display font-bold mb-2" style={{ color: "hsl(250 10% 55%)" }}>MY DEPOSIT REQUESTS</p>
                      <div className="space-y-2">
                        {deposits.map(d => (
                          <div key={d.id} className="glass-card p-3 flex items-center justify-between">
                            <div>
                              <p className="font-display text-sm font-bold" style={{ color: "hsl(0 0% 95%)" }}>{fmtC(d.amount)}</p>
                              <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 55%)" }}>UTR: {d.utr_number}</p>
                            </div>
                            {statusBadge(d.status)}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ═══ WITHDRAW TAB ═══ */}
              {tab === "withdraw" && (
                <div className="space-y-4">
                  {/* Withdrawable balance highlight */}
                  <div className="rounded-2xl p-4" style={{ background: "linear-gradient(135deg, hsl(120 60% 25% / 0.35), hsl(120 60% 15% / 0.2))", border: "1px solid hsl(120 60% 45% / 0.4)" }}>
                    <p className="text-[10px] font-display font-bold tracking-wider mb-1" style={{ color: "hsl(120 60% 55% / 0.8)" }}>WITHDRAWABLE BALANCE</p>
                    <p className="font-display text-3xl font-black" style={{ color: "hsl(120 60% 65%)" }}>
                      {fmtC(wallet?.winning_balance ?? 0)}
                    </p>
                    <p className="text-[10px] font-body mt-1.5" style={{ color: "hsl(120 60% 50% / 0.8)" }}>Sirf Winning Balance withdraw ho sakti hai</p>
                  </div>
                  {/* Rules box */}
                  <div className="rounded-xl p-3 space-y-1.5" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 20%)" }}>
                    <p className="text-[10px] font-display font-bold" style={{ color: "hsl(0 0% 85%)" }}>WITHDRAWAL RULES:</p>
                    {[
                      { icon: "✅", text: "Winning Balance — withdraw ho sakti hai" },
                      { icon: "❌", text: "Deposit Balance — withdraw nahi hoti (sirf game ke liye)" },
                      { icon: "❌", text: "Bonus Balance — withdraw nahi hota (sirf tournaments ke liye)" },
                    ].map(r => (
                      <div key={r.text} className="flex items-start gap-2">
                        <span className="text-sm leading-tight">{r.icon}</span>
                        <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 60%)" }}>{r.text}</p>
                      </div>
                    ))}
                  </div>
                  <div className="glass-card p-3 flex items-center gap-2" style={{ border: "1px solid hsl(40 100% 55% / 0.3)" }}>
                    <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: "hsl(40 100% 65%)" }} />
                    <p className="text-xs font-body" style={{ color: "hsl(40 100% 65%)" }}>
                      Minimum withdrawal C50 Coins. Processing takes 24 hours.
                    </p>
                  </div>

                  {caps && (
                    <div className="glass-card p-3 space-y-2">
                      <p className="text-[10px] font-display font-bold tracking-wider" style={{ color: "hsl(250 10% 55%)" }}>WITHDRAWAL LIMITS</p>
                      <div className="space-y-1.5">
                        <div>
                          <div className="flex justify-between text-[11px] font-body mb-0.5">
                            <span style={{ color: "hsl(250 10% 70%)" }}>Aaj (Daily)</span>
                            <span style={{ color: "hsl(0 0% 95%)" }}>{fmtC(caps.daily_used)} / {fmtC(caps.daily_limit)}</span>
                          </div>
                          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "hsl(255 15% 14%)" }}>
                            <div className="h-full rounded-full transition-all" style={{
                              width: `${Math.min(100, (caps.daily_used / Math.max(1, caps.daily_limit)) * 100)}%`,
                              background: caps.daily_remaining <= 0 ? "hsl(0 80% 55%)" : "hsl(270 100% 65%)",
                            }} />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] font-body mb-0.5">
                            <span style={{ color: "hsl(250 10% 70%)" }}>Is mahine (Monthly)</span>
                            <span style={{ color: "hsl(0 0% 95%)" }}>{fmtC(caps.monthly_used)} / {fmtC(caps.monthly_limit)}</span>
                          </div>
                          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "hsl(255 15% 14%)" }}>
                            <div className="h-full rounded-full transition-all" style={{
                              width: `${Math.min(100, (caps.monthly_used / Math.max(1, caps.monthly_limit)) * 100)}%`,
                              background: caps.monthly_remaining <= 0 ? "hsl(0 80% 55%)" : "hsl(270 100% 65%)",
                            }} />
                          </div>
                        </div>
                      </div>
                      {caps.cooldown_seconds_remaining > 0 && (
                        <div className="flex items-center gap-2 mt-2 p-2 rounded-lg" style={{ background: "hsl(40 100% 55% / 0.1)" }}>
                          <Clock className="w-3.5 h-3.5" style={{ color: "hsl(40 100% 65%)" }} />
                          <p className="text-[11px] font-body" style={{ color: "hsl(40 100% 65%)" }}>
                            Next withdrawal {Math.floor(caps.cooldown_seconds_remaining / 60)}m {caps.cooldown_seconds_remaining % 60}s ke baad
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="space-y-3">
                    <div>
                      <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Amount (Coins)</label>
                      <input type="number" value={wdAmt} onChange={e => setWdAmt(e.target.value)} className={ic} style={icStyle} placeholder={`Winning Balance: ${fmtC(wallet?.winning_balance ?? 0)}`} />
                    </div>
                    <div>
                      <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Your UPI ID</label>
                      <input value={upiId} onChange={e => setUpiId(e.target.value)} className={ic} style={icStyle} placeholder="yourname@upi" />
                    </div>
                    <CaptchaWidget onVerify={setWithdrawCaptchaToken} onExpired={() => setWithdrawCaptchaToken("")} />
                    {wdMsg && (
                      <p className="text-xs font-body" style={{ color: wdMsg.startsWith("Withdrawal request submit") ? "hsl(120 60% 60%)" : "hsl(0 80% 70%)" }}>{wdMsg}</p>
                    )}
                    {(() => {
                      const cooldownActive = !!caps && caps.cooldown_seconds_remaining > 0;
                      const dailyZero = !!caps && caps.daily_remaining <= 0;
                      const monthlyZero = !!caps && caps.monthly_remaining <= 0;
                      const blocked = cooldownActive || dailyZero || monthlyZero;
                      const blockLabel = cooldownActive ? "WAIT FOR COOLDOWN" : dailyZero ? "DAILY LIMIT REACHED" : monthlyZero ? "MONTHLY LIMIT REACHED" : "";
                      return (
                        <button onClick={handleWithdraw} disabled={wdLoading || blocked || !withdrawCaptchaToken}
                          className="w-full py-3.5 rounded-xl font-display text-sm tracking-widest disabled:opacity-50 flex items-center justify-center gap-2"
                          style={{ background: blocked ? "hsl(255 15% 25%)" : "hsl(0 80% 55%)", color: "white" }}>
                          {wdLoading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send className="w-4 h-4" />}
                          {wdLoading ? "SUBMITTING..." : blocked ? blockLabel : "REQUEST WITHDRAWAL"}
                        </button>
                      );
                    })()}
                  </div>
                  {withdrawals.length > 0 && (
                    <div>
                      <p className="text-[10px] font-display font-bold mb-2" style={{ color: "hsl(250 10% 55%)" }}>MY WITHDRAWAL REQUESTS</p>
                      <div className="space-y-2">
                        {withdrawals.map(w => (
                          <div key={w.id} className="glass-card p-3 flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="font-display text-sm font-bold" style={{ color: "hsl(0 0% 95%)" }}>{fmtC(w.amount)}</p>
                              <p className="text-[9px] font-body truncate" style={{ color: "hsl(200 100% 65%)" }}>UPI: {w.upi_id}</p>
                              <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>{new Date(w.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                            </div>
                            {statusBadge(w.status)}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default WalletPage;
