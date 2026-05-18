import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Users, Clock, MapPin, IndianRupee, Lock, Copy, CheckCircle, Trophy, Timer, Flag, AlertTriangle, Medal, Send, Trash2, Pin, MessageSquare, ImagePlus, X } from "lucide-react";
import { CoinAmt } from "@/components/CoinIcon";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { tournamentApi, chatApi, chatMessagesApi, resultsApi, reportApi, gameIdApi, type Tournament, type Registration, type Announcement, type TournamentResult, type ChatMessage, type GameIdStatus } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import GameIdVerificationModal from "@/components/GameIdVerificationModal";

const modeLabels: Record<string, string> = {
  solo: "Solo", duo: "Duo", squad: "Squad", clash_squad: "Clash Squad", lone_wolf: "Lone Wolf",
};

function useCountdown(targetDate: string) {
  const calc = useCallback(() => {
    const diff = new Date(targetDate).getTime() - Date.now();
    if (diff <= 0) return null;
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return { h, m, s, totalMs: diff };
  }, [targetDate]);
  const [time, setTime] = useState(calc);
  useEffect(() => {
    const id = setInterval(() => setTime(calc()), 1000);
    return () => clearInterval(id);
  }, [calc]);
  return time;
}

const RANK_COLORS: Record<number, string> = { 1: "#fbbf24", 2: "#9ca3af", 3: "#d97706" };
const RANK_LABEL: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd" };
function rankLabel(n: number) { return RANK_LABEL[n] || `${n}th`; }

// Fix #1/#2/#3: Compute real-time status — unifies lifecycle across all pages.
// Rule: scheduled_at + 15 min = completed (regardless of DB status).
// This matches Admin.tsx isCompleted() and Index.tsx getTournamentStatus() exactly.
const COMPLETION_MS = 15 * 60 * 1000; // 15 minutes after start = completed
function getTournamentStatus(t: Tournament): "upcoming" | "live" | "completed" | "cancelled" {
  if (t.status === "cancelled") return "cancelled";
  if (t.status === "completed") return "completed";
  const now = Date.now();
  const startMs = new Date(t.scheduled_at).getTime();
  if (!Number.isFinite(startMs)) return t.status as "upcoming" | "live" | "completed" | "cancelled";
  // start_time + 15 min passed → completed (runtime rule, same as admin panel)
  if (now >= startMs + COMPLETION_MS) return "completed";
  // start_time reached but not yet 15 min past → live
  if (now >= startMs || t.status === "live") return "live";
  return "upcoming";
}

const TournamentDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [results, setResults] = useState<TournamentResult[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [showGameIdModal, setShowGameIdModal] = useState(false);
  const [gameIdStatus, setGameIdStatus] = useState<GameIdStatus | null>(null);
  /* Bug #17: separate copy states for room_id and password */
  const [copiedRoomId, setCopiedRoomId] = useState(false);
  const [copiedRoomPass, setCopiedRoomPass] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [activeTab, setActiveTab] = useState<"info"|"players"|"results"|"chat">("info");
  const [showReport, setShowReport] = useState(false);
  const [reportUid, setReportUid] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [reportProof, setReportProof] = useState("");
  const [reportSent, setReportSent] = useState(false);

  /* Chat */
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const lastSentRef = useRef<number>(0);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const chatPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const time = useCountdown(tournament?.scheduled_at || new Date().toISOString());

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      const [tRes, regRes, annRes, resRes] = await Promise.all([
        tournamentApi.get(id),
        tournamentApi.getRegistrations(id).catch(() => ({ registrations: [] as Registration[] })),
        chatApi.getAnnouncements(id).catch(() => ({ announcements: [] as Announcement[] })),
        resultsApi.getResults(id).catch(() => ({ results: [] as TournamentResult[] })),
      ]);
      const joined = !!user && regRes.registrations.some(r => r.user_id === user.id);
      let merged = tRes.tournament;
      // Room credentials are NEVER returned in list/get for security. Fetch
      // them via the dedicated RPC, which only returns real values to joined
      // players or admins. Failure here is non-fatal — page still loads.
      if (joined || isAdmin) {
        try {
          const room = await tournamentApi.getRoom(id);
          merged = { ...merged, room_id: room.room_id, room_password: room.room_password };
        } catch {
          /* room credentials not set yet — non-fatal, page still loads */
        }
      }
      setTournament(merged);
      setRegistrations(regRes.registrations);
      setAnnouncements(annRes.announcements);
      setResults(resRes.results);
      setIsRegistered(joined);
    } catch { navigate("/tournaments"); }
    finally { setLoading(false); }
  }, [id, navigate, user, isAdmin]);

  const fetchChat = useCallback(async () => {
    if (!id) return;
    try {
      const res = await chatMessagesApi.list(id);
      setChatMessages(res.messages);
    } catch { /* ignore */ }
  }, [id]);

  /* Auto-scroll chat to bottom when new messages arrive */
  useEffect(() => {
    if (activeTab === "chat") chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, activeTab]);

  /* Realtime chat subscription. Falls back to a 15s safety poll only if the
     Realtime channel never reaches SUBSCRIBED (e.g. websocket blocked by
     network). This kills the constant 8s poll storm in production. */
  useEffect(() => {
    const completedStatus = tournament ? getTournamentStatus(tournament) : null;
    if (activeTab !== "chat" || !id || completedStatus === "completed") {
      if (chatPollRef.current) { clearInterval(chatPollRef.current); chatPollRef.current = null; }
      return;
    }
    fetchChat();
    let realtimeOk = false;
    const channel = supabase
      .channel(`chat:${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_messages", filter: `tournament_id=eq.${id}` },
        () => { fetchChat(); }
      )
      .subscribe(status => {
        if (status === "SUBSCRIBED") {
          realtimeOk = true;
          if (chatPollRef.current) { clearInterval(chatPollRef.current); chatPollRef.current = null; }
        }
      });
    /* Safety net: if websocket never connects in 4s, start a slow poll. */
    const safety = setTimeout(() => {
      if (!realtimeOk && !chatPollRef.current) {
        chatPollRef.current = setInterval(fetchChat, 15000);
      }
    }, 4000);
    return () => {
      clearTimeout(safety);
      supabase.removeChannel(channel);
      if (chatPollRef.current) { clearInterval(chatPollRef.current); chatPollRef.current = null; }
    };
  }, [activeTab, id, fetchChat]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Auto-switch to Results tab when tournament is completed and results exist (only on initial load)
  const autoSwitchedRef = useRef(false);
  useEffect(() => {
    if (autoSwitchedRef.current) return;
    if (!tournament) return;
    const s = getTournamentStatus(tournament);
    if (s === "completed" && results.length > 0) {
      autoSwitchedRef.current = true;
      setActiveTab("results");
    }
  }, [tournament, results]);

  const showMsg = (text: string, ok = true) => { setMsg({ text, ok }); setTimeout(() => setMsg(null), 3500); };

  const joinLockRef = useRef(false);
  const friendlyJoinError = (raw: string): string => {
    const m = raw.toLowerCase();
    if (m.includes("already") && m.includes("join"))             return "Aap pehle se isi tournament mein join ho.";
    if (m.includes("already_joined"))                            return "Aap pehle se isi tournament mein join ho.";
    if (m.includes("tournament_full") || m.includes("full"))     return "Tournament full ho gaya hai.";
    if (m.includes("insufficient") || m.includes("balance"))     return "Wallet balance kam hai. Pehle deposit karein.";
    if (m.includes("rate") || m.includes("too many"))            return "Bahut tezi se try kar rahe ho — 30 sec ruk ke try karo.";
    if (m.includes("not open") || m.includes("closed"))          return "Yeh tournament ab open nahi hai.";
    if (m.includes("check_rate_limit") && m.includes("does not exist"))
      return "Server config update zaroori hai — owner ko bolo FIX_check_rate_limit.sql Supabase mein run karein.";
    if (m.includes("function") && m.includes("does not exist"))  return "Server function missing — RUN_THIS_IN_SUPABASE_FULL.sql Supabase mein run karein.";
    if (m.includes("permission") || m.includes("rls"))           return "Permission denied. Login dobara karke try karein.";
    return raw || "Join nahi ho paya. Thodi der baad try karein.";
  };
  const handleJoin = async () => {
    if (!user) { navigate("/login"); return; }
    if (!tournament) return;
    if (joining || joinLockRef.current) return;

    // Gate on game ID verification
    // Pehle fresh status fetch karo (cached user se nahi)
    let freshStatus: string;
    try {
      const statusResult = await gameIdApi.getStatus().catch(() => null);
      freshStatus = statusResult?.game_id_status || user.game_id_status || "unverified";
      setGameIdStatus(statusResult);
    } catch {
      freshStatus = user.game_id_status || "unverified";
      setGameIdStatus(null);
    }

    if (freshStatus === "pending") {
      // Pending hai — modal mat kholo, sirf message dikhao
      showMsg("Aapka Game ID verification review ho raha hai. Admin approve karega tab tournament join kar sakte ho.", false);
      return;
    }
    if (freshStatus !== "verified") {
      // Unverified ya rejected — modal kholke form dikhao
      setShowGameIdModal(true);
      return;
    }

    joinLockRef.current = true;
    setJoining(true);
    try {
      await tournamentApi.join(tournament.id);
      showMsg(`Tournament join kiya! Entry fee C${tournament.entry_fee} Coins kaat li gayi.`, true);
      await fetchData();
    } catch (e) { showMsg(friendlyJoinError((e as Error).message), false); }
    finally { setJoining(false); setTimeout(() => { joinLockRef.current = false; }, 2000); }
  };

  /* Bug #17: separate copy helpers for room_id and password */
  const copyRoomId = () => {
    navigator.clipboard.writeText(tournament?.room_id || "").catch(() => {});
    setCopiedRoomId(true); setTimeout(() => setCopiedRoomId(false), 2000);
  };
  const copyRoomPass = () => {
    navigator.clipboard.writeText(tournament?.room_password || "").catch(() => {});
    setCopiedRoomPass(true); setTimeout(() => setCopiedRoomPass(false), 2000);
  };
  /* Legacy helper removed — use copyRoomId / copyRoomPass above */

  const handleReport = async () => {
    if (!id || !reportUid || !reportReason) return;
    try {
      await reportApi.submitReport(id, reportUid, reportReason, reportProof || undefined);
      setReportSent(true);
      setTimeout(() => {
        setShowReport(false); setReportSent(false);
        setReportUid(""); setReportReason(""); setReportProof("");
      }, 2500);
    } catch (e) { showMsg((e as Error).message, false); }
  };

  /* Auto-compress proof screenshot before storing as data URL (max 1000x1000, jpg <=600KB) */
  const handleProofFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl.startsWith("data:image/")) { showMsg("Image file invalid hai", false); return; }
      const img = new Image();
      img.onload = () => {
        try {
          const MAX = 1000;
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
          let q = 0.85;
          let out = c.toDataURL("image/jpeg", q);
          while (out.length > 600_000 && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
          setReportProof(out);
        } catch { showMsg("Proof compress nahi ho payi", false); }
      };
      img.onerror = () => showMsg("Image invalid hai", false);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSendChat = async () => {
    const text = chatInput.trim();
    if (!text) return;
    if (!user) { navigate("/login"); return; }
    const now = Date.now();
    if (now - lastSentRef.current < 2500) { showMsg("Thoda wait karo... 2-3 sec cooldown hai", false); return; }
    if (!id) return;
    setChatSending(true);
    try {
      lastSentRef.current = now;
      await chatMessagesApi.send(id, text);
      setChatInput("");
      await fetchChat();
    } catch (e) { showMsg((e as Error).message, false); }
    finally { setChatSending(false); }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!isAdmin) return;
    try { await chatMessagesApi.deleteMessage(msgId); await fetchChat(); }
    catch (e) { showMsg((e as Error).message, false); }
  };

  const handlePinMsg = async (msg: ChatMessage) => {
    if (!isAdmin) return;
    try {
      if (msg.pinned) await chatMessagesApi.unpinMessage(msg.id);
      else await chatMessagesApi.pinMessage(msg.id);
      await fetchChat();
    } catch (e) { showMsg((e as Error).message, false); }
  };

  const handleClearChat = async () => {
    if (!isAdmin || !id) return;
    if (!confirm("Poora chat clear karna hai?")) return;
    try { await chatMessagesApi.clearChat(id); await fetchChat(); showMsg("Chat cleared!"); }
    catch (e) { showMsg((e as Error).message, false); }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[100dvh]">
        <div className="w-8 h-8 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
      </div>
    );
  }
  if (!tournament) return null;

  const isFull = tournament.filled_slots >= tournament.max_slots;
  const msToStart = tournament.scheduled_at ? new Date(tournament.scheduled_at).getTime() - Date.now() : 99999999;
  // Fix #1: use computed status so UI reflects reality even if DB is stale
  const computedStatus = getTournamentStatus(tournament);
  const roomUnlocked = computedStatus === "live" || msToStart <= 15 * 60 * 1000;
  const hasRoomId = !!(tournament.room_id && tournament.room_id.length > 0);

  /* Prize distribution — use prize_ranks if set, else default % breakdown */
  const filledRanks = (tournament.prize_ranks || []).filter(r => r.prize > 0).sort((a, b) => a.rank - b.rank);
  const defaultPrizes = [
    { rank: 1, pct: 50, color: "#fbbf24" },
    { rank: 2, pct: 30, color: "#9ca3af" },
    { rank: 3, pct: 20, color: "#d97706" },
  ];

  /* Pinned messages first */
  const sortedChat = [...chatMessages].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });

  const canChat = (isRegistered || isAdmin) && tournament.chat_enabled !== false && computedStatus !== "completed";

  const tabs = [
    { key: "info", label: "Info" },
    { key: "players", label: `Players (${registrations.length})` },
    { key: "results", label: "Results" },
    { key: "chat", label: `Chat (${chatMessages.length})` },
  ] as const;

  return (
    <>
    <div className="app-screen">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-3 sticky top-0 z-40"
        style={{ background: "hsl(255 20% 10% / 0.92)", borderBottom: "1px solid hsl(260 15% 16%)", backdropFilter: "blur(12px)" }}>
        <button onClick={() => navigate(-1)} className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: "hsl(255 20% 16%)" }}>
          <ArrowLeft className="w-4 h-4" style={{ color: "hsl(0 0% 90%)" }} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-sm font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>{tournament.name}</h1>
          <p className="text-[10px] font-body flex items-center gap-1" style={{ color: "hsl(250 10% 55%)" }}>
            <MapPin className="w-2.5 h-2.5" />{tournament.map} · {modeLabels[tournament.mode] || tournament.mode}
          </p>
        </div>
        {/* Fix #2: header badge uses computedStatus */}
        <span className="text-[10px] font-display px-2.5 py-1 rounded-full flex-shrink-0"
          style={computedStatus === "live" ? { background: "hsl(0 80% 55% / 0.2)", color: "#ef4444" }
            : computedStatus === "upcoming" ? { background: "hsl(200 100% 55% / 0.15)", color: "hsl(200 100% 60%)" }
            : computedStatus === "completed" ? { background: "hsl(120 60% 45% / 0.15)", color: "hsl(120 60% 60%)" }
            : { background: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)" }}>
          {computedStatus === "live" ? "🔴 LIVE" : computedStatus.toUpperCase()}
        </span>
      </header>

      {msg && (
        <div className="mx-4 mt-2 px-4 py-2 rounded-xl text-xs font-body text-center"
          style={{ background: msg.ok ? "hsl(120 60% 45% / 0.15)" : "hsl(0 80% 55% / 0.15)",
            border: `1px solid ${msg.ok ? "hsl(120 60% 45% / 0.3)" : "hsl(0 80% 55% / 0.3)"}`,
            color: msg.ok ? "hsl(120 60% 60%)" : "hsl(0 80% 70%)" }}>
          {msg.text}
        </div>
      )}

      {/* Tabs */}
      <div className="px-4 pt-3 flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        {tabs.map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className="px-3 py-1.5 rounded-full font-display text-[10px] whitespace-nowrap flex-shrink-0 transition-all"
            style={activeTab === tab.key ? { background: "hsl(270 100% 65%)", color: "white" }
              : { background: "hsl(255 20% 14%)", color: "hsl(250 10% 55%)", border: "1px solid hsl(260 15% 18%)" }}>
            {tab.label}
          </button>
        ))}
      </div>

      <div className="screen-content px-4 space-y-3 pb-4 pt-3">

        {/* ═══════════ INFO TAB ═══════════ */}
        {activeTab === "info" && (
          <>
            {/* Winner Banner — shown on completed tournaments with results */}
            {computedStatus === "completed" && results.length > 0 && (() => {
              const winner = results.find(r => r.rank === 1);
              return winner ? (
                <div className="rounded-2xl p-4 relative overflow-hidden text-center"
                  style={{ background: "linear-gradient(135deg, hsl(40 100% 30% / 0.5), hsl(35 90% 20% / 0.6))", border: "1px solid hsl(40 100% 55% / 0.5)" }}>
                  <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse at 50% 0%, hsl(40 100% 55% / 0.15), transparent 70%)" }} />
                  <Trophy className="w-8 h-8 mx-auto mb-1.5" style={{ color: "#fbbf24" }} />
                  <p className="text-[9px] font-display tracking-widest mb-0.5" style={{ color: "hsl(40 100% 75%)" }}>CHAMPION</p>
                  <p className="font-display text-xl font-black" style={{ color: "#fbbf24" }}>{winner.display_name}</p>
                  <p className="text-xs font-body mt-0.5" style={{ color: "hsl(40 100% 70%)" }}>
                    {winner.kills} kills · C{(winner.prize || 0).toLocaleString()} prize
                  </p>
                  <button
                    onClick={() => setActiveTab("results")}
                    className="mt-3 px-5 py-2 rounded-xl font-display text-[11px] font-bold tracking-wider"
                    style={{ background: "hsl(40 100% 55% / 0.25)", color: "#fbbf24", border: "1px solid hsl(40 100% 55% / 0.5)" }}>
                    FULL RESULTS DEKHO →
                  </button>
                </div>
              ) : null;
            })()}

            {/* Countdown — use computedStatus (runtime 15-min rule), not raw DB status */}
            {computedStatus === "upcoming" && time && (
              <div className="rounded-xl p-4" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                <p className="text-[10px] font-display text-center mb-2 flex items-center justify-center gap-1" style={{ color: "hsl(250 10% 55%)" }}>
                  <Timer className="w-3 h-3" /> STARTS IN
                </p>
                <div className="flex items-center justify-center gap-3">
                  {[{ val: time.h, label: "HRS" }, { val: time.m, label: "MIN" }, { val: time.s, label: "SEC" }].map(({ val, label }) => (
                    <div key={label} className="text-center">
                      <div className="w-14 h-14 rounded-xl flex items-center justify-center font-display text-2xl font-bold"
                        style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(270 100% 65% / 0.3)", color: "hsl(270 100% 65%)" }}>
                        {String(val).padStart(2, "0")}
                      </div>
                      <p className="text-[9px] font-display mt-1" style={{ color: "hsl(250 10% 55%)" }}>{label}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Prize Pool", val: <CoinAmt n={tournament.prize_pool} size={14} />, icon: IndianRupee, color: "hsl(270 100% 65%)" },
                { label: "Entry Fee", val: tournament.entry_fee === 0 ? "FREE" : <CoinAmt n={tournament.entry_fee} size={14} />, icon: IndianRupee, color: "hsl(200 100% 55%)" },
                { label: "Players", val: `${tournament.filled_slots}/${tournament.max_slots}`, icon: Users, color: "hsl(40 100% 55%)" },
                ...(tournament.per_kill_prize > 0 ? [{ label: "Per Kill", val: <CoinAmt n={tournament.per_kill_prize} size={14} />, icon: Trophy, color: "hsl(0 80% 60%)" }] : []),
              ].map((s, i) => (
                <div key={i} className="rounded-xl p-3 flex items-center gap-2.5" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                  <s.icon className="w-4 h-4 flex-shrink-0" style={{ color: s.color }} />
                  <div>
                    <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 55%)" }}>{s.label}</p>
                    <p className="text-sm font-display font-bold flex items-center" style={{ color: "hsl(0 0% 95%)" }}>{s.val}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Schedule */}
            <div className="rounded-xl p-3 flex items-center gap-2" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
              <Clock className="w-4 h-4 flex-shrink-0" style={{ color: "hsl(270 100% 65%)" }} />
              <span className="text-sm font-display" style={{ color: "hsl(0 0% 95%)" }}>
                {new Date(tournament.scheduled_at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>

            {/* Prize Distribution */}
            <div>
              <p className="text-[10px] font-display font-bold mb-2" style={{ color: "hsl(250 10% 50%)" }}>PRIZE DISTRIBUTION</p>
              <div className="rounded-xl p-3 space-y-2" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                {filledRanks.length > 0 ? (
                  filledRanks.map(r => (
                    <div key={r.rank} className="flex items-center justify-between">
                      <span className="font-display text-xs font-bold" style={{ color: RANK_COLORS[r.rank] || "hsl(0 0% 80%)" }}>{rankLabel(r.rank)} Place</span>
                      <span className="font-display text-sm font-bold flex items-center" style={{ color: "hsl(0 0% 95%)" }}><CoinAmt n={r.prize} size={13} /></span>
                    </div>
                  ))
                ) : defaultPrizes.map(p => (
                  <div key={p.rank} className="flex items-center justify-between">
                    <span className="font-display text-xs font-bold" style={{ color: p.color }}>{rankLabel(p.rank)} Place</span>
                    <span className="font-display text-sm font-bold" style={{ color: "hsl(0 0% 95%)" }}>
                      <CoinAmt n={Math.floor(tournament.prize_pool * p.pct / 100)} size={13} />
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: "hsl(260 15% 20%)" }}>
                  <span className="font-display text-xs" style={{ color: "hsl(250 10% 55%)" }}>Per Kill</span>
                  <span className="font-display text-xs font-bold flex items-center" style={{ color: "hsl(200 100% 55%)" }}><CoinAmt n={tournament.per_kill_prize} size={12} /></span>
                </div>
              </div>
            </div>

            {/* Announcements (admin posts) */}
            {announcements.length > 0 && (
              <div>
                <p className="text-[10px] font-display font-bold mb-2" style={{ color: "hsl(250 10% 50%)" }}>ANNOUNCEMENTS</p>
                <div className="space-y-2">
                  {announcements.slice(0, 5).map(a => (
                    <div key={a.id} className="rounded-xl p-3" style={{ background: "hsl(270 100% 65% / 0.08)", border: "1px solid hsl(270 100% 65% / 0.2)" }}>
                      <p className="text-xs font-body" style={{ color: "hsl(270 100% 80%)" }}>📢 {a.message}</p>
                      <p className="text-[9px] font-body mt-1" style={{ color: "hsl(250 10% 45%)" }}>{new Date(a.created_at).toLocaleString("en-IN")}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Room Details */}
            {isRegistered && (
              <div>
                <p className="text-[10px] font-display font-bold mb-2" style={{ color: "hsl(250 10% 50%)" }}>ROOM DETAILS</p>
                {roomUnlocked && hasRoomId ? (
                  <div className="rounded-xl p-3 space-y-2" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(270 100% 65% / 0.3)" }}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[9px] font-body mb-0.5" style={{ color: "hsl(250 10% 55%)" }}>Room ID</p>
                        <p className="font-display text-base font-bold" style={{ color: "hsl(270 100% 65%)" }}>{tournament.room_id}</p>
                      </div>
                      {/* Bug #17: copyRoomId copies only the room ID */}
                      <button onClick={copyRoomId}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg font-display text-[10px]"
                        style={{ background: copiedRoomId ? "hsl(120 60% 45% / 0.2)" : "hsl(270 100% 65% / 0.15)", color: copiedRoomId ? "hsl(120 60% 60%)" : "hsl(270 100% 65%)" }}>
                        {copiedRoomId ? <CheckCircle className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedRoomId ? "Copied!" : "Copy"}
                      </button>
                    </div>
                    {tournament.room_password && (
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-[9px] font-body mb-0.5" style={{ color: "hsl(250 10% 55%)" }}>Password</p>
                          <p className="font-display text-sm font-bold" style={{ color: "hsl(200 100% 55%)" }}>{tournament.room_password}</p>
                        </div>
                        {/* Bug #17: separate copy button for password */}
                        <button onClick={copyRoomPass}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg font-display text-[10px]"
                          style={{ background: copiedRoomPass ? "hsl(120 60% 45% / 0.2)" : "hsl(200 100% 55% / 0.15)", color: copiedRoomPass ? "hsl(120 60% 60%)" : "hsl(200 100% 55%)" }}>
                          {copiedRoomPass ? <CheckCircle className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedRoomPass ? "Copied!" : "Copy"}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl p-4 flex flex-col items-center gap-2 text-center" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(260 15% 20%)" }}>
                    <Lock className="w-6 h-6" style={{ color: "hsl(250 10% 45%)" }} />
                    <p className="text-xs font-body" style={{ color: "hsl(250 10% 55%)" }}>
                      Room ID match shuru hone se <span style={{ color: "hsl(270 100% 65%)" }}>15 minute pehle</span> yahan dikhega
                    </p>
                    {time && <p className="text-[10px] font-display" style={{ color: "hsl(250 10% 45%)" }}>Abhi {time.h}h {time.m}m baaki hain</p>}
                  </div>
                )}
              </div>
            )}

            {/* Anti-cheat Report */}
            {isRegistered && (
              <div>
                {!showReport ? (
                  <button onClick={() => setShowReport(true)} className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2"
                    style={{ background: "hsl(0 60% 50% / 0.1)", border: "1px solid hsl(0 60% 50% / 0.3)", color: "hsl(0 70% 65%)" }}>
                    <Flag className="w-3.5 h-3.5" /> Anti-Cheat Report Karo
                  </button>
                ) : (
                  <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(255 20% 12%)", border: "1px solid hsl(0 60% 50% / 0.3)" }}>
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" style={{ color: "hsl(0 70% 65%)" }} />
                      <p className="font-display text-xs font-bold" style={{ color: "hsl(0 70% 65%)" }}>Anti-Cheat Report</p>
                    </div>
                    {reportSent ? (
                      <p className="text-center text-xs font-body py-2" style={{ color: "hsl(120 60% 60%)" }}>✓ Report bhej di gayi! Admin review karega.</p>
                    ) : (
                      <>
                        <input className="w-full px-3 py-2.5 rounded-xl font-body text-xs outline-none"
                          style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 20%)", color: "hsl(0 0% 95%)" }}
                          placeholder="Cheater ka Free Fire UID" value={reportUid} onChange={e => setReportUid(e.target.value)} />
                        <textarea className="w-full px-3 py-2.5 rounded-xl font-body text-xs outline-none resize-none"
                          style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 20%)", color: "hsl(0 0% 95%)" }}
                          placeholder="Reason likhein (hacking, wall hack, etc.)" rows={3} value={reportReason} onChange={e => setReportReason(e.target.value)} />

                        {/* Proof screenshot upload */}
                        {reportProof ? (
                          <div className="relative rounded-xl overflow-hidden" style={{ border: "1px solid hsl(260 15% 20%)" }}>
                            <img src={reportProof} alt="proof" className="w-full max-h-48 object-contain bg-black/40" />
                            <button onClick={() => setReportProof("")}
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center"
                              style={{ background: "hsl(0 80% 55% / 0.9)", color: "white" }}>
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl cursor-pointer"
                            style={{ background: "hsl(255 15% 14%)", border: "1px dashed hsl(260 15% 25%)", color: "hsl(250 10% 65%)" }}>
                            <ImagePlus className="w-4 h-4" style={{ color: "hsl(0 70% 65%)" }} />
                            <span className="text-[11px] font-body">Proof screenshot upload karo (optional)</span>
                            <input type="file" accept="image/*" className="hidden" onChange={e => handleProofFile(e.target.files?.[0])} />
                          </label>
                        )}

                        <div className="flex gap-2">
                          {/* Bug #18: reset reportSent when manually closing */}
                          <button onClick={() => { setShowReport(false); setReportSent(false); }} className="flex-1 py-2 rounded-xl font-display text-xs"
                            style={{ background: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)" }}>Cancel</button>
                          <button onClick={handleReport} disabled={!reportUid || !reportReason} className="flex-1 py-2 rounded-xl font-display text-xs disabled:opacity-50"
                            style={{ background: "hsl(0 70% 50%)", color: "white" }}>Report Bhejo</button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Fix #3: Join / Status buttons use computedStatus */}
            {computedStatus === "upcoming" && !isRegistered && (
              <button onClick={handleJoin} disabled={joining || isFull}
                className="w-full py-4 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
                style={{ background: isFull ? "hsl(255 15% 15%)" : "linear-gradient(135deg, hsl(270 100% 65%), hsl(200 100% 55%))",
                  color: "white", boxShadow: isFull ? "none" : "0 0 20px hsl(270 100% 65% / 0.4)" }}>
                {joining ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> JOIN HO RAHA...</> : isFull ? "TOURNAMENT BHAR GAYA" : tournament.entry_fee === 0 ? "JOIN KARO • FREE" : `JOIN KARO • C${tournament.entry_fee} COINS`}
              </button>
            )}
            {isRegistered && (
              <div className="w-full py-4 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center gap-2"
                style={{ background: "hsl(120 60% 45% / 0.15)", border: "1px solid hsl(120 60% 45% / 0.3)", color: "hsl(120 60% 60%)" }}>
                <CheckCircle className="w-5 h-5" /> REGISTERED HO GAYE
              </div>
            )}
            {computedStatus === "completed" && !isRegistered && (
              <button
                onClick={() => setActiveTab("results")}
                className="w-full py-4 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                style={{ background: results.length > 0 ? "hsl(40 100% 55% / 0.12)" : "hsl(255 15% 15%)", color: results.length > 0 ? "hsl(40 100% 65%)" : "hsl(250 10% 55%)", border: results.length > 0 ? "1px solid hsl(40 100% 55% / 0.3)" : "none" }}>
                {results.length > 0 ? <><Trophy className="w-5 h-5" /> RESULTS DEKHO</> : "TOURNAMENT KHATAM HO GAYA"}
              </button>
            )}
            {computedStatus === "cancelled" && (
              <div className="w-full py-4 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center"
                style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.3)", color: "hsl(0 80% 70%)" }}>TOURNAMENT CANCEL HO GAYA</div>
            )}
            {computedStatus === "live" && !isRegistered && (
              <div className="w-full py-4 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center"
                style={{ background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }}>TOURNAMENT CHAL RAHA HAI</div>
            )}
            {/* Fix #14: VIEW RESULT button when completed and results exist */}
            {computedStatus === "completed" && results.length > 0 && (
              <button
                onClick={() => setActiveTab("results")}
                className="w-full py-3 rounded-2xl font-display text-sm tracking-widest font-bold flex items-center justify-center gap-2 transition-all active:scale-95"
                style={{ background: "hsl(40 100% 55% / 0.15)", border: "1px solid hsl(40 100% 55% / 0.35)", color: "hsl(40 100% 65%)" }}>
                <Trophy className="w-5 h-5" /> RESULTS DEKHO
              </button>
            )}
          </>
        )}

        {/* ═══════════ PLAYERS TAB ═══════════ */}
        {activeTab === "players" && (
          <div>
            {registrations.length === 0 ? (
              <div className="text-center py-8">
                <Users className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 35%)" }} />
                <p className="text-sm font-body" style={{ color: "hsl(250 10% 50%)" }}>Koi player registered nahi hai abhi</p>
              </div>
            ) : (
              <div className="rounded-xl overflow-hidden" style={{ border: "1px solid hsl(260 15% 18%)" }}>
                {registrations.map((r, i) => (
                  <div key={r.id} className="flex items-center gap-3 px-3 py-2.5"
                    style={{ borderBottom: i < registrations.length - 1 ? "1px solid hsl(260 15% 14%)" : "none", background: "hsl(255 20% 11%)" }}>
                    <span className="font-display text-xs w-6 text-center" style={{ color: "hsl(270 100% 65%)" }}>#{i + 1}</span>
                    <div className="w-8 h-8 rounded-full flex items-center justify-center font-display text-xs font-bold" style={{ background: "hsl(270 100% 65% / 0.2)", color: "hsl(270 100% 65%)" }}>
                      {(r.display_name || "P")[0].toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-display font-bold truncate" style={{ color: "hsl(0 0% 90%)" }}>{r.display_name}</p>
                      <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>UID: {r.ff_uid || "—"}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ═══════════ RESULTS TAB ═══════════ */}
        {activeTab === "results" && (
          <div>
            {results.length === 0 ? (
              <div className="text-center py-12">
                <Trophy className="w-12 h-12 mx-auto mb-3" style={{ color: "hsl(250 10% 30%)" }} />
                <p className="text-sm font-display font-bold mb-1" style={{ color: "hsl(250 10% 55%)" }}>
                  Results Abhi Nahi Aaye
                </p>
                <p className="text-xs font-body" style={{ color: "hsl(250 10% 40%)" }}>
                  Admin match khatam hone ke baad results update karega
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {/* Top 3 Podium — special display */}
                {results.filter(r => r.rank <= 3).length > 0 && (
                  <div className="rounded-2xl p-3 mb-1 relative overflow-hidden"
                    style={{ background: "linear-gradient(135deg, hsl(255 25% 10%), hsl(260 20% 14%))", border: "1px solid hsl(260 20% 20%)" }}>
                    <p className="text-[9px] font-display font-bold tracking-widest text-center mb-3" style={{ color: "hsl(250 10% 50%)" }}>🏆 TOP PLAYERS</p>
                    <div className="flex items-end justify-center gap-2">
                      {/* 2nd place */}
                      {results.find(r => r.rank === 2) && (() => {
                        const r = results.find(r => r.rank === 2)!;
                        return (
                          <div className="flex-1 text-center">
                            <div className="w-10 h-10 rounded-full mx-auto mb-1 flex items-center justify-center font-display font-black text-base"
                              style={{ background: "hsl(250 20% 22%)", border: "2px solid #9ca3af", color: "#9ca3af" }}>
                              {(r.display_name || "P")[0].toUpperCase()}
                            </div>
                            <div className="rounded-t-xl pt-2 pb-1.5 px-1"
                              style={{ background: "hsl(250 20% 18%)", border: "1px solid hsl(250 20% 28% / 0.6)", borderBottom: "none", minHeight: "60px" }}>
                              <p className="text-[9px] font-display font-bold leading-tight truncate" style={{ color: "#9ca3af" }}>2nd</p>
                              <p className="text-[10px] font-display font-bold truncate" style={{ color: "hsl(0 0% 90%)" }}>{r.display_name}</p>
                              <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 50%)" }}>{r.kills}K</p>
                              {r.prize > 0 && <p className="text-[10px] font-display font-bold" style={{ color: "#9ca3af" }}>C{r.prize.toLocaleString()}</p>}
                            </div>
                          </div>
                        );
                      })()}
                      {/* 1st place */}
                      {results.find(r => r.rank === 1) && (() => {
                        const r = results.find(r => r.rank === 1)!;
                        return (
                          <div className="flex-1 text-center">
                            <div className="text-xl text-center mb-0.5">👑</div>
                            <div className="w-12 h-12 rounded-full mx-auto mb-1 flex items-center justify-center font-display font-black text-lg"
                              style={{ background: "hsl(40 100% 30% / 0.5)", border: "2px solid #fbbf24", color: "#fbbf24" }}>
                              {(r.display_name || "P")[0].toUpperCase()}
                            </div>
                            <div className="rounded-t-xl pt-2 pb-1.5 px-1"
                              style={{ background: "hsl(40 100% 15% / 0.4)", border: "1px solid hsl(40 100% 55% / 0.4)", borderBottom: "none", minHeight: "70px" }}>
                              <p className="text-[9px] font-display font-bold leading-tight" style={{ color: "#fbbf24" }}>🥇 1st</p>
                              <p className="text-[11px] font-display font-bold truncate" style={{ color: "#fbbf24" }}>{r.display_name}</p>
                              <p className="text-[9px] font-body" style={{ color: "hsl(40 100% 70%)" }}>{r.kills}K</p>
                              {r.prize > 0 && <p className="text-xs font-display font-black" style={{ color: "#fbbf24" }}>C{r.prize.toLocaleString()}</p>}
                            </div>
                          </div>
                        );
                      })()}
                      {/* 3rd place */}
                      {results.find(r => r.rank === 3) && (() => {
                        const r = results.find(r => r.rank === 3)!;
                        return (
                          <div className="flex-1 text-center">
                            <div className="w-10 h-10 rounded-full mx-auto mb-1 flex items-center justify-center font-display font-black text-base"
                              style={{ background: "hsl(30 70% 22%)", border: "2px solid #d97706", color: "#d97706" }}>
                              {(r.display_name || "P")[0].toUpperCase()}
                            </div>
                            <div className="rounded-t-xl pt-2 pb-1.5 px-1"
                              style={{ background: "hsl(30 70% 15% / 0.4)", border: "1px solid hsl(30 70% 45% / 0.4)", borderBottom: "none", minHeight: "55px" }}>
                              <p className="text-[9px] font-display font-bold leading-tight" style={{ color: "#d97706" }}>3rd</p>
                              <p className="text-[10px] font-display font-bold truncate" style={{ color: "hsl(0 0% 90%)" }}>{r.display_name}</p>
                              <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 50%)" }}>{r.kills}K</p>
                              {r.prize > 0 && <p className="text-[10px] font-display font-bold" style={{ color: "#d97706" }}>C{r.prize.toLocaleString()}</p>}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* Full leaderboard — all ranks */}
                {results.map(r => (
                  <div key={r.id} className="rounded-xl p-3 flex items-center gap-3"
                    style={{
                      background: r.rank === 1 ? "hsl(40 100% 20% / 0.3)" : r.rank === 2 ? "hsl(250 20% 14%)" : r.rank === 3 ? "hsl(30 70% 14% / 0.5)" : "hsl(255 20% 10%)",
                      border: r.rank === 1 ? "1px solid hsl(40 100% 55% / 0.4)" : r.rank === 2 ? "1px solid hsl(250 20% 35% / 0.4)" : r.rank === 3 ? "1px solid hsl(30 100% 45% / 0.35)" : "1px solid hsl(260 15% 18%)"
                    }}>
                    <div className="w-8 h-8 rounded-full flex items-center justify-center font-display text-sm font-bold flex-shrink-0"
                      style={{ background: r.rank <= 3 ? `${RANK_COLORS[r.rank]}22` : "hsl(255 15% 16%)", color: RANK_COLORS[r.rank] || "hsl(250 10% 60%)" }}>
                      {r.rank <= 3 ? <Medal className="w-4 h-4" /> : r.rank}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-display font-bold" style={{ color: r.rank === 1 ? "#fbbf24" : "hsl(0 0% 90%)" }}>{r.display_name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>Kills: {r.kills}</span>
                        {(r.points || 0) > 0 && <span className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>Pts: {r.points}</span>}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      {r.prize > 0
                        ? <p className="font-display text-sm font-bold" style={{ color: r.rank === 1 ? "#fbbf24" : "hsl(270 100% 65%)" }}>C{r.prize.toLocaleString()}</p>
                        : <p className="font-display text-sm font-bold" style={{ color: "hsl(250 10% 40%)" }}>—</p>
                      }
                      <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>#{r.rank}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ═══════════ CHAT TAB ═══════════ */}
        {activeTab === "chat" && (
          <div className="flex flex-col" style={{ minHeight: "55vh" }}>
            {/* Chat disabled notice */}
            {computedStatus === "completed" && (
              <div className="text-center py-4 px-3 rounded-xl mb-3" style={{ background: "hsl(40 100% 55% / 0.08)", border: "1px solid hsl(40 100% 55% / 0.2)" }}>
                <p className="text-xs font-body" style={{ color: "hsl(40 100% 70%)" }}>🏆 Tournament khatam ho gaya — chat band ho gaya hai</p>
              </div>
            )}
            {tournament.chat_enabled === false && computedStatus !== "completed" && (
              <div className="text-center py-4 px-3 rounded-xl mb-3" style={{ background: "hsl(0 80% 55% / 0.1)", border: "1px solid hsl(0 80% 55% / 0.2)" }}>
                <p className="text-xs font-body" style={{ color: "hsl(0 80% 70%)" }}>Is tournament ka chat band hai</p>
              </div>
            )}

            {/* Not joined notice */}
            {!isRegistered && !isAdmin && (
              <div className="text-center py-8">
                <MessageSquare className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 35%)" }} />
                <p className="text-sm font-body" style={{ color: "hsl(250 10% 50%)" }}>Sirf joined players chat dekh sakte hain</p>
              </div>
            )}

            {/* Admin controls */}
            {isAdmin && chatMessages.length > 0 && (
              <div className="flex justify-end mb-2">
                <button onClick={handleClearChat} className="text-[10px] font-display px-3 py-1.5 rounded-full flex items-center gap-1"
                  style={{ background: "hsl(0 80% 55% / 0.15)", color: "hsl(0 80% 70%)" }}>
                  <Trash2 className="w-3 h-3" /> CLEAR ALL
                </button>
              </div>
            )}

            {/* Messages */}
            {(isRegistered || isAdmin) && (
              <div className="flex-1 space-y-2 overflow-y-auto" style={{ maxHeight: "50vh", scrollbarWidth: "none" }}>
                {sortedChat.length === 0 ? (
                  <div className="text-center py-8">
                    <MessageSquare className="w-8 h-8 mx-auto mb-2" style={{ color: "hsl(250 10% 35%)" }} />
                    <p className="text-xs font-body" style={{ color: "hsl(250 10% 50%)" }}>Pehla message bhejo!</p>
                  </div>
                ) : sortedChat.map(m => (
                  <div key={m.id} className="rounded-xl p-2.5" style={{ background: m.pinned ? "hsl(270 100% 65% / 0.1)" : "hsl(255 20% 12%)", border: m.pinned ? "1px solid hsl(270 100% 65% / 0.25)" : "1px solid hsl(260 15% 18%)" }}>
                    <div className="flex items-start gap-2">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center font-display text-[10px] font-bold flex-shrink-0 mt-0.5"
                        style={{ background: "hsl(270 100% 65% / 0.2)", color: "hsl(270 100% 65%)" }}>
                        {(m.display_name || "?")[0].toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-[10px] font-display font-bold" style={{ color: m.user_id === user?.id ? "hsl(200 100% 65%)" : "hsl(270 100% 75%)" }}>{m.display_name}</span>
                          {m.pinned && <span className="text-[9px]" style={{ color: "hsl(270 100% 65%)" }}>📌</span>}
                          <span className="text-[9px] font-body" style={{ color: "hsl(250 10% 40%)" }}>{new Date(m.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
                        </div>
                        <p className="text-xs font-body break-words" style={{ color: "hsl(0 0% 85%)" }}>{m.text}</p>
                      </div>
                      {isAdmin && (
                        <div className="flex gap-1 flex-shrink-0">
                          <button onClick={() => handlePinMsg(m)} className="w-5 h-5 rounded flex items-center justify-center opacity-60 hover:opacity-100"
                            style={{ color: m.pinned ? "hsl(270 100% 65%)" : "hsl(250 10% 50%)" }}>
                            <Pin className="w-3 h-3" />
                          </button>
                          <button onClick={() => handleDeleteMsg(m.id)} className="w-5 h-5 rounded flex items-center justify-center opacity-60 hover:opacity-100" style={{ color: "hsl(0 80% 70%)" }}>
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={chatBottomRef} />
              </div>
            )}

            {/* Input bar */}
            {canChat && (
              <div className="flex gap-2 mt-3 sticky bottom-0 py-1">
                <input
                  className="flex-1 px-3 py-2.5 rounded-xl font-body text-sm outline-none"
                  style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" }}
                  placeholder="Message likhein..." value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  maxLength={200}
                  onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendChat(); } }}
                />
                <button onClick={handleSendChat} disabled={chatSending || !chatInput.trim()}
                  className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 disabled:opacity-50"
                  style={{ background: "hsl(270 100% 65%)", color: "white" }}>
                  {chatSending ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </div>
            )}
          </div>
        )}

      </div>
    </div>

    {/* Game ID Verification Modal */}
    {showGameIdModal && (
      <GameIdVerificationModal
        status={gameIdStatus}
        onClose={() => setShowGameIdModal(false)}
        onSuccess={() => {
          setShowGameIdModal(false);
          showMsg("Game ID verification request bhej di! Admin approve karega. Tab join kar paoge.", true);
        }}
      />
    )}
    </>
  );
};

export default TournamentDetail;
