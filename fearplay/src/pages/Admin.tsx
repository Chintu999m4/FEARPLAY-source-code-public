import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { ArrowLeft, Plus, Edit3, Trash2, Save, X, Users, Trophy, Wallet, BarChart3, Crown, Bell, CheckCircle, XCircle, Flag, Megaphone, Shield, Medal, Search, Ban, Mic, MicOff, MessageSquare, Send, FileText, ShieldCheck, Lock, Copy, ImagePlus, ExternalLink, Gamepad2, ChevronDown, ChevronUp, Image, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { adminApi, tournamentApi, chatApi, reportApi, kycApi, resultsApi, notificationApi, gameIdApi, gameModeApi, type GameMode, type Tournament, type AdminUser, type AdminDepositRequest, type AdminWithdrawalRequest, type VisualSettings, DEFAULT_VISUAL_SETTINGS } from "@/lib/api";
import { bannerApi, type HomeBanner } from "@/lib/ownerApi";
import { supabase } from "@/lib/supabase";
import { normalizeRole, ROLE_LABEL, type Role } from "@/lib/permissions";
import RoleBadge from "@/components/RoleBadge";
import { TournamentVisualGallery, VisualPickerInline } from "@/components/TournamentVisualSystem";
import { TournamentCard, mapImages } from "./Index";
import { assetUrl } from "@/lib/assetUrl";
import { CoinAmt } from "@/components/CoinIcon";

type TMode = "solo"|"duo"|"squad"|"clash_squad"|"lone_wolf";
type TStatus = "upcoming"|"live"|"completed"|"cancelled";
type NotifyTarget = "all"|"user"|"tournament";

const emptyForm = {
  name: "", mode: "squad" as TMode, map: "Bermuda", entry_fee: 10, prize_pool: 0,
  max_slots: 48, scheduled_at: "", room_id: "", room_password: "",
  status: "upcoming" as TStatus, per_kill_prize: 5, chat_enabled: true,
  prize_ranks: Array.from({length: 10}, (_, i) => ({ rank: i + 1, prize: 0 })),
};

const defaultSchedule = () => {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// Convert a stored UTC ISO string to local datetime-local input format
const utcToLocalDT = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// Modes that are CS/team-based (not BR)
const CS_MODES = ["clash_squad", "lone_wolf", "headshot"];

// Runtime completed check — DB status se independent
// Tournament completed maana jaata hai jab start_time + 15 minutes ho jaaye
function isCompleted(t: { status: string; scheduled_at: string; duration_minutes?: number | null }): boolean {
  if (t.status === "cancelled") return false;
  if (t.status === "completed") return true;
  const start = new Date(t.scheduled_at).getTime();
  // User rule: completed = start_time + 15 minutes. DB duration_minutes ignored.
  const COMPLETION_MINUTES = 15;
  return Date.now() >= start + COMPLETION_MINUTES * 60 * 1000;
}

const ic = "w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none";
const icStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

/** Small inline "no permission" badge shown instead of a blocked button. */
function NoPerm({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-display"
      style={{ background: "hsl(255 15% 14%)", color: "hsl(250 10% 40%)", border: "1px solid hsl(260 15% 18%)" }}>
      <Lock className="w-3 h-3" />{label}
    </div>
  );
}

const Admin = () => {
  const navigate = useNavigate();
  const { isAdmin, isOwner, can, signOut, user: me } = useAuth();
  const [tab, setTab] = useState<"dash"|"tourney"|"players"|"wallet"|"lb"|"requests"|"ann"|"br"|"cs"|"kyc"|"reports"|"notify"|"audit"|"gameid"|"modes"|"gallery"|"banner">("dash");
  // ── Game Modes state ──
  const [modes, setModes] = useState<GameMode[]>([]);
  const [modesLoading, setModesLoading] = useState(false);
  const [modesMsg, setModesMsg] = useState("");
  const [modeEditing, setModeEditing] = useState<GameMode | null>(null);
  const [modeForm, setModeForm] = useState({ name: "", label: "", color: "#A855F7", icon_emoji: "🎮", is_active: true, sort_order: 0 });
  const [modeShowForm, setModeShowForm] = useState(false);
  const [rejectModal, setRejectModal] = useState<{ kind: "deposit"|"withdrawal"; id: string; amount: number; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);
  const [markPaidModal, setMarkPaidModal] = useState<{ id: string; amount: number; name: string; upi_id: string; bank_qr_url?: string } | null>(null);
  const [markPaidUtr, setMarkPaidUtr] = useState("");
  const [markPaidProofFile, setMarkPaidProofFile] = useState<File | null>(null);
  const [markPaidProofPreview, setMarkPaidProofPreview] = useState("");
  const [markPaidBusy, setMarkPaidBusy] = useState(false);
  // UPI PAY NOW system — tracks locally which IDs have been initiated
  const [payNowModal, setPayNowModal] = useState<{ id: string; amount: number; name: string; upi_id: string; bank_qr_url?: string } | null>(null);
  const [payNowBusy, setPayNowBusy] = useState(false);
  const [payInitiatedIds, setPayInitiatedIds] = useState<Set<string>>(new Set());
  const [payReturnModal, setPayReturnModal] = useState<{ id: string; amount: number; name: string; upi_id: string } | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{id:string;action:string;target_id:string|null;note:string|null;created_at:string;admin_name:string|null}>>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditFilter, setAuditFilter] = useState("");
  const [auditCat, setAuditCat] = useState<"all"|"wallet"|"tournament"|"user"|"security"|"admin"|"match"|"notification"|"suspicious">("all");
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Tournament | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [showPrizeSection, setShowPrizeSection] = useState(false);
  const [showRoomSection, setShowRoomSection] = useState(false);
  const [formVisualUrl, setFormVisualUrl] = useState<string | null>(null);
  const [formVisualSettings, setFormVisualSettings] = useState<VisualSettings | null>(null);
  const [msg, setMsg] = useState("");

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [players, setPlayers] = useState<AdminUser[]>([]);
  const [depositReqs, setDepositReqs] = useState<AdminDepositRequest[]>([]);
  const [withdrawReqs, setWithdrawReqs] = useState<AdminWithdrawalRequest[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [playerSearch, setPlayerSearch] = useState("");

  const [walletUserId, setWalletUserId] = useState("");
  const [walletAmt, setWalletAmt] = useState(0);
  const [walletAction, setWalletAction] = useState<"deposit"|"withdrawal">("deposit");
  const [walletBalanceType, setWalletBalanceType] = useState<"winning"|"bonus"|"deposit">("deposit");
  const [walletDesc, setWalletDesc] = useState("");

  const [lbUserId, setLbUserId] = useState("");
  const [lbKills, setLbKills] = useState(0);
  const [lbMatchName, setLbMatchName] = useState("");

  // BR Result System state
  const [brTourneyId, setBrTourneyId] = useState("");
  const [brMatchName, setBrMatchName] = useState("");
  const [brPlayers, setBrPlayers] = useState<Array<{user_id:string;display_name:string;ff_uid:string;free_fire_name:string|null;joined_at:string;kills:number}>>([]);
  const [brLoading, setBrLoading] = useState(false);
  const [brSubmitting, setBrSubmitting] = useState(false);
  const [brResults, setBrResults] = useState<Array<{rank:number;display_name:string;ff_uid:string;kills:number;points:number;prize:number}>>([]);
  const [brProofFile, setBrProofFile] = useState<File|null>(null);
  const [brProofPreview, setBrProofPreview] = useState("");
  const [brLocked, setBrLocked] = useState(false);
  const [brResultsVisible, setBrResultsVisible] = useState(false);

  // CS Result System state
  const [csTourneyId, setCsTourneyId] = useState("");
  const [csMatchName, setCsMatchName] = useState("");
  const [csTeamA, setCsTeamA] = useState<Array<{user_id:string;display_name:string;ff_uid:string;kills:number}>>([]);
  const [csTeamB, setCsTeamB] = useState<Array<{user_id:string;display_name:string;ff_uid:string;kills:number}>>([]);
  const [csSearchA, setCsSearchA] = useState("");
  const [csSearchB, setCsSearchB] = useState("");
  // Fix #10: track joined players so CS search only shows tournament participants
  const [csJoinedPlayerIds, setCsJoinedPlayerIds] = useState<Set<string>>(new Set());
  const [csProofFile, setCsProofFile] = useState<File|null>(null);
  const [csProofPreview, setCsProofPreview] = useState("");
  const [csSubmitting, setCsSubmitting] = useState(false);
  const [csLocked, setCsLocked] = useState(false);
  const [csResults, setCsResults] = useState<Array<{team:"A"|"B";display_name:string;ff_uid:string;kills:number;points:number;prize:number}>>([]);
  const [csResultsVisible, setCsResultsVisible] = useState(false);

  const [reports, setReports] = useState<Array<{id:string;reporter_name:string;tournament_id:string;reported_uid:string;reason:string;status:string;created_at:string}>>([]);
  const [kycUsers, setKycUsers] = useState<Array<{id:string;display_name:string;ff_uid:string|null;email:string;bank_first_name?:string|null;bank_last_name?:string|null;bank_upi_id?:string|null;bank_qr_url?:string|null}>>([]);
  const [kycAllUsers, setKycAllUsers] = useState<Array<{id:string;display_name:string;ff_uid:string|null;email:string;kyc_status:string;bank_first_name?:string|null;bank_last_name?:string|null;bank_upi_id?:string|null;bank_qr_url?:string|null}>>([]);
  const [kycSearch, setKycSearch] = useState("");
  const [kycRejectModal, setKycRejectModal] = useState<{id:string;name:string}|null>(null);
  const [kycRejectReason, setKycRejectReason] = useState("");
  const [kycRejectBusy, setKycRejectBusy] = useState(false);
  const [kycQrModal, setKycQrModal] = useState<{name:string;url:string}|null>(null);
  const [annTourneyId, setAnnTourneyId] = useState("");
  const [annMsg, setAnnMsg] = useState("");
  

  const [notifyTarget, setNotifyTarget] = useState<NotifyTarget>("all");
  const [notifyUserId, setNotifyUserId] = useState("");
  const [notifySelectedIds, setNotifySelectedIds] = useState<string[]>([]);
  const [notifyTourneyId, setNotifyTourneyId] = useState("");
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyBody, setNotifyBody] = useState("");
  const [notifySending, setNotifySending] = useState(false);
  const [walletSearch, setWalletSearch] = useState("");
  const [notifySearch, setNotifySearch] = useState("");
  const [lbSearch, setLbSearch] = useState("");
  const [lbTourneyId, setLbTourneyId] = useState("");
  const [lbProofFile, setLbProofFile] = useState<File | null>(null);
  const [lbProofPreview, setLbProofPreview] = useState("");
  const [lbReason, setLbReason] = useState("");

  // Game ID verification state
  const [gameIdVerifReqs, setGameIdVerifReqs] = useState<import("@/lib/api").GameIdVerifRequest[]>([]);
  const [gameIdChangeReqs, setGameIdChangeReqs] = useState<import("@/lib/api").GameIdChangeRequest[]>([]);
  const [gameIdLoading, setGameIdLoading] = useState(false);
  const [gameIdSubTab, setGameIdSubTab] = useState<"verif"|"changes">("verif");
  const [gameIdRejectModal, setGameIdRejectModal] = useState<{ kind: "verif"|"change"; id: string; name: string } | null>(null);
  const [gameIdRejectReason, setGameIdRejectReason] = useState("");
  const [gameIdRejectBusy, setGameIdRejectBusy] = useState(false);
  const [gameIdMsg, setGameIdMsg] = useState("");

  // ── Banner management state ──
  const [adminBanners, setAdminBanners] = useState<HomeBanner[]>([]);
  const [adminBannerLoading, setAdminBannerLoading] = useState(false);
  const [adminBannerMsg, setAdminBannerMsg] = useState("");
  const [adminBannerBusyId, setAdminBannerBusyId] = useState<string | null>(null);
  const [adminBannerTId, setAdminBannerTId] = useState("");
  const [adminBannerImgUrl, setAdminBannerImgUrl] = useState("");
  const [adminBannerPriority, setAdminBannerPriority] = useState(0);
  const [adminBannerShowTimer, setAdminBannerShowTimer] = useState(true);
  const [adminBannerShowEntry, setAdminBannerShowEntry] = useState(true);
  const [adminBannerShowPrize, setAdminBannerShowPrize] = useState(true);
  const [adminBannerShowSlots, setAdminBannerShowSlots] = useState(true);
  const [adminBannerMapScale, setAdminBannerMapScale] = useState(1.0);
  const [adminBannerMapPosX, setAdminBannerMapPosX] = useState(50);
  const [adminBannerMapPosY, setAdminBannerMapPosY] = useState(50);

  const fetchAdminBanners = useCallback(async () => {
    if (!isAdmin) return;
    setAdminBannerLoading(true);
    setAdminBannerMsg("");
    try {
      const bs = await bannerApi.listAll();
      setAdminBanners(bs);
    } catch (e) {
      setAdminBannerMsg((e as Error).message);
    } finally {
      setAdminBannerLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { if (tab === "banner") fetchAdminBanners(); }, [tab, fetchAdminBanners]);

  const fetchAll = useCallback(async () => {
    if (!isAdmin) return;

    /* Each call has its own fallback — one failing API never blanks the whole panel */
    const sortPendingFirst = <T extends { status: string; created_at: string }>(arr: T[]): T[] =>
      [...arr].sort((a, b) => {
        const ap = a.status === "pending" ? 0 : 1;
        const bp = b.status === "pending" ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

    const [tRes, pRes, dRes, wRes, sRes, rRes, kRes, kaRes] = await Promise.all([
      tournamentApi.list().catch(() => ({ tournaments: [] as Tournament[] })),
      adminApi.getUsers().catch(() => ({ users: [] as AdminUser[] })),
      adminApi.getDepositRequests().catch(() => ({ requests: [] as AdminDepositRequest[] })),
      adminApi.getWithdrawalRequests().catch(() => ({ requests: [] as AdminWithdrawalRequest[] })),
      adminApi.getStats().catch(() => ({})),
      reportApi.getReports().catch(() => ({ reports: [] })),
      kycApi.getAllPending().catch(() => ({ users: [] })),
      kycApi.getAllKyc().catch(() => ({ users: [] })),
    ]);

    setTournaments(tRes.tournaments);
    setPlayers(pRes.users);
    setDepositReqs(sortPendingFirst(dRes.requests));
    setWithdrawReqs(sortPendingFirst(wRes.requests));
    setStats(sRes as unknown as Record<string, number>);
    setReports(rRes.reports);
    setKycUsers(kRes.users);
    setKycAllUsers(kaRes.users);
  }, [isAdmin]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const fetchGameIdRequests = useCallback(async () => {
    if (!isAdmin) return;
    setGameIdLoading(true);
    setGameIdMsg("");
    try {
      const [verifResult, changesResult] = await Promise.allSettled([
        gameIdApi.admin.getVerificationRequests(),
        gameIdApi.admin.getChangeRequests(),
      ]);
      if (verifResult.status === "fulfilled") setGameIdVerifReqs(verifResult.value);
      if (changesResult.status === "fulfilled") setGameIdChangeReqs(changesResult.value);
      const errors = [verifResult, changesResult]
        .filter(r => r.status === "rejected")
        .map(r => (r as PromiseRejectedResult).reason?.message)
        .filter((m: string | undefined): m is string => typeof m === "string" && !m.includes("does not exist"));
      if (errors.length > 0) setGameIdMsg(errors.join(" | "));
    } catch (e) {
      setGameIdMsg((e as Error).message);
    } finally {
      setGameIdLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (tab === "gameid") fetchGameIdRequests();
  }, [tab, fetchGameIdRequests]);

  // ── Fetch modes when modes tab is opened ──
  const fetchModes = useCallback(async () => {
    setModesLoading(true);
    setModesMsg("");
    try { setModes(await gameModeApi.listAll()); }
    catch (e) { setModesMsg((e as Error).message); }
    finally { setModesLoading(false); }
  }, []);

  useEffect(() => { if (tab === "modes") fetchModes(); }, [tab, fetchModes]);

  /* Sync payInitiatedIds from DB status on fresh fetch */
  useEffect(() => {
    const initiated = withdrawReqs
      .filter(r => r.status === "payment_initiated")
      .map(r => r.id);
    if (initiated.length > 0) {
      setPayInitiatedIds(prev => {
        const next = new Set(prev);
        initiated.forEach(id => next.add(id));
        return next;
      });
    }
  }, [withdrawReqs]);

  /* Bug #25: Supabase Realtime — admin sees new deposit/withdrawal requests immediately */
  useEffect(() => {
    if (!isAdmin) return;
    const channel = supabase
      .channel("admin-requests-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "deposit_requests" }, () => { fetchAll(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "withdrawal_requests" }, () => { fetchAll(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isAdmin, fetchAll]);

  useEffect(() => { if (!isAdmin) navigate("/"); }, [isAdmin, navigate]);
  if (!isAdmin) return null;

  const showMsg = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3500); };

  /* Bug #24: count directly from loaded arrays (not from stats keys that may be absent) */
  const pendingCount = depositReqs.filter(d => d.status === "pending").length + withdrawReqs.filter(w => w.status === "pending").length;

  const filteredPlayers = useMemo(() => {
    if (!playerSearch.trim()) return players;
    const q = playerSearch.toLowerCase();
    return players.filter(p => p.display_name?.toLowerCase().includes(q) || p.email?.toLowerCase().includes(q) || p.ff_uid?.toLowerCase().includes(q));
  }, [players, playerSearch]);

  // Fix #26: wallet search also matches free_fire_name and UPI ID
  const walletFilteredPlayers = useMemo(() => {
    if (!walletSearch.trim()) return players;
    const q = walletSearch.toLowerCase();
    return players.filter(p =>
      p.display_name?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.ff_uid?.toLowerCase().includes(q) ||
      (p as any).free_fire_name?.toLowerCase().includes(q) ||
      (p as any).bank_upi_id?.toLowerCase().includes(q)
    );
  }, [players, walletSearch]);

  const lbSearchFiltered = useMemo(() => {
    if (!lbSearch.trim()) return [];
    const q = lbSearch.toLowerCase();
    return players.filter(p => p.display_name?.toLowerCase().includes(q) || p.ff_uid?.toLowerCase().includes(q)).slice(0, 8);
  }, [players, lbSearch]);

  const notifySearchFiltered = useMemo(() => {
    if (!notifySearch.trim()) return [];
    const q = notifySearch.toLowerCase();
    return players.filter(p => p.display_name?.toLowerCase().includes(q) || p.email?.toLowerCase().includes(q) || p.ff_uid?.toLowerCase().includes(q)).slice(0, 10);
  }, [players, notifySearch]);

  const prizeRankTotal = form.prize_ranks.reduce((s, r) => s + (r.prize || 0), 0);

  // ── Tournament actions ─────────────────────────────────────────────────────

  const handleSaveTournament = async () => {
    if (editing && !can("tournament.update")) { showMsg("Tournament update karne ki permission nahi hai"); return; }
    if (!editing && !can("tournament.create")) { showMsg("Tournament create karne ki permission nahi hai"); return; }
    if (!form.name || !form.scheduled_at) { showMsg("Name and date required"); return; }
    try {
      const dataToSave = {
        ...form,
        prize_ranks: form.prize_ranks.filter(r => r.prize > 0),
        visual_url: formVisualUrl,
        visual_settings: formVisualSettings,
      } as any;
      if (editing) { await tournamentApi.update(editing.id, dataToSave); showMsg("Tournament updated!"); }
      else { await tournamentApi.create(dataToSave); showMsg("Tournament created!"); }
      setShowForm(false); setEditing(null); setForm({ ...emptyForm });
      setFormVisualUrl(null); setFormVisualSettings(null);
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const handleDelete = async (id: string) => {
    if (!can("tournament.delete")) { showMsg("Tournament delete karne ki permission nahi hai"); return; }
    if (!confirm("Delete this tournament? (Use Cancel instead if players already joined — Delete does NOT refund.)")) return;
    try { await tournamentApi.delete(id); showMsg("Deleted!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const handleCancel = async (t: Tournament) => {
    if (!can("tournament.cancel")) { showMsg("Tournament cancel karne ki permission nahi hai"); return; }
    if (t.status === "completed" || t.status === "cancelled") {
      showMsg(`Tournament already ${t.status}`); return;
    }
    const reason = prompt(`Cancel "${t.name}"?\nAll ${t.filled_slots} player(s) will be auto-refunded C${t.entry_fee} Coins each.\n\nReason (optional):`);
    if (reason === null) return;
    try {
      const res = await tournamentApi.cancel(t.id, reason);
      showMsg(`Tournament cancelled. ${res.refunded_count} player(s) refunded.`);
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const handleEdit = (t: Tournament) => {
    if (!can("tournament.update")) { showMsg("Tournament edit karne ki permission nahi hai"); return; }
    setEditing(t);
    setFormVisualUrl(t.visual_url || null);
    setFormVisualSettings(t.visual_settings || null);
    const ranks = Array.from({length: 10}, (_, i) => {
      const existing = (t.prize_ranks || []).find(r => r.rank === i + 1);
      return { rank: i + 1, prize: existing?.prize || 0 };
    });
    setForm({ name: t.name, mode: t.mode as TMode, map: t.map, entry_fee: t.entry_fee,
      prize_pool: t.prize_pool, max_slots: t.max_slots, scheduled_at: utcToLocalDT(t.scheduled_at),
      room_id: t.room_id || "", room_password: t.room_password || "", status: t.status,
      per_kill_prize: t.per_kill_prize, chat_enabled: t.chat_enabled !== false,
      prize_ranks: ranks });
    // Auto-expand sections if the tournament already has data
    const hasPrizes = (t.prize_ranks || []).some(r => r.prize > 0);
    const hasRoom = !!(t.room_id || t.room_password);
    setShowPrizeSection(hasPrizes);
    setShowRoomSection(hasRoom);
    setShowForm(true);
  };

  const handleToggleChat = async (t: Tournament) => {
    if (!can("tournament.set_chat_enabled")) { showMsg("Chat toggle karne ki permission nahi hai"); return; }
    try {
      await adminApi.setChatEnabled(t.id, !t.chat_enabled);
      showMsg(`Chat ${!t.chat_enabled ? "enabled" : "disabled"}`); await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  // ── Wallet actions ─────────────────────────────────────────────────────────

  const handleWallet = async () => {
    const perm = walletAction === "deposit" ? "wallet.manual_credit" : "wallet.manual_debit";
    if (!can(perm)) { showMsg("Manual wallet adjustment ki permission nahi hai"); return; }
    if (!walletUserId || walletAmt <= 0) { showMsg("Select user and enter amount"); return; }
    // description is optional — admin ka choice
    try {
      await adminApi.manualWalletV2(walletUserId, walletAmt, walletAction, walletDesc.trim() || "Admin manual adjustment", walletAction === "deposit" ? walletBalanceType : "winning");
      const balLabel = walletBalanceType === "bonus" ? "Bonus" : walletBalanceType === "deposit" ? "Deposit" : "Winning";
      const label = walletAction === "deposit"
        ? `Deposited C${walletAmt} Coins to ${balLabel} Balance!`
        : `Withdrawn C${walletAmt} Coins!`;
      showMsg(label);
      setWalletAmt(0); setWalletDesc(""); await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const openMarkPaidModal = (req: AdminWithdrawalRequest) => {
    setMarkPaidModal({ id: req.id, amount: req.amount, name: req.display_name, upi_id: req.upi_id, bank_qr_url: req.bank_qr_url || "" });
    setMarkPaidUtr("");
    setMarkPaidProofFile(null);
    setMarkPaidProofPreview("");
  };

  // ── PAY NOW via UPI deep link ──────────────────────────────────────────────
  const openPayNowModal = (req: AdminWithdrawalRequest) => {
    if (!can("wallet.approve_withdrawal")) { showMsg("Withdrawal approve karne ki permission nahi hai"); return; }
    setPayNowModal({ id: req.id, amount: req.amount, name: req.display_name, upi_id: req.upi_id, bank_qr_url: req.bank_qr_url || "" });
  };

  // Generic UPI (shows OS app chooser on Android)
  const confirmPayNow = async () => {
    if (!payNowModal) return;
    await openUpiApp("upi://pay", payNowModal);
  };

  // Open specific UPI app deep link
  const openUpiApp = async (scheme: string, req: { id: string; amount: number; name: string; upi_id: string; bank_qr_url?: string }) => {
    setPayNowBusy(true);
    try {
      await (adminApi as any).initiateWithdrawalPayment(req.id).catch(() => {});
      setPayInitiatedIds(prev => new Set(prev).add(req.id));
      const upiId = req.upi_id.trim();
      const amt   = req.amount.toFixed(2);
      const pa    = encodeURIComponent(upiId);
      const pn    = encodeURIComponent(req.name);
      const tn    = encodeURIComponent(`FearPlay Withdrawal - ${req.name}`);
      // Build full deep link — different schemes share same query params
      const link  = `${scheme}?pa=${pa}&pn=${pn}&am=${amt}&cu=INR&tn=${tn}`;
      // Store pending context for return confirmation
      const returning = { id: req.id, amount: req.amount, name: req.name, upi_id: req.upi_id };
      setPayNowModal(null);
      await fetchAll();
      // Open UPI app; after admin returns, payReturnModal will prompt confirmation
      window.location.href = link;
      // Small delay then show confirmation (browser comes back after deep link redirect)
      setTimeout(() => setPayReturnModal(returning), 1500);
    } catch (e) {
      showMsg((e as Error).message);
    } finally {
      setPayNowBusy(false);
    }
  };

  const closeMarkPaidModal = () => {
    if (markPaidProofPreview) URL.revokeObjectURL(markPaidProofPreview);
    setMarkPaidModal(null);
    setMarkPaidUtr("");
    setMarkPaidProofFile(null);
    setMarkPaidProofPreview("");
  };

  const handleMarkPaidProofFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return;
    if (markPaidProofPreview) URL.revokeObjectURL(markPaidProofPreview);
    setMarkPaidProofFile(file);
    setMarkPaidProofPreview(URL.createObjectURL(file));
  };

  const submitMarkPaid = async () => {
    if (!markPaidModal) return;
    if (!can("wallet.approve_withdrawal")) { showMsg("Withdrawal approve karne ki permission nahi hai"); return; }
    if (!markPaidUtr.trim()) { showMsg("UTR number required hai"); return; }
    setMarkPaidBusy(true);
    try {
      await (adminApi as any).markWithdrawalPaid(markPaidModal.id, markPaidUtr.trim(), markPaidProofFile || undefined);
      showMsg(`C${markPaidModal.amount} Coins withdrawal marked paid — UTR: ${markPaidUtr.trim()}`);
      closeMarkPaidModal();
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
    finally { setMarkPaidBusy(false); }
  };

  // Points formula: rank-based auto calculation
  const calcPoints = (rank: number): number => {
    if (rank === 1) return 50;
    if (rank === 2) return 40;
    if (rank === 3) return 35;
    if (rank === 4) return 30;
    if (rank === 5) return 25;
    if (rank <= 10) return 20;
    if (rank <= 20) return 15;
    return 10;
  };

  const handleLbUpdate = async () => {
    if (!can("results.update_leaderboard")) { showMsg("Leaderboard update karne ki permission nahi hai"); return; }
    if (!lbUserId) { showMsg("Player select karo"); return; }
    if (!lbTourneyId) { showMsg("Tournament required hai"); return; }
    if (!lbMatchName.trim()) { showMsg("Match name required hai"); return; }
    if (!lbProofFile) { showMsg("Proof screenshot required hai"); return; }
    if (!lbReason.trim()) { showMsg("Reason required hai"); return; }
    try {
      let proofUrl = "";
      try {
        const { data: up, error: upErr } = await supabase.storage.from("admin-proofs")
          .upload(`lb/${Date.now()}_${lbProofFile.name}`, lbProofFile, { upsert: false });
        if (upErr) throw upErr;
        const { data: sd } = await supabase.storage.from("admin-proofs").createSignedUrl(up.path, 60 * 60 * 24 * 30);
        proofUrl = sd?.signedUrl || "";
      } catch { /* proof upload optional */ }

      // Get existing kills in this match to compute rank
      const { data: existingRows } = await supabase.from("match_results")
        .select("kills").eq("tournament_id", lbTourneyId).eq("match_name", lbMatchName.trim());
      const allKills = (existingRows || []).map((r: any) => r.kills as number);
      const rank = allKills.filter(k => k > lbKills).length + 1;
      const autoPoints = calcPoints(rank);
      const tourney = tournaments.find(t => t.id === lbTourneyId);
      const autoPrize = tourney?.prize_ranks?.find((r: any) => r.rank === rank)?.prize || 0;

      // Save to match_results
      await supabase.from("match_results").upsert({
        tournament_id: lbTourneyId,
        match_name: lbMatchName.trim(),
        display_name: players.find(p => p.id === lbUserId)?.display_name || "",
        ff_uid: players.find(p => p.id === lbUserId)?.ff_uid || "",
        rank, kills: lbKills, points: autoPoints, prize: autoPrize,
        proof_url: proofUrl, result_type: "lb",
      });

      // Update global leaderboard
      await adminApi.updateLeaderboard(lbUserId, { total_kills: lbKills, total_wins: rank === 1 ? 1 : 0, total_points: autoPoints, matches_played: 1 });

      const p = players.find(pl => pl.id === lbUserId);
      try {
        await supabase.from("audit_logs").insert({
          action: "leaderboard_update",
          target_id: lbUserId,
          note: `${p?.display_name || lbUserId}: tournament=${tourney?.name || lbTourneyId} match="${lbMatchName.trim()}" kills=${lbKills} rank=${rank} pts=${autoPoints} prize=C${autoPrize}. Reason: ${lbReason.trim()}. Proof: ${proofUrl || "none"}`,
        });
      } catch { /* best-effort */ }
      showMsg(`Stats updated! Rank: #${rank}, Points: ${autoPoints}, Audit log save ho gaya!`);
      setLbProofFile(null); if (lbProofPreview) { URL.revokeObjectURL(lbProofPreview); setLbProofPreview(""); }
      setLbReason(""); setLbSearch(""); setLbUserId(""); setLbKills(0); setLbMatchName("");
    } catch (e) { showMsg((e as Error).message); }
  };

  // BR: Load players who joined the tournament + check existing result + lock
  const loadBrPlayers = async (tourneyId: string) => {
    if (!tourneyId) {
      setBrPlayers([]); setBrLocked(false);
      setBrResults([]); setBrResultsVisible(false);
      return;
    }
    setBrLoading(true);
    try {
      // 1. Load joined players
      const { data, error } = await supabase
        .from("tournament_entries")
        .select("user_id, registered_at, profiles:profiles!tournament_entries_user_id_fkey(display_name, ff_uid, free_fire_name)")
        .eq("tournament_id", tourneyId)
        .order("registered_at", { ascending: true })
        .limit(48);
      if (error) throw new Error(`Players load failed: ${error.message}`);

      setBrPlayers((data || []).map((e: any) => ({
        user_id: e.user_id,
        display_name: e.profiles?.display_name || "Player",
        ff_uid: e.profiles?.ff_uid || "",
        free_fire_name: e.profiles?.free_fire_name || null,
        joined_at: e.registered_at,
        kills: 0,
      })));

      // 2. Check lock
      const { data: lockData } = await supabase.from("result_locks")
        .select("id").eq("tournament_id", tourneyId).maybeSingle();
      setBrLocked(!!lockData);

      // 3. Load existing results if any (show preview)
      const { data: existing } = await supabase.from("match_results")
        .select("rank, display_name, ff_uid, kills, points, prize")
        .eq("tournament_id", tourneyId)
        .eq("result_type", "br")
        .order("rank", { ascending: true })
        .limit(48);
      if (existing && existing.length > 0) {
        setBrResults(existing.map((r: any) => ({
          rank: r.rank, display_name: r.display_name, ff_uid: r.ff_uid || "",
          kills: r.kills, points: r.points, prize: r.prize || 0,
        })));
        setBrResultsVisible(true);
        showMsg(`ℹ️ Pehle se ${existing.length} results exist karte hain — submit karne par overwrite hoga`);
      } else {
        setBrResults([]); setBrResultsVisible(false);
      }
    } catch (e) {
      showMsg(`Error loading players: ${(e as Error).message}`);
      setBrPlayers([]);
    }
    finally { setBrLoading(false); }
  };

  const handleBrSubmit = async () => {
    if (!can("results.save")) { showMsg("Result save karne ki permission nahi hai"); return; }
    if (!brTourneyId) { showMsg("Tournament select karo"); return; }
    if (!brMatchName.trim()) { showMsg("Match name required hai"); return; }
    if (!brProofFile) { showMsg("Match proof screenshot required hai"); return; }
    if (brPlayers.length === 0) { showMsg("Pehle tournament select karo — players load honge"); return; }
    if (brLocked) { showMsg("Yeh tournament result lock ho chuka hai — koi changes nahi ho sakte"); return; }

    // Validate: all players must have kills filled (0 is valid, NaN is not)
    const invalidKills = brPlayers.filter(p => p.kills === null || p.kills === undefined || isNaN(p.kills));
    if (invalidKills.length > 0) { showMsg(`${invalidKills.length} players ke kills fill nahi hain`); return; }

    setBrSubmitting(true);
    try {
      // Sort by kills DESC, tie-break by join_time ASC
      const sorted = [...brPlayers].sort((a, b) => {
        if (b.kills !== a.kills) return b.kills - a.kills;
        return new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime();
      });
      type RankedPlayer = typeof sorted[0] & { rank: number };
      const ranked: RankedPlayer[] = [];
      let curRank = 1;
      for (let i = 0; i < sorted.length; i++) {
        // Tie = same kills AND same join time (exact same time) → same rank
        // Otherwise same kills but different join time → next rank (tie-break)
        const prevKills = i > 0 ? sorted[i-1].kills : -1;
        const prevJoin = i > 0 ? sorted[i-1].joined_at : "";
        const isSameKills = sorted[i].kills === prevKills;
        const isSameJoin = sorted[i].joined_at === prevJoin;
        const isTie = isSameKills && isSameJoin;
        const r = isTie ? ranked[i-1].rank : curRank;
        ranked.push({ ...sorted[i], rank: r });
        if (!isTie) curRank++;
      }

      const tourney = tournaments.find(t => t.id === brTourneyId);
      const prizeRanks = (tourney?.prize_ranks as Array<{rank:number;prize:number}>|undefined) || [];

      // FIX #5 — Proof upload is HARD REQUIRED. If upload fails → block result save.
      // admin-proofs bucket must exist in Supabase Storage (create it if missing).
      const { data: up, error: upErr } = await supabase.storage.from("admin-proofs")
        .upload(`br/${brTourneyId}_${Date.now()}_${brProofFile.name}`, brProofFile, { upsert: false });
      if (upErr || !up) {
        throw new Error(
          `Match proof upload fail ho gaya: ${upErr?.message || "unknown error"}. ` +
          `Supabase Storage mein 'admin-proofs' bucket bana lo (private policy).`
        );
      }
      const { data: sd, error: sdErr } = await supabase.storage.from("admin-proofs")
        .createSignedUrl(up.path, 60 * 60 * 24 * 90); // 90-day signed URL
      if (sdErr || !sd?.signedUrl) {
        throw new Error(`Proof ka signed URL generate nahi ho paya. Bucket policy check karo.`);
      }
      const proofUrl = sd.signedUrl;

      // FIX #6 — Use safe atomic RPC (delete+insert inside one DB transaction).
      // Falls back to direct insert only if RPC does not exist yet.
      const rows = ranked.map((p: RankedPlayer) => ({
        rank: p.rank, display_name: p.display_name, ff_uid: p.ff_uid,
        kills: p.kills, points: calcPoints(p.rank),
        prize: prizeRanks.find(r => r.rank === p.rank)?.prize || 0,
        user_id: p.user_id,
      }));

      const { error: rpcErr } = await supabase.rpc("admin_save_br_results", {
        p_tournament_id: brTourneyId,
        p_match_name: brMatchName.trim(),
        p_results: rows,
        p_proof_url: proofUrl,
      });
      if (rpcErr) {
        // Fallback: RPC may not exist yet — do safe insert-first then delete-old
        if (rpcErr.message?.includes("does not exist") || rpcErr.message?.includes("PGRST")) {
          const fullRows = ranked.map((p: RankedPlayer) => ({
            tournament_id: brTourneyId, match_name: brMatchName.trim(),
            rank: p.rank, display_name: p.display_name, ff_uid: p.ff_uid,
            kills: p.kills, points: calcPoints(p.rank),
            prize: prizeRanks.find(r => r.rank === p.rank)?.prize || 0,
            proof_url: proofUrl, result_type: "br",
          }));
          const { error: insErr } = await supabase.from("match_results").insert(fullRows);
          if (insErr) throw new Error(`Save failed: ${insErr.message}`);
          // Delete old results ONLY after new insert succeeded
          await supabase.from("match_results").delete()
            .eq("tournament_id", brTourneyId).eq("result_type", "br")
            .not("match_name", "eq", brMatchName.trim());
        } else {
          throw new Error(`BR save fail: ${rpcErr.message}`);
        }
      }

      // Update leaderboard for each player (best-effort)
      for (const p of ranked) {
        await Promise.resolve(supabase.rpc("admin_update_leaderboard", {
          p_user: p.user_id, p_kills: p.kills,
          p_wins: p.rank === 1 ? 1 : 0,
          p_points: calcPoints(p.rank), p_matches: 1,
        })).catch(() => {});
      }

      // Audit log (best-effort — RPC already logs if it ran)
      await Promise.resolve(supabase.from("audit_logs").insert({
        action: "br_result_saved",
        target_id: brTourneyId,
        note: `BR Result "${brMatchName.trim()}": ${ranked.length} players. Winner: ${ranked[0]?.display_name} (${ranked[0]?.kills} kills). Proof: ${proofUrl}`,
      })).catch(() => {});

      const resultData = ranked.map(p => ({
        rank: p.rank, display_name: p.display_name, ff_uid: p.ff_uid,
        kills: p.kills, points: calcPoints(p.rank),
        prize: prizeRanks.find(r => r.rank === p.rank)?.prize || 0,
      }));
      setBrResults(resultData);
      setBrResultsVisible(true);
      setBrProofFile(null);
      if (brProofPreview) { URL.revokeObjectURL(brProofPreview); setBrProofPreview(""); }
      showMsg(`✓ BR Results saved! ${ranked.length} players. Winner: ${ranked[0]?.display_name} (${ranked[0]?.kills} kills)`);
    } catch (e) { showMsg((e as Error).message); }
    finally { setBrSubmitting(false); }
  };

  const handleBrLock = async () => {
    if (!brTourneyId) return;
    if (!confirm("Result lock karne ke baad changes nahi ho sakte. Confirm karo?")) return;
    try {
      await Promise.resolve(supabase.from("result_locks").upsert({ tournament_id: brTourneyId, locked_at: new Date().toISOString() }));
      await Promise.resolve(supabase.from("audit_logs").insert({ action: "result_locked", target_id: brTourneyId, note: `BR result locked for tournament ${brTourneyId}` })).catch(() => {});
      setBrLocked(true);
      showMsg("Result lock ho gaya! Ab koi changes nahi ho sakte.");
    } catch (e) { showMsg((e as Error).message); }
  };

  // FIX #4 — CS Player search: includes display_name + ff_uid + free_fire_name (in-game name)
  // Also restricted to players who actually joined the tournament (csJoinedPlayerIds).
  const csSearchFilteredA = useMemo(() => {
    if (!csSearchA.trim()) return [];
    const q = csSearchA.toLowerCase();
    const usedIds = new Set([...csTeamA.map(p=>p.user_id), ...csTeamB.map(p=>p.user_id)]);
    const pool = csJoinedPlayerIds.size > 0 ? players.filter(p => csJoinedPlayerIds.has(p.id)) : players;
    return pool.filter(p =>
      !usedIds.has(p.id) && (
        p.display_name?.toLowerCase().includes(q) ||
        (p.ff_uid||"").toLowerCase().includes(q) ||
        ((p as any).free_fire_name||"").toLowerCase().includes(q)
      )
    ).slice(0, 6);
  }, [csSearchA, players, csTeamA, csTeamB, csJoinedPlayerIds]);

  const csSearchFilteredB = useMemo(() => {
    if (!csSearchB.trim()) return [];
    const q = csSearchB.toLowerCase();
    const usedIds = new Set([...csTeamA.map(p=>p.user_id), ...csTeamB.map(p=>p.user_id)]);
    const pool = csJoinedPlayerIds.size > 0 ? players.filter(p => csJoinedPlayerIds.has(p.id)) : players;
    return pool.filter(p =>
      !usedIds.has(p.id) && (
        p.display_name?.toLowerCase().includes(q) ||
        (p.ff_uid||"").toLowerCase().includes(q) ||
        ((p as any).free_fire_name||"").toLowerCase().includes(q)
      )
    ).slice(0, 6);
  }, [csSearchB, players, csTeamA, csTeamB, csJoinedPlayerIds]);

  const csTeamSize = useMemo(() => {
    const t = tournaments.find(t => t.id === csTourneyId);
    if (!t) return 1;
    if (t.max_slots <= 2) return 1;
    if (t.max_slots <= 4) return 2;
    return 4;
  }, [csTourneyId, tournaments]);

  // Runtime-computed completed tournament lists — never depend on DB status alone
  const brTourneys = useMemo(() =>
    tournaments.filter(t => isCompleted(t) && !CS_MODES.includes(t.mode)),
    [tournaments]
  );
  const csTourneys = useMemo(() =>
    tournaments.filter(t => isCompleted(t) && CS_MODES.includes(t.mode)),
    [tournaments]
  );

  // CS: Load tournament, check lock, check existing result, Fix #10: load joined player IDs
  const loadCsTournament = async (tourneyId: string) => {
    setCsTourneyId(tourneyId);
    setCsTeamA([]); setCsTeamB([]);
    setCsSearchA(""); setCsSearchB("");
    setCsLocked(false); setCsResults([]); setCsResultsVisible(false);
    setCsJoinedPlayerIds(new Set());
    if (!tourneyId) return;
    try {
      const [lockRes, existingRes, entriesRes] = await Promise.all([
        supabase.from("result_locks").select("id").eq("tournament_id", tourneyId).maybeSingle(),
        supabase.from("match_results")
          .select("team, display_name, ff_uid, kills, points, prize")
          .eq("tournament_id", tourneyId).eq("result_type", "cs")
          .order("rank", { ascending: true }).limit(20),
        // Fix #10: fetch actual joined players for this CS tournament
        supabase.from("tournament_entries").select("user_id").eq("tournament_id", tourneyId),
      ]);
      setCsLocked(!!lockRes.data);
      const entries = entriesRes.data || [];
      if (entries.length > 0) {
        setCsJoinedPlayerIds(new Set(entries.map((e: any) => e.user_id)));
      }
      const existing = existingRes.data;
      if (existing && existing.length > 0) {
        setCsResults(existing.map((r: any) => ({
          team: r.team === "winner" ? "A" : "B",
          display_name: r.display_name, ff_uid: r.ff_uid || "",
          kills: r.kills, points: r.points, prize: r.prize || 0,
        })));
        setCsResultsVisible(true);
        showMsg(`ℹ️ Pehle se CS result exist karta hai — overwrite hoga`);
      }
    } catch { /* best-effort */ }
  };

  const handleCsLock = async () => {
    if (!csTourneyId) return;
    if (!confirm("CS Result lock karne ke baad changes nahi ho sakte. Confirm karo?")) return;
    try {
      await Promise.resolve(supabase.from("result_locks").upsert({ tournament_id: csTourneyId, locked_at: new Date().toISOString() }));
      await Promise.resolve(supabase.from("audit_logs").insert({ action: "result_locked", target_id: csTourneyId, note: `CS result locked for tournament ${csTourneyId}` })).catch(() => {});
      setCsLocked(true);
      showMsg("CS Result lock ho gaya! Ab koi changes nahi ho sakte.");
    } catch (e) { showMsg((e as Error).message); }
  };

  const handleCsSubmit = async () => {
    if (!can("results.save")) { showMsg("Permission nahi hai"); return; }
    if (!csTourneyId) { showMsg("Tournament select karo"); return; }
    if (!csMatchName.trim()) { showMsg("Match name required hai"); return; }
    if (!csProofFile) { showMsg("Match proof required hai"); return; }
    if (csLocked) { showMsg("Yeh tournament result lock ho chuka hai"); return; }
    if (csTeamA.length === 0 || csTeamB.length === 0) { showMsg("Dono teams mein players chahiye"); return; }
    // Validate kills
    const allPlayers = [...csTeamA, ...csTeamB];
    const invalidKills = allPlayers.filter(p => isNaN(p.kills));
    if (invalidKills.length > 0) { showMsg("Sabhi players ke kills fill karo"); return; }

    const teamAKills = csTeamA.reduce((s, p) => s + p.kills, 0);
    const teamBKills = csTeamB.reduce((s, p) => s + p.kills, 0);
    const winner = teamAKills > teamBKills ? "A" : teamBKills > teamAKills ? "B" : "draw";
    setCsSubmitting(true);
    try {
      // FIX #5 — CS Proof upload is HARD REQUIRED. Fail loudly if upload fails.
      const { data: up, error: upErr } = await supabase.storage.from("admin-proofs")
        .upload(`cs/${csTourneyId}_${Date.now()}_${csProofFile.name}`, csProofFile, { upsert: false });
      if (upErr || !up) {
        throw new Error(
          `Match proof upload fail ho gaya: ${upErr?.message || "unknown error"}. ` +
          `Supabase Storage mein 'admin-proofs' bucket bana lo (private policy).`
        );
      }
      const { data: sd, error: sdErr } = await supabase.storage.from("admin-proofs")
        .createSignedUrl(up.path, 60 * 60 * 24 * 90);
      if (sdErr || !sd?.signedUrl) {
        throw new Error(`CS proof ka signed URL generate nahi ho paya. Bucket policy check karo.`);
      }
      const proofUrl = sd.signedUrl;

      const winnerTeam = winner === "A" ? csTeamA : (winner === "B" ? csTeamB : csTeamA);
      const loserTeam  = winner === "A" ? csTeamB : (winner === "B" ? csTeamA : csTeamB);
      const tourney = tournaments.find(t => t.id === csTourneyId);
      const prizeRanks = (tourney?.prize_ranks as Array<{rank:number;prize:number}>|undefined) || [];

      // FIX #6 — Safe atomic CS result save via RPC (delete+insert in one transaction).
      const rpcRows = [
        ...winnerTeam.map((p, i) => ({
          rank: i + 1, display_name: p.display_name, ff_uid: p.ff_uid,
          kills: p.kills, points: winner !== "draw" ? 50 : 25,
          prize: i === 0 && winner !== "draw" ? (prizeRanks[0]?.prize || 0) : 0,
          team: "winner", user_id: p.user_id,
        })),
        ...loserTeam.map((p, i) => ({
          rank: winnerTeam.length + i + 1, display_name: p.display_name, ff_uid: p.ff_uid,
          kills: p.kills, points: winner !== "draw" ? 10 : 25, prize: 0,
          team: "loser", user_id: p.user_id,
        })),
      ];

      const { error: rpcErr } = await supabase.rpc("admin_save_cs_results", {
        p_tournament_id: csTourneyId,
        p_match_name: csMatchName.trim(),
        p_results: rpcRows,
        p_proof_url: proofUrl,
        p_winner_team: winner.toUpperCase(),
      });
      if (rpcErr) {
        if (rpcErr.message?.includes("does not exist") || rpcErr.message?.includes("PGRST")) {
          // Fallback: insert-first then delete-old (safe order)
          const fullRows = [
            ...winnerTeam.map((p, i) => ({
              tournament_id: csTourneyId, match_name: csMatchName.trim(),
              rank: i + 1, display_name: p.display_name, ff_uid: p.ff_uid,
              kills: p.kills, points: winner !== "draw" ? 50 : 25,
              prize: i === 0 && winner !== "draw" ? (prizeRanks[0]?.prize || 0) : 0,
              proof_url: proofUrl, result_type: "cs", team: "winner",
            })),
            ...loserTeam.map((p, i) => ({
              tournament_id: csTourneyId, match_name: csMatchName.trim(),
              rank: winnerTeam.length + i + 1, display_name: p.display_name, ff_uid: p.ff_uid,
              kills: p.kills, points: winner !== "draw" ? 10 : 25, prize: 0,
              proof_url: proofUrl, result_type: "cs", team: "loser",
            })),
          ];
          const { error: insErr } = await supabase.from("match_results").insert(fullRows);
          if (insErr) throw new Error(`Save failed: ${insErr.message}`);
          await supabase.from("match_results").delete()
            .eq("tournament_id", csTourneyId).eq("result_type", "cs")
            .not("match_name", "eq", csMatchName.trim());
        } else {
          throw new Error(`CS save fail: ${rpcErr.message}`);
        }
      }

      for (const p of winnerTeam) {
        await Promise.resolve(supabase.rpc("admin_update_leaderboard", { p_user: p.user_id, p_kills: p.kills, p_wins: winner !== "draw" ? 1 : 0, p_points: winner !== "draw" ? 50 : 25, p_matches: 1 })).catch(() => {});
      }
      for (const p of loserTeam) {
        await Promise.resolve(supabase.rpc("admin_update_leaderboard", { p_user: p.user_id, p_kills: p.kills, p_wins: 0, p_points: winner !== "draw" ? 10 : 25, p_matches: 1 })).catch(() => {});
      }

      await Promise.resolve(supabase.from("audit_logs").insert({
        action: "cs_result_saved", target_id: csTourneyId,
        note: `CS Result "${csMatchName.trim()}": TeamA ${teamAKills}K vs TeamB ${teamBKills}K. Winner: Team${winner.toUpperCase()}. Proof: ${proofUrl}`,
      })).catch(() => {});

      // Store results for View Result section
      const resultData: Array<{team:"A"|"B";display_name:string;ff_uid:string;kills:number;points:number;prize:number}> = [
        ...winnerTeam.map(p => ({ team: "A" as "A"|"B", display_name: p.display_name, ff_uid: p.ff_uid, kills: p.kills, points: winner !== "draw" ? 50 : 25, prize: 0 })),
        ...loserTeam.map(p => ({ team: "B" as "A"|"B", display_name: p.display_name, ff_uid: p.ff_uid, kills: p.kills, points: winner !== "draw" ? 10 : 25, prize: 0 })),
      ];
      setCsResults(resultData);
      setCsResultsVisible(true);
      showMsg(`✓ CS Result saved! Winner: Team ${winner.toUpperCase()} (${winner === "A" ? teamAKills : teamBKills} kills)`);
      setCsProofFile(null);
      if (csProofPreview) { URL.revokeObjectURL(csProofPreview); setCsProofPreview(""); }
    } catch (e) { showMsg((e as Error).message); }
    finally { setCsSubmitting(false); }
  };

  const approveDeposit = async (id: string) => {
    if (!can("wallet.approve_deposit")) { showMsg("Deposit approve karne ki permission nahi hai"); return; }
    try { await adminApi.approveDeposit(id); showMsg("Deposit approved!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const approveWithdrawal = async (id: string) => {
    if (!can("wallet.approve_withdrawal")) { showMsg("Withdrawal approve karne ki permission nahi hai"); return; }
    try { await adminApi.approveWithdrawal(id); showMsg("Withdrawal approved!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const openRejectModal = (kind: "deposit"|"withdrawal", id: string, amount: number, name: string) => {
    const perm = kind === "deposit" ? "wallet.reject_deposit" : "wallet.reject_withdrawal";
    if (!can(perm)) { showMsg(`${kind === "deposit" ? "Deposit" : "Withdrawal"} reject karne ki permission nahi hai`); return; }
    setRejectReason(""); setRejectModal({ kind, id, amount, name });
  };

  const submitReject = async () => {
    if (!rejectModal) return;
    const reason = rejectReason.trim();
    if (reason.length < 5) { showMsg("Reason kam se kam 5 character ka ho"); return; }
    setRejectBusy(true);
    try {
      if (rejectModal.kind === "deposit") await (adminApi as any).rejectDepositWithReason(rejectModal.id, reason);
      else await (adminApi as any).rejectWithdrawalWithReason(rejectModal.id, reason);
      showMsg(`${rejectModal.kind === "deposit" ? "Deposit" : "Withdrawal"} rejected & user notified.`);
      setRejectModal(null); setRejectReason("");
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
    finally { setRejectBusy(false); }
  };

  // ── Audit ──────────────────────────────────────────────────────────────────

  const fetchAuditLogs = useCallback(async () => {
    if (!can("audit.view")) { showMsg("Audit log dekhne ki permission nahi hai"); return; }
    setAuditLoading(true);
    try { const res = await (adminApi as any).getAuditLogs(200); setAuditLogs(res.logs || []); }
    catch (e) { showMsg((e as Error).message); }
    finally { setAuditLoading(false); }
  }, [can]);
  useEffect(() => { if (tab === "audit") fetchAuditLogs(); }, [tab, fetchAuditLogs]);

  // ── Reset scroll to top when switching tabs ─────────────────────────────────
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [tab]);

  // ── Periodic refresh: dashboard (30s) and audit (30s) ──────────────────────
  useEffect(() => {
    if (tab !== "dash") return;
    const interval = setInterval(() => fetchAll(), 30_000);
    return () => clearInterval(interval);
  }, [tab, fetchAll]);

  useEffect(() => {
    if (tab !== "audit") return;
    const interval = setInterval(() => fetchAuditLogs(), 30_000);
    return () => clearInterval(interval);
  }, [tab, fetchAuditLogs]);

  // ── Moderation ─────────────────────────────────────────────────────────────

  const handleBan = async (p: AdminUser) => {
    const perm = p.is_banned ? "user.unban" : "user.ban";
    if (!can(perm)) { showMsg(`${p.is_banned ? "Unban" : "Ban"} karne ki permission nahi hai`); return; }
    try {
      if (p.is_banned) { await adminApi.unbanUser(p.id); showMsg(`${p.display_name} unbanned.`); }
      else { await adminApi.banUser(p.id); showMsg(`${p.display_name} banned.`); }
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const handleMute = async (p: AdminUser) => {
    const perm = p.is_muted ? "user.unmute" : "user.mute";
    if (!can(perm)) { showMsg(`${p.is_muted ? "Unmute" : "Mute"} karne ki permission nahi hai`); return; }
    try {
      if (p.is_muted) { await adminApi.unmuteUser(p.id); showMsg(`${p.display_name} unmuted.`); }
      else { await adminApi.muteUser(p.id); showMsg(`${p.display_name} muted.`); }
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const handlePostAnnouncement = async () => {
    if (!can("announcement.post")) { showMsg("Announcement post karne ki permission nahi hai"); return; }
    if (!annTourneyId || !annMsg.trim()) { showMsg("Tournament aur message dono chahiye"); return; }
    try { await chatApi.postAnnouncement(annTourneyId, annMsg); showMsg("Announcement bhej di!"); setAnnMsg(""); }
    catch (e) { showMsg((e as Error).message); }
  };

  

  const handleKycApprove = async (uid: string) => {
    if (!can("kyc.verify")) { showMsg("KYC approve karne ki permission nahi hai"); return; }
    try { await kycApi.adminApprove(uid); showMsg("KYC approved!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const handleKycReject = async (uid: string) => {
    if (!can("kyc.reject")) { showMsg("KYC reject karne ki permission nahi hai"); return; }
    const u = kycUsers.find(x => x.id === uid);
    if (u) { setKycRejectModal({ id: uid, name: u.display_name }); setKycRejectReason(""); }
  };

  const confirmKycReject = async () => {
    if (!kycRejectModal) return;
    setKycRejectBusy(true);
    try {
      await (kycApi as any).adminRejectWithReason(kycRejectModal.id, kycRejectReason);
      showMsg("KYC rejected.");
      setKycRejectModal(null);
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
    finally { setKycRejectBusy(false); }
  };

  const handleReportUpdate = async (id: string, status: "reviewed"|"dismissed") => {
    if (!can("report.review")) { showMsg("Report update karne ki permission nahi hai"); return; }
    try { await reportApi.updateReport(id, status); showMsg("Report updated!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const toggleNotifySelected = (uid: string) => {
    setNotifySelectedIds(prev => prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]);
  };

  const handleSendNotification = async () => {
    if (!can("notification.broadcast")) { showMsg("Notification bhejne ki permission nahi hai"); return; }
    if (!notifyTitle.trim() || !notifyBody.trim()) { showMsg("Title aur message dono chahiye"); return; }
    setNotifySending(true);
    try {
      if (notifyTarget === "all") {
        await (adminApi as any).broadcast(notifyTitle, notifyBody); showMsg("Broadcast sent to all users!");
      } else if (notifyTarget === "user") {
        if (notifySelectedIds.length > 0) {
          await adminApi.sendNotificationToSelected(notifySelectedIds, notifyTitle, notifyBody);
          showMsg(`${notifySelectedIds.length} selected players ko notification bheji!`);
          setNotifySelectedIds([]);
        } else if (notifyUserId) {
          await (adminApi as any).notifyUser(notifyUserId, notifyTitle, notifyBody); showMsg("User ko notification bheji!");
        } else { showMsg("User select karo"); setNotifySending(false); return; }
      } else {
        if (!notifyTourneyId) { showMsg("Tournament select karo"); setNotifySending(false); return; }
        await notificationApi.sendToTournamentPlayers(notifyTourneyId, notifyTitle, notifyBody); showMsg("Tournament players ko notification bheji!");
      }
      setNotifyTitle(""); setNotifyBody("");
    } catch (e) { showMsg((e as Error).message); }
    finally { setNotifySending(false); }
  };

  /* Bug #22: "paid" status now shows green (same as approved) */
  const statusBadge = (s: string) => {
    const c: Record<string, {bg:string;color:string}> = {
      pending:            {bg:"hsl(40 100% 55% / 0.15)",  color:"hsl(40 100% 65%)"},
      payment_initiated:  {bg:"hsl(200 100% 55% / 0.15)", color:"hsl(200 100% 70%)"},
      approved:           {bg:"hsl(120 60% 45% / 0.15)",  color:"hsl(120 60% 60%)"},
      paid:               {bg:"hsl(120 60% 45% / 0.15)",  color:"hsl(120 60% 60%)"},
      rejected:           {bg:"hsl(0 80% 55% / 0.15)",    color:"hsl(0 80% 70%)"}
    };
    const cc = c[s] || c.pending;
    const label = s === "paid" ? "PAID ✓" : s === "payment_initiated" ? "⚡ INITIATED" : s.toUpperCase();
    return <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{background:cc.bg,color:cc.color}}>{label}</span>;
  };

  const tabs = [
    { id: "dash",    label: "DASH",    icon: BarChart3 },
    { id: "tourney", label: "TOURNEY", icon: Trophy },
    { id: "players", label: "PLAYERS", icon: Users },
    { id: "wallet",  label: "WALLET",  icon: Wallet },
    { id: "lb",      label: "LB",      icon: Crown },
    { id: "requests",label: pendingCount > 0 ? `REQ(${pendingCount})` : "REQ", icon: Bell },
    { id: "ann",     label: "ANN",     icon: Megaphone },
    { id: "br",      label: "BR RESULT", icon: Medal },
    { id: "cs",      label: "CS RESULT", icon: Trophy },
    { id: "kyc",     label: kycUsers.length > 0 ? `KYC(${kycUsers.length})` : "KYC", icon: Shield },
    { id: "reports", label: reports.filter(r=>r.status==="pending").length > 0 ? `RPT(${reports.filter(r=>r.status==="pending").length})` : "RPT", icon: Flag },
    { id: "notify",  label: "NOTIFY",  icon: Send },
    { id: "audit",   label: "AUDIT",   icon: FileText },
    { id: "gameid",  label: "GAME ID", icon: ShieldCheck },
    { id: "modes",   label: "MODES",   icon: Gamepad2 },
    { id: "gallery", label: "GALLERY", icon: Image },
    { id: "banner",  label: "BANNERS",  icon: ImagePlus },
  ] as const;

  return (
    <div className="app-screen">
      <header className="flex items-center gap-3 px-4 py-3 glass border-b sticky top-0 z-40" style={{borderColor:"hsl(260 15% 18% / 0.3)"}}>
        <button onClick={() => navigate("/")} className="w-8 h-8 rounded-full flex items-center justify-center" style={{background:"hsl(255 15% 15%)"}}>
          <ArrowLeft className="w-4 h-4" style={{color:"hsl(0 0% 95%)"}} />
        </button>
        <div className="flex-1">
          <h1 className="font-display text-sm font-bold tracking-wider" style={{color:"hsl(0 0% 95%)"}}>ADMIN PANEL</h1>
          <p className="text-[9px] font-body" style={{color:"hsl(250 10% 50%)"}}>
            {isOwner ? "Owner (Full Access)" : "Admin"}
          </p>
        </div>
        {pendingCount > 0 && (
          <button onClick={() => setTab("requests")} className="relative w-8 h-8 rounded-full flex items-center justify-center" style={{background:"hsl(0 80% 55% / 0.15)"}}>
            <Bell className="w-4 h-4" style={{color:"hsl(0 80% 70%)"}} />
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center" style={{background:"hsl(0 80% 55%)",color:"white"}}>{pendingCount}</span>
          </button>
        )}
        <button onClick={() => { signOut(); navigate("/login"); }} className="text-xs font-display px-3 py-1.5 rounded-full" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)"}}>LOGOUT</button>
      </header>

      {msg && (
        <div className="mx-4 mt-2 px-4 py-2 rounded-xl text-sm font-body text-center" style={{background:"hsl(270 100% 65% / 0.15)",border:"1px solid hsl(270 100% 65% / 0.3)",color:"hsl(270 100% 80%)"}}>
          {msg}
        </div>
      )}

      <div className="flex gap-1 px-4 py-2 overflow-x-auto" style={{scrollbarWidth:"none"}}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className="flex items-center gap-1 px-3 py-2 rounded-xl font-display text-[10px] tracking-wider whitespace-nowrap transition-all relative"
            style={tab === t.id ? {background:"hsl(270 100% 72%)",color:"white",boxShadow:"0 0 12px hsl(270 100% 72% / 0.45)"} : {background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>
            <t.icon className="w-3 h-3" /> {t.label}
            {t.id === "requests" && pendingCount > 0 && tab !== "requests" && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center" style={{background:"hsl(0 80% 55%)",color:"white"}}>{pendingCount}</span>
            )}
          </button>
        ))}
      </div>

      <div ref={contentRef} className="screen-content px-4">

        {/* ── DASHBOARD ─────────────────────────────────────── */}
        {tab === "dash" && (
          <div className="pt-2 grid grid-cols-2 gap-3 pb-4">
            {[
              { label: "Total Players",    val: stats.total_players || 0,        color: "hsl(270 100% 65%)" },
              { label: "Online Now",       val: stats.online_players || 0,        color: "hsl(120 60% 55%)" },
              { label: "Active Today",     val: stats.active_today || 0,          color: "hsl(200 100% 55%)" },
              { label: "Registrations",    val: stats.total_registrations || 0,   color: "hsl(40 100% 55%)" },
              { label: "Live Now",         val: stats.live_tournaments || 0,      color: "#ef4444" },
              { label: "Upcoming",         val: stats.upcoming_tournaments || 0,  color: "hsl(200 100% 55%)" },
              { label: "Tournaments",      val: stats.total_tournaments || 0,     color: "hsl(270 100% 65%)" },
              { label: "Prize Pool",       val: `C${(stats.total_prize || 0).toLocaleString()}`, color: "hsl(40 100% 55%)" },
              { label: "Pending Req",      val: pendingCount, color: pendingCount > 0 ? "hsl(0 80% 55%)" : "hsl(250 10% 55%)" },
            ].map(s => (
              <div key={s.label} className="glass-card p-4 text-center">
                <p className="font-display text-2xl font-bold" style={{color:s.color}}>{s.val}</p>
                <p className="text-[10px] font-body mt-0.5" style={{color:"hsl(250 10% 55%)"}}>{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* ── TOURNAMENT ─────────────────────────────────────── */}
        {tab === "tourney" && (
          <div className="pt-2 space-y-3 pb-4">
            {can("tournament.create") ? (
              <button onClick={() => { setShowForm(true); setEditing(null); setForm({...emptyForm, scheduled_at: defaultSchedule()}); }}
                className="w-full py-3 rounded-xl font-display text-xs tracking-wider flex items-center justify-center gap-2" style={{background:"hsl(270 100% 65%)",color:"white"}}>
                <Plus className="w-4 h-4" /> CREATE TOURNAMENT
              </button>
            ) : (
              <NoPerm label="CREATE TOURNAMENT — permission nahi hai" />
            )}

            {showForm && (
              <div className="glass-card p-3 space-y-2">
                {/* Header */}
                <div className="flex items-center justify-between pb-1">
                  <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{editing ? "✏️ EDIT TOURNAMENT" : "➕ NEW TOURNAMENT"}</p>
                  <button onClick={() => { setShowForm(false); setEditing(null); setShowPrizeSection(false); setShowRoomSection(false); setFormVisualUrl(null); setFormVisualSettings(null); }}>
                    <X className="w-4 h-4" style={{color:"hsl(250 10% 55%)"}} />
                  </button>
                </div>

                {/* Name */}
                <input className={ic} style={{...icStyle, padding:"8px 12px"}} placeholder="Tournament Name" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} />

                {/* Mode + Map */}
                <div className="grid grid-cols-2 gap-2">
                  <select className={ic} style={{...icStyle, padding:"8px 12px"}} value={form.mode} onChange={e => setForm(p => ({...p, mode: e.target.value as TMode}))}>
                      <option value="solo">solo</option>
                    <option value="duo">duo</option>
                    <option value="squad">squad</option>
                    <option value="clash_squad">clash_squad</option>
                    <option value="lone_wolf">lone_wolf</option>
                    {modes.length > 0 && (
                      <>
                        <option disabled>── Custom Modes ──</option>
                        {modes.map(m => <option key={m.id} value={m.name}>{m.label}</option>)}
                      </>
                    )}
                  </select>
                  <select className={ic} style={{...icStyle, padding:"8px 12px"}} value={form.map} onChange={e => setForm(p => ({...p, map: e.target.value}))}>
                    {["Bermuda","Kalahari","Purgatory","Alpine","Nexterra"].map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>

                {/* Entry Fee + Prize Pool */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-body mb-0.5 block" style={{color:"hsl(250 10% 55%)"}}>Entry Fee (Coins)</label>
                    <input type="number" className={ic} style={{...icStyle, padding:"7px 12px"}} value={form.entry_fee} onChange={e => setForm(p => ({...p, entry_fee: +e.target.value}))} />
                  </div>
                  <div>
                    <label className="text-[10px] font-body mb-0.5 block" style={{color:"hsl(250 10% 55%)"}}>Prize Pool (Coins)</label>
                    <input type="number" className={ic} style={{...icStyle, padding:"7px 12px"}} value={prizeRankTotal > 0 ? prizeRankTotal : form.prize_pool}
                      onChange={e => setForm(p => ({...p, prize_pool: +e.target.value}))}
                      disabled={prizeRankTotal > 0} placeholder={prizeRankTotal > 0 ? "Auto" : "0 = auto"} />
                  </div>
                </div>
                {prizeRankTotal > 0 && <p className="text-[10px] font-body" style={{color:"hsl(120 60% 55%)"}}>✓ Pool auto-set: C{prizeRankTotal.toLocaleString()} Coins (rank prizes se)</p>}

                {/* Slots + Per Kill */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-body mb-0.5 block" style={{color:"hsl(250 10% 55%)"}}>Max Slots</label>
                    <input type="number" className={ic} style={{...icStyle, padding:"7px 12px"}} value={form.max_slots} onChange={e => setForm(p => ({...p, max_slots: +e.target.value}))} />
                  </div>
                  <div>
                    <label className="text-[10px] font-body mb-0.5 block" style={{color:"hsl(250 10% 55%)"}}>Per Kill (Coins)</label>
                    <input type="number" className={ic} style={{...icStyle, padding:"7px 12px"}} value={form.per_kill_prize} onChange={e => setForm(p => ({...p, per_kill_prize: +e.target.value}))} />
                  </div>
                </div>

                {/* Schedule + Status in one row */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-body mb-0.5 block" style={{color:"hsl(250 10% 55%)"}}>Scheduled At</label>
                    <input type="datetime-local" className={ic} style={{...icStyle, padding:"7px 12px"}} value={form.scheduled_at} onChange={e => setForm(p => ({...p, scheduled_at: e.target.value}))} />
                  </div>
                  <div>
                    <label className="text-[10px] font-body mb-0.5 block" style={{color:"hsl(250 10% 55%)"}}>Status</label>
                    <select className={ic} style={{...icStyle, padding:"7px 12px"}} value={form.status} onChange={e => setForm(p => ({...p, status: e.target.value as TStatus}))}>
                      {["upcoming","live","completed","cancelled"].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>

                {/* ── Collapsible: Prize per Rank ── */}
                <div className="rounded-xl overflow-hidden" style={{border:"1px solid hsl(260 15% 20%)"}}>
                  <button type="button" onClick={() => setShowPrizeSection(p => !p)}
                    className="w-full flex items-center justify-between px-3 py-2"
                    style={{background:"hsl(255 15% 14%)"}}>
                    <div className="flex items-center gap-1.5">
                      <Trophy className="w-3 h-3" style={{color:"hsl(40 100% 65%)"}} />
                      <span className="font-display text-[10px] font-bold tracking-wide" style={{color:"hsl(0 0% 90%)"}}>PRIZE PER RANK</span>
                      {prizeRankTotal > 0 && (
                        <span className="text-[9px] font-body px-1.5 py-0.5 rounded-full" style={{background:"hsl(40 100% 65% / 0.15)",color:"hsl(40 100% 65%)"}}>C{prizeRankTotal.toLocaleString()}</span>
                      )}
                    </div>
                    {showPrizeSection ? <ChevronUp className="w-3.5 h-3.5" style={{color:"hsl(250 10% 55%)"}} /> : <ChevronDown className="w-3.5 h-3.5" style={{color:"hsl(250 10% 55%)"}} />}
                  </button>
                  {showPrizeSection && (
                    <div className="px-3 pb-3 pt-2 grid grid-cols-2 gap-1.5" style={{background:"hsl(255 15% 11%)"}}>
                      {form.prize_ranks.map((r, i) => (
                        <div key={r.rank} className="flex items-center gap-1.5">
                          <span className="text-[10px] font-body w-6 text-right flex-shrink-0" style={{color:"hsl(250 10% 50%)"}}>#{r.rank}</span>
                          <input type="number" min="0" className={ic} style={{...icStyle,fontSize:"11px",padding:"5px 8px"}} value={r.prize || ""}
                            onChange={e => { const v=+e.target.value; setForm(p => ({...p, prize_ranks: p.prize_ranks.map((rr,j) => j===i ? {...rr,prize:v} : rr)})); }}
                            placeholder="0" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── Collapsible: Room & Chat Settings ── */}
                <div className="rounded-xl overflow-hidden" style={{border:"1px solid hsl(260 15% 20%)"}}>
                  <button type="button" onClick={() => setShowRoomSection(p => !p)}
                    className="w-full flex items-center justify-between px-3 py-2"
                    style={{background:"hsl(255 15% 14%)"}}>
                    <div className="flex items-center gap-1.5">
                      <Shield className="w-3 h-3" style={{color:"hsl(200 100% 65%)"}} />
                      <span className="font-display text-[10px] font-bold tracking-wide" style={{color:"hsl(0 0% 90%)"}}>ROOM & CHAT SETTINGS</span>
                      {(form.room_id || form.room_password) && (
                        <span className="text-[9px] font-body px-1.5 py-0.5 rounded-full" style={{background:"hsl(200 100% 65% / 0.15)",color:"hsl(200 100% 65%)"}}>SET</span>
                      )}
                    </div>
                    {showRoomSection ? <ChevronUp className="w-3.5 h-3.5" style={{color:"hsl(250 10% 55%)"}} /> : <ChevronDown className="w-3.5 h-3.5" style={{color:"hsl(250 10% 55%)"}} />}
                  </button>
                  {showRoomSection && (
                    <div className="px-3 pb-3 pt-2 space-y-2" style={{background:"hsl(255 15% 11%)"}}>
                      <input className={ic} style={{...icStyle,padding:"7px 12px"}} placeholder="Room ID" value={form.room_id} onChange={e => setForm(p => ({...p, room_id: e.target.value}))} />
                      <input className={ic} style={{...icStyle,padding:"7px 12px"}} placeholder="Room Password" value={form.room_password} onChange={e => setForm(p => ({...p, room_password: e.target.value}))} />
                      <label className="flex items-center gap-2 text-[10px] font-body cursor-pointer" style={{color:"hsl(0 0% 90%)"}}>
                        <input type="checkbox" checked={form.chat_enabled} onChange={e => setForm(p => ({...p, chat_enabled: e.target.checked}))} style={{accentColor:"hsl(270 100% 65%)"}} />
                        Chat enabled in this tournament
                      </label>
                    </div>
                  )}
                </div>

                {/* ── Collapsible: Tournament Visual ── */}
                <VisualPickerInline
                  selectedUrl={formVisualUrl}
                  selectedSettings={formVisualSettings}
                  onSelect={url => { setFormVisualUrl(url); if (!formVisualSettings) setFormVisualSettings({ ...DEFAULT_VISUAL_SETTINGS }); }}
                  onClear={() => { setFormVisualUrl(null); setFormVisualSettings(null); }}
                  onSettingsChange={s => setFormVisualSettings(s)}
                  suggestedCategory={["clash_squad","lone_wolf"].includes(form.mode) ? "CS" : "BR"}
                />

                {/* ── Live Preview Card — actual TournamentCard component ── */}
                {form.name && (
                  <div className="space-y-1.5">
                    <p className="text-[9px] font-display font-bold tracking-widest px-1" style={{color:"hsl(270 100% 65%)"}}>
                      LIVE PREVIEW — exactly waise dikhega jaise users ko
                    </p>
                    <TournamentCard
                      t={{
                        id: "preview-admin",
                        name: form.name,
                        mode: form.mode,
                        map: form.map,
                        entry_fee: form.entry_fee,
                        prize_pool: prizeRankTotal > 0 ? prizeRankTotal : form.prize_pool,
                        max_slots: form.max_slots,
                        filled_slots: 0,
                        scheduled_at: form.scheduled_at || new Date(Date.now() + 86400000).toISOString(),
                        status: form.status,
                        visual_url: formVisualUrl || null,
                        visual_settings: formVisualSettings || null,
                        per_kill_prize: form.per_kill_prize,
                        prize_ranks: form.prize_ranks,
                        chat_enabled: form.chat_enabled,
                        room_id: form.room_id,
                        room_password: form.room_password,
                        created_at: new Date().toISOString(),
                        created_by: null,
                      } as any}
                      onClick={() => {}}
                      isJoined={false}
                    />
                    <p className="text-[9px] font-body text-center px-2" style={{color:"hsl(250 10% 35%)"}}>
                      Image effects, overlays, map thumbnail — sab same hoga
                    </p>
                  </div>
                )}

                <button onClick={handleSaveTournament} className="w-full py-2.5 rounded-xl font-display text-xs flex items-center justify-center gap-2 mt-1" style={{background:"hsl(270 100% 65%)",color:"white"}}>
                  <Save className="w-3.5 h-3.5" /> SAVE TOURNAMENT
                </button>
              </div>
            )}

            {tournaments.map(t => (
              <div key={t.id} className="glass-card p-3">
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                      <p className="font-display text-xs font-bold truncate" style={{color:"hsl(0 0% 95%)"}}>{t.name}</p>
                      <span className="text-[9px] font-display px-1.5 py-0.5 rounded-full flex-shrink-0" style={{
                        background: t.status==="live" ? "hsl(0 80% 55% / 0.2)" : t.status==="upcoming" ? "hsl(200 100% 55% / 0.15)" : t.status==="completed" ? "hsl(120 60% 45% / 0.15)" : "hsl(250 10% 20%)",
                        color: t.status==="live" ? "hsl(0 80% 70%)" : t.status==="upcoming" ? "hsl(200 100% 65%)" : t.status==="completed" ? "hsl(120 60% 60%)" : "hsl(250 10% 50%)",
                        border: `1px solid ${t.status==="live" ? "hsl(0 80% 55% / 0.35)" : t.status==="upcoming" ? "hsl(200 100% 55% / 0.3)" : t.status==="completed" ? "hsl(120 60% 45% / 0.3)" : "hsl(250 10% 25%)"}`,
                      }}>{t.status==="live" ? "🔴 LIVE" : t.status==="upcoming" ? "🔵 UPCOMING" : t.status==="completed" ? "✅ DONE" : "⛔ CANCELLED"}</span>
                    </div>
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>
                      {t.mode} · {t.map} · {t.filled_slots}/{t.max_slots} slots · C{t.entry_fee} entry
                    </p>
                  </div>
                  <div className="flex gap-1.5 ml-2">
                    {can("tournament.set_chat_enabled") && (
                      <button onClick={() => handleToggleChat(t)} className="w-7 h-7 rounded-lg flex items-center justify-center"
                        style={{background: t.chat_enabled ? "hsl(120 60% 45% / 0.15)" : "hsl(255 15% 18%)"}} title={t.chat_enabled ? "Chat ON" : "Chat OFF"}>
                        <MessageSquare className="w-3.5 h-3.5" style={{color: t.chat_enabled ? "hsl(120 60% 60%)" : "hsl(250 10% 40%)"}} />
                      </button>
                    )}
                    {can("tournament.update") && (
                      <button onClick={() => handleEdit(t)} className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:"hsl(200 100% 55% / 0.15)"}}>
                        <Edit3 className="w-3.5 h-3.5" style={{color:"hsl(200 100% 55%)"}} />
                      </button>
                    )}
                    {can("tournament.cancel") && t.status !== "completed" && t.status !== "cancelled" && (
                      <button onClick={() => handleCancel(t)} title="Cancel & auto-refund all players"
                        className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:"hsl(35 90% 55% / 0.15)"}}>
                        <Ban className="w-3.5 h-3.5" style={{color:"hsl(35 90% 55%)"}} />
                      </button>
                    )}
                    {can("tournament.delete") && (
                      <button onClick={() => handleDelete(t.id)} className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:"hsl(0 80% 55% / 0.15)"}}>
                        <Trash2 className="w-3.5 h-3.5" style={{color:"hsl(0 80% 55%)"}} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── PLAYERS ─────────────────────────────────────── */}
        {tab === "players" && (
          <div className="pt-2 space-y-2 pb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{color:"hsl(250 10% 45%)"}} />
              <input className="w-full pl-9 pr-3 py-2.5 rounded-xl font-body text-sm outline-none"
                style={{...icStyle, paddingLeft:"2.25rem"}} placeholder="Search by name, email, UID..."
                value={playerSearch} onChange={e => setPlayerSearch(e.target.value)} />
            </div>
            {filteredPlayers.length === 0 ? (
              <p className="text-center py-8 font-body text-sm" style={{color:"hsl(250 10% 55%)"}}>No players found</p>
            ) : filteredPlayers.map(p => (
              <div key={p.id} className="glass-card p-3" style={p.is_banned ? {border:"1px solid hsl(0 80% 55% / 0.3)"} : {}}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{p.display_name}</p>
                      <RoleBadge role={normalizeRole(p.role)} />
                      {p.is_banned ? <span className="text-[9px] font-display px-1.5 py-0.5 rounded-full" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)"}}>BANNED</span> : null}
                      {p.is_muted ? <span className="text-[9px] font-display px-1.5 py-0.5 rounded-full" style={{background:"hsl(40 100% 55% / 0.2)",color:"hsl(40 100% 65%)"}}>MUTED</span> : null}
                    </div>
                    <p className="text-[10px] font-body truncate" style={{color:"hsl(250 10% 55%)"}}>{p.email}</p>
                    {(p as any).phone && <p className="text-[10px] font-body truncate" style={{color:"hsl(250 10% 45%)"}}>📱 {(p as any).phone}</p>}
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 45%)"}}>FF: {p.ff_uid || "—"} · {p.registrations} matches</p>
                  </div>
                  <div className="ml-2"><CoinAmt n={p.balance||0} size={13} /></div>
                </div>
                <div className="flex gap-1.5">
                  {can("user.ban") || can("user.unban") ? (
                    <button onClick={() => handleBan(p)} className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1"
                      style={p.is_banned ? {background:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"} : {background:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)"}}>
                      <Ban className="w-3 h-3" /> {p.is_banned ? "UNBAN" : "BAN"}
                    </button>
                  ) : (
                    <div className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(255 15% 14%)",color:"hsl(250 10% 35%)"}}>
                      <Lock className="w-3 h-3" /> BAN
                    </div>
                  )}
                  {can("user.mute") || can("user.unmute") ? (
                    <button onClick={() => handleMute(p)} className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1"
                      style={p.is_muted ? {background:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"} : {background:"hsl(40 100% 55% / 0.15)",color:"hsl(40 100% 65%)"}}>
                      {p.is_muted ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                      {p.is_muted ? "UNMUTE" : "MUTE"}
                    </button>
                  ) : (
                    <div className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(255 15% 14%)",color:"hsl(250 10% 35%)"}}>
                      <Lock className="w-3 h-3" /> MUTE
                    </div>
                  )}
                  {can("wallet.manual_credit") ? (
                    <button onClick={() => { setWalletUserId(p.id); setTab("wallet"); }} className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1"
                      style={{background:"hsl(270 100% 65% / 0.15)",color:"hsl(270 100% 75%)"}}>
                      <Wallet className="w-3 h-3" /> WALLET
                    </button>
                  ) : null}
                </div>

              </div>
            ))}
          </div>
        )}

        {/* ── WALLET (Manual adjustment — admin/owner only) ── */}
        {tab === "wallet" && (
          <div className="pt-2 space-y-3 pb-4">
            {!can("wallet.manual_credit") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Manual wallet adjustment ki permission nahi hai</p>
                <p className="text-[10px] font-body mt-1" style={{color:"hsl(250 10% 40%)"}}>Sirf Admin aur Owner ye kar sakte hain</p>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{color:"hsl(250 10% 45%)"}} />
                  <input
                    className={ic} style={{...icStyle, paddingLeft:"2rem"}}
                    placeholder="Player search karo..."
                    value={walletSearch}
                    onChange={e => setWalletSearch(e.target.value)}
                  />
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {walletFilteredPlayers.map(p => (
                    <div key={p.id} onClick={() => setWalletUserId(p.id)} className="glass-card p-3 flex items-center justify-between cursor-pointer"
                      style={walletUserId === p.id ? {border:"1px solid hsl(270 100% 65% / 0.5)"} : {}}>
                      <div>
                        <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{p.display_name}</p>
                        <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>{p.email}</p>
                      </div>
                      <CoinAmt n={p.balance||0} size={13} />
                    </div>
                  ))}
                </div>
                <div className="glass-card p-4 space-y-3">
                  <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>MANUAL DEPOSIT / WITHDRAW</p>
                  <div className="flex gap-2">
                    <button onClick={() => setWalletAction("deposit")} className="flex-1 py-2 rounded-xl font-display text-[10px]" style={walletAction==="deposit"?{background:"hsl(270 100% 65%)",color:"white"}:{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>DEPOSIT</button>
                    <button onClick={() => setWalletAction("withdrawal")} className="flex-1 py-2 rounded-xl font-display text-[10px]" style={walletAction==="withdrawal"?{background:"hsl(0 80% 55%)",color:"white"}:{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>WITHDRAW</button>
                  </div>
                  {walletAction === "deposit" && (
                    <div>
                      <p className="text-[9px] font-body mb-1.5" style={{color:"hsl(250 10% 50%)"}}>Balance Type:</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button onClick={() => setWalletBalanceType("deposit")} className="py-1.5 rounded-lg font-display text-[9px]"
                          style={walletBalanceType==="deposit"?{background:"hsl(200 100% 45%)",color:"white"}:{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>
                          💰 DEPOSIT
                        </button>
                        <button onClick={() => setWalletBalanceType("winning")} className="py-1.5 rounded-lg font-display text-[9px]"
                          style={walletBalanceType==="winning"?{background:"hsl(120 60% 45%)",color:"white"}:{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>
                          🏆 WINNING
                        </button>
                        <button onClick={() => setWalletBalanceType("bonus")} className="py-1.5 rounded-lg font-display text-[9px]"
                          style={walletBalanceType==="bonus"?{background:"hsl(40 100% 55%)",color:"hsl(250 25% 8%)"}:{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>
                          🎁 BONUS
                        </button>
                      </div>
                      <p className="text-[9px] font-body mt-1" style={{color:"hsl(250 10% 40%)"}}>
                        {walletBalanceType === "bonus" ? "Bonus sirf entry fee pe use hoga, withdraw nahi hoga" : walletBalanceType === "deposit" ? "Deposit balance — withdrawable hai" : "Winning balance — withdrawable hai"}
                      </p>
                    </div>
                  )}
                  {!walletUserId && <p className="text-[10px] font-body text-center" style={{color:"hsl(250 10% 55%)"}}>← Player select karo</p>}

                  {/* UPI / QR code for the selected user — shown when withdrawal is active */}
                  {walletUserId && walletAction === "withdrawal" && (() => {
                    const kycInfo = kycAllUsers.find(k => k.id === walletUserId);
                    if (!kycInfo?.bank_upi_id && !kycInfo?.bank_qr_url) return (
                      <div className="p-3 rounded-xl text-center" style={{background:"hsl(0 80% 55% / 0.08)",border:"1px solid hsl(0 80% 55% / 0.2)"}}>
                        <p className="text-[10px] font-body" style={{color:"hsl(0 80% 70%)"}}>⚠️ Is user ka KYC nahi hua — UPI / QR available nahi hai</p>
                      </div>
                    );
                    return (
                      <div className="p-3 rounded-xl space-y-2" style={{background:"hsl(200 100% 55% / 0.08)",border:"1px solid hsl(200 100% 55% / 0.25)"}}>
                        <p className="text-[10px] font-display font-bold tracking-wider" style={{color:"hsl(200 100% 70%)"}}>USER KA PAYMENT DETAIL</p>
                        {kycInfo.bank_upi_id && (
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>UPI ID</p>
                              <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{kycInfo.bank_upi_id}</p>
                            </div>
                            <button
                              onClick={() => { navigator.clipboard?.writeText(kycInfo.bank_upi_id!); showMsg("UPI ID copied!"); }}
                              className="p-1.5 rounded-lg"
                              style={{background:"hsl(200 100% 55% / 0.15)",color:"hsl(200 100% 70%)"}}>
                              <Copy className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        {kycInfo.bank_qr_url && (
                          <div>
                            <p className="text-[9px] font-body mb-1" style={{color:"hsl(250 10% 55%)"}}>UPI QR CODE</p>
                            <button
                              onClick={() => setKycQrModal({name: walletFilteredPlayers.find(p=>p.id===walletUserId)?.display_name||"User", url: kycInfo.bank_qr_url!})}
                              className="w-20 h-20 rounded-xl overflow-hidden border"
                              style={{borderColor:"hsl(200 100% 55% / 0.4)"}}>
                              <img src={kycInfo.bank_qr_url} alt="QR" className="w-full h-full object-cover" />
                            </button>
                            <p className="text-[9px] font-body mt-1" style={{color:"hsl(250 10% 45%)"}}>QR tap karo bada dekhne ke liye</p>
                          </div>
                        )}
                        {kycInfo.bank_upi_id && (
                          <div>
                            <p className="text-[9px] font-body mb-1.5" style={{color:"hsl(250 10% 55%)"}}>PAYMENT APP SE SEEDHA PAY KARO</p>
                            <div className="grid grid-cols-4 gap-1.5">
                              {[
                                { label: "PhonePe", scheme: "phonepe://pay", color: "#5F259F", emoji: "🟣" },
                                { label: "Paytm",   scheme: "paytmmp://pay", color: "#00BAF2", emoji: "🔵" },
                                { label: "GPay",    scheme: "gpay://upi/pay", color: "#34A853", emoji: "🟢" },
                                { label: "BHIM",    scheme: "upi://pay",      color: "#FF6B35", emoji: "🟠" },
                              ].map(app => {
                                const upiId = kycInfo.bank_upi_id!.trim();
                                const amt = walletAmt > 0 ? walletAmt.toFixed(2) : "";
                                const userName = walletFilteredPlayers.find(p => p.id === walletUserId)?.display_name || "User";
                                const link = `${app.scheme}?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(userName)}&am=${encodeURIComponent(amt)}&cu=INR&tn=${encodeURIComponent("FearPlay Withdrawal - " + userName)}`;
                                return (
                                  <a key={app.label} href={link}
                                    className="flex flex-col items-center justify-center py-2 rounded-xl gap-0.5"
                                    style={{background:`${app.color}22`,border:`1px solid ${app.color}55`}}>
                                    <span className="text-base">{app.emoji}</span>
                                    <span className="text-[8px] font-display font-bold" style={{color:"hsl(0 0% 85%)"}}>{app.label}</span>
                                  </a>
                                );
                              })}
                            </div>
                            <p className="text-[8px] font-body mt-1" style={{color:"hsl(250 10% 40%)"}}>⚡ App open hogi UPI ID + Amount auto-fill ke saath</p>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <input type="number" min="1" value={walletAmt||""} onChange={e => { const v=parseFloat(e.target.value); setWalletAmt(Number.isFinite(v)&&v>0?v:0); }} className={ic} style={icStyle} placeholder="Amount (Coins)" />
                  <input value={walletDesc} onChange={e => setWalletDesc(e.target.value)} className={ic} style={icStyle} placeholder="Description (optional)" />
                  <button onClick={handleWallet} disabled={!walletUserId||walletAmt<=0} className="w-full py-3 rounded-xl font-display text-xs disabled:opacity-50"
                    style={{background:walletAction==="deposit"?"hsl(270 100% 65%)":"hsl(0 80% 55%)",color:"white"}}>
                    {`${walletAction.toUpperCase()} C${walletAmt||0} COINS`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── LEADERBOARD CONTROL SYSTEM ─────────────────── */}
        {tab === "lb" && (
          <div className="pt-2 space-y-3 pb-4">
            {!can("results.update_leaderboard") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Leaderboard update karne ki permission nahi hai</p>
              </div>
            ) : (
              <div className="glass-card p-4 space-y-3">
                <p className="font-display text-xs font-bold tracking-wider" style={{color:"hsl(270 100% 75%)"}}>LEADERBOARD CONTROL</p>
                <p className="text-[10px] font-body" style={{color:"hsl(250 10% 50%)"}}>Tournament + Match select karo, player choose karo, kills daalo — Rank aur Points auto calculate ho jaate hain</p>

                {/* Tournament Required */}
                <div>
                  <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Tournament <span style={{color:"hsl(0 80% 70%)"}}>*required</span></label>
                  <select className={ic} style={icStyle} value={lbTourneyId} onChange={e=>setLbTourneyId(e.target.value)}>
                    <option value="">Select tournament...</option>
                    {tournaments.map(t => <option key={t.id} value={t.id}>[{t.status.toUpperCase()}] {t.name}</option>)}
                  </select>
                </div>

                {/* Match Name Required */}
                <div>
                  <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Match Name <span style={{color:"hsl(0 80% 70%)"}}>*required</span></label>
                  <input className={ic} style={icStyle} placeholder="e.g. Match 1, Semi-Final..." value={lbMatchName} onChange={e=>setLbMatchName(e.target.value)} />
                </div>

                {/* Player live search */}
                <div>
                  <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Player Search (Live)</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{color:"hsl(250 10% 45%)"}} />
                    <input className={ic} style={{...icStyle,paddingLeft:"2rem"}} placeholder="Player naam ya UID khojo..."
                      value={lbSearch} onChange={e => { setLbSearch(e.target.value); setLbUserId(""); }} />
                  </div>
                </div>
                {lbSearchFiltered.length > 0 && !lbUserId && (
                  <div className="rounded-xl overflow-hidden" style={{border:"1px solid hsl(260 15% 22%)"}}>
                    {lbSearchFiltered.map(p => (
                      <button key={p.id} onClick={() => { setLbUserId(p.id); setLbSearch(p.display_name); }}
                        className="w-full px-3 py-2 flex items-center gap-2 text-left"
                        style={{background:"hsl(255 15% 12%)"}}>
                        <span className="font-display text-xs flex-1" style={{color:"hsl(0 0% 90%)"}}>{p.display_name}</span>
                        <span className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>{p.ff_uid || p.email}</span>
                      </button>
                    ))}
                  </div>
                )}
                {lbUserId && (
                  <div className="rounded-xl px-3 py-2 flex items-center justify-between" style={{background:"hsl(270 100% 65% / 0.1)",border:"1px solid hsl(270 100% 65% / 0.3)"}}>
                    <div>
                      <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>Selected Player:</p>
                      <p className="font-display text-xs font-bold" style={{color:"hsl(270 100% 75%)"}}>{players.find(p=>p.id===lbUserId)?.display_name}</p>
                    </div>
                    <button onClick={() => { setLbUserId(""); setLbSearch(""); }} className="w-6 h-6 rounded-full flex items-center justify-center" style={{background:"hsl(0 80% 55% / 0.3)"}}>
                      <X className="w-3 h-3" style={{color:"hsl(0 80% 70%)"}} />
                    </button>
                  </div>
                )}

                {/* Kills only — rank/points auto */}
                <div>
                  <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Kills <span style={{color:"hsl(0 80% 70%)"}}>*required</span></label>
                  <input type="number" min="0" value={lbKills||""} onChange={e=>setLbKills(Math.max(0,+e.target.value))} className={ic} style={icStyle} placeholder="0" />
                </div>

                {/* Auto rank/points preview */}
                {lbTourneyId && lbMatchName.trim() && lbKills > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl p-2.5" style={{background:"hsl(270 100% 65% / 0.08)",border:"1px solid hsl(270 100% 65% / 0.2)"}}>
                      <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>RANK (AUTO)</p>
                      <p className="font-display text-lg font-bold" style={{color:"hsl(270 100% 75%)"}}>#~{Math.max(1, lbKills > 15 ? 1 : lbKills > 10 ? 3 : lbKills > 5 ? 8 : 20)}</p>
                      <p className="text-[8px] font-body" style={{color:"hsl(250 10% 45%)"}}>Based on kills vs match players</p>
                    </div>
                    <div className="rounded-xl p-2.5" style={{background:"hsl(120 60% 45% / 0.08)",border:"1px solid hsl(120 60% 45% / 0.2)"}}>
                      <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>POINTS (AUTO)</p>
                      <p className="font-display text-lg font-bold" style={{color:"hsl(120 60% 65%)"}}>{calcPoints(lbKills > 15 ? 1 : lbKills > 10 ? 3 : lbKills > 5 ? 8 : 20)}</p>
                      <p className="text-[8px] font-body" style={{color:"hsl(250 10% 45%)"}}>Locked after match submit</p>
                    </div>
                  </div>
                )}

                {/* Reason Required */}
                <div>
                  <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>
                    Reason <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
                  </label>
                  <input className={ic} style={icStyle} placeholder="Reason for this update..." value={lbReason} onChange={e=>setLbReason(e.target.value)} />
                </div>

                {/* Proof Required */}
                <div>
                  <p className="text-[10px] font-body mb-1.5 flex items-center gap-1" style={{color:"hsl(250 10% 55%)"}}>
                    <ImagePlus className="w-3 h-3" /> Proof Screenshot <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
                  </p>
                  {lbProofPreview ? (
                    <div className="relative rounded-xl overflow-hidden" style={{border:"1px solid hsl(120 60% 45% / 0.4)"}}>
                      <img src={lbProofPreview} alt="lb proof" className="w-full max-h-32 object-cover" />
                      <button onClick={() => { setLbProofFile(null); URL.revokeObjectURL(lbProofPreview); setLbProofPreview(""); }}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center"
                        style={{background:"hsl(0 80% 55% / 0.85)"}}>
                        <X className="w-3 h-3 text-white" />
                      </button>
                    </div>
                  ) : (
                    <label htmlFor="lb-proof" className="flex items-center gap-2 px-3 py-2.5 rounded-xl cursor-pointer"
                      style={{background:"hsl(255 20% 10%)",border:"2px dashed hsl(270 100% 65% / 0.35)"}}>
                      <ImagePlus className="w-4 h-4 flex-shrink-0" style={{color:"hsl(270 100% 65%)"}} />
                      <span className="font-display text-[10px]" style={{color:"hsl(270 100% 70%)"}}>UPLOAD MATCH PROOF SCREENSHOT</span>
                      <input id="lb-proof" type="file" accept="image/*" className="hidden" onChange={e => {
                        const f = e.target.files?.[0]; if (!f) return;
                        setLbProofFile(f); setLbProofPreview(URL.createObjectURL(f));
                      }} />
                    </label>
                  )}
                </div>

                <button onClick={handleLbUpdate}
                  disabled={!lbUserId || !lbTourneyId || !lbMatchName.trim() || !lbProofFile || !lbReason.trim()}
                  className="w-full py-3 rounded-xl font-display text-xs disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{background:"hsl(270 100% 72%)",color:"white",boxShadow:"0 0 12px hsl(270 100% 72% / 0.4)"}}>
                  <Save className="w-4 h-4" /> LOCK RESULT + AUDIT LOG
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── REQUESTS ────────────────────────────────────── */}
        {tab === "requests" && (
          <div className="pt-2 space-y-4 pb-4">
            <div>
              <p className="font-display text-xs font-bold tracking-widest mb-2" style={{color:"hsl(200 100% 55%)"}}>
                ADD CASH ({depositReqs.filter(r=>r.status==="pending").length} pending)
              </p>
              {!can("wallet.approve_deposit") && (
                <div className="glass-card p-3 mb-3 flex items-center gap-2" style={{border:"1px solid hsl(40 100% 55% / 0.3)"}}>
                  <Lock className="w-3 h-3 flex-shrink-0" style={{color:"hsl(40 100% 55%)"}} />
                  <p className="text-[10px] font-body" style={{color:"hsl(40 100% 65%)"}}>Deposit approve/reject karne ki permission nahi hai</p>
                </div>
              )}
              {depositReqs.length===0 ? (
                <div className="glass-card p-4 text-center"><p className="text-sm font-body" style={{color:"hsl(250 10% 55%)"}}>No deposit requests</p></div>
              ) : depositReqs.map(req => (
                <div key={req.id} className="glass-card p-3 mb-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{req.display_name}</p>
                      <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>UTR: {req.utr_number}</p>
                      <p className="text-[10px] font-body" style={{color:"hsl(250 10% 40%)"}}>{new Date(req.created_at).toLocaleString("en-IN")}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-lg font-bold" style={{color:"hsl(270 100% 65%)"}}>C{req.amount.toLocaleString()}</p>
                      {statusBadge(req.status)}
                    </div>
                  </div>
                  {/* Proof image preview */}
                  {req.proof_url ? (
                    <a href={req.proof_url} target="_blank" rel="noopener noreferrer"
                       className="flex items-center gap-1.5 py-1.5 px-2 rounded-lg"
                       style={{background:"hsl(270 100% 65% / 0.1)",border:"1px solid hsl(270 100% 65% / 0.3)"}}>
                      <ImagePlus className="w-3 h-3" style={{color:"hsl(270 100% 70%)"}} />
                      <span className="font-display text-[10px]" style={{color:"hsl(270 100% 70%)"}}>VIEW PAYMENT PROOF</span>
                      <ExternalLink className="w-2.5 h-2.5 ml-auto" style={{color:"hsl(270 100% 50%)"}} />
                    </a>
                  ) : (
                    <div className="flex items-center gap-1.5 py-1 px-2 rounded-lg" style={{background:"hsl(0 80% 55% / 0.08)"}}>
                      <ImagePlus className="w-3 h-3" style={{color:"hsl(0 80% 60%)"}} />
                      <span className="font-display text-[10px]" style={{color:"hsl(0 80% 60%)"}}>NO PROOF UPLOADED</span>
                    </div>
                  )}
                  {req.status==="pending" && can("wallet.approve_deposit") && (
                    <div className="flex gap-2">
                      <button onClick={()=>approveDeposit(req.id)} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 60%)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                        <CheckCircle className="w-3 h-3"/> APPROVE
                      </button>
                      <button onClick={()=>openRejectModal("deposit", req.id, req.amount, req.display_name)} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                        <XCircle className="w-3 h-3"/> REJECT
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div>
              <p className="font-display text-xs font-bold tracking-widest mb-2" style={{color:"hsl(0 80% 55%)"}}>
                WITHDRAWALS ({withdrawReqs.filter(r=>r.status==="pending").length} pending)
              </p>
              {!can("wallet.approve_withdrawal") && (
                <div className="glass-card p-3 mb-3 flex items-center gap-2" style={{border:"1px solid hsl(40 100% 55% / 0.3)"}}>
                  <Lock className="w-3 h-3 flex-shrink-0" style={{color:"hsl(40 100% 55%)"}} />
                  <p className="text-[10px] font-body" style={{color:"hsl(40 100% 65%)"}}>Withdrawal approve/reject karne ki permission nahi hai</p>
                </div>
              )}
              {withdrawReqs.length===0 ? (
                <div className="glass-card p-4 text-center"><p className="text-sm font-body" style={{color:"hsl(250 10% 55%)"}}>No withdrawal requests</p></div>
              ) : withdrawReqs.map(req => (
                <div key={req.id} className="glass-card p-3 mb-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{req.display_name}</p>
                      {/* UPI ID with copy button */}
                      <div className="flex items-center gap-1 mt-0.5">
                        <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>UPI: {req.upi_id}</p>
                        <button
                          onClick={() => navigator.clipboard.writeText(req.upi_id).then(() => showMsg("UPI ID copied!"))}
                          className="p-0.5 rounded" style={{color:"hsl(270 100% 65%)"}}
                          title="Copy UPI ID"
                        ><Copy className="w-2.5 h-2.5" /></button>
                      </div>
                      <p className="text-[10px] font-body" style={{color:"hsl(250 10% 40%)"}}>{new Date(req.created_at).toLocaleString("en-IN")}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-lg font-bold" style={{color:"hsl(0 80% 65%)"}}>C{req.amount.toLocaleString()}</p>
                      {statusBadge(req.status)}
                    </div>
                  </div>
                  {/* If paid — show UTR + proof */}
                  {req.status === "paid" && req.paid_utr && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 py-1 px-2 rounded-lg" style={{background:"hsl(120 60% 45% / 0.1)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                        <CheckCircle className="w-3 h-3" style={{color:"hsl(120 60% 60%)"}} />
                        <span className="font-body text-[10px]" style={{color:"hsl(120 60% 65%)"}}>Paid UTR: {req.paid_utr}</span>
                      </div>
                      {req.paid_proof_url && (
                        <a href={req.paid_proof_url} target="_blank" rel="noopener noreferrer"
                           className="flex items-center gap-1.5 py-1 px-2 rounded-lg"
                           style={{background:"hsl(270 100% 65% / 0.1)",border:"1px solid hsl(270 100% 65% / 0.3)"}}>
                          <ImagePlus className="w-3 h-3" style={{color:"hsl(270 100% 70%)"}} />
                          <span className="font-display text-[10px]" style={{color:"hsl(270 100% 70%)"}}>VIEW PAYMENT PROOF</span>
                          <ExternalLink className="w-2.5 h-2.5 ml-auto" style={{color:"hsl(270 100% 50%)"}} />
                        </a>
                      )}
                    </div>
                  )}
                  {/* PAY NOW flow: pending → payment_initiated → paid */}
                  {(req.status === "pending" || req.status === "payment_initiated") && can("wallet.approve_withdrawal") && (() => {
                    const isInitiated = req.status === "payment_initiated" || payInitiatedIds.has(req.id);
                    return (
                      <div className="space-y-1.5">
                        {/* Payment initiated info banner */}
                        {isInitiated && (
                          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg" style={{background:"hsl(200 100% 55% / 0.1)",border:"1px solid hsl(200 100% 55% / 0.3)"}}>
                            <span className="text-[9px] font-display" style={{color:"hsl(200 100% 70%)"}}>⚡ UPI payment started — UTR milte hi MARK PAID karo</span>
                          </div>
                        )}
                        <div className="flex gap-2">
                          {/* PAY NOW — shown for pending (not yet initiated) */}
                          {!isInitiated && (
                            <button
                              onClick={() => openPayNowModal(req)}
                              className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1"
                              style={{background:"hsl(200 100% 55% / 0.2)",color:"hsl(200 100% 75%)",border:"1px solid hsl(200 100% 55% / 0.4)"}}>
                              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M2 12h20"/></svg>
                              PAY NOW (UPI)
                            </button>
                          )}
                          {/* MARK PAID — shown after payment initiated */}
                          {isInitiated && (
                            <button
                              onClick={() => openMarkPaidModal(req)}
                              className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1"
                              style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 60%)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                              <CheckCircle className="w-3 h-3"/> MARK PAID
                            </button>
                          )}
                          <button
                            onClick={() => openRejectModal("withdrawal", req.id, req.amount, req.display_name)}
                            className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1"
                            style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                            <XCircle className="w-3 h-3"/> REJECT
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── ANNOUNCEMENTS ──────────────────────────────── */}
        {tab === "ann" && (
          <div className="pt-2 space-y-3 pb-4">
            {!can("announcement.post") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Announcement post karne ki permission nahi hai</p>
              </div>
            ) : (
              <div className="glass-card p-4 space-y-3">
                <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>POST ANNOUNCEMENT</p>
                <select className={ic} style={icStyle} value={annTourneyId} onChange={e => setAnnTourneyId(e.target.value)}>
                  <option value="">Select tournament...</option>
                  {tournaments.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <textarea className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none resize-none" style={{...icStyle,minHeight:"80px"}}
                  placeholder="Message likhein..." value={annMsg} onChange={e => setAnnMsg(e.target.value)} rows={3} />
                <button onClick={handlePostAnnouncement} className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2" style={{background:"hsl(270 100% 65%)",color:"white"}}>
                  <Megaphone className="w-4 h-4"/> POST ANNOUNCEMENT
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── BR RESULT SYSTEM (48 players) ───────────────── */}
        {tab === "br" && (
          <div className="pt-2 space-y-3 pb-4">
            {!can("results.save") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Result save karne ki permission nahi hai</p>
              </div>
            ) : (
              <>
                <div className="glass-card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-display text-xs font-bold tracking-wider" style={{color:"hsl(270 100% 75%)"}}>BR RESULT SYSTEM</p>
                    {brLocked && (
                      <span className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-display" style={{background:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                        <Lock className="w-3 h-3" /> LOCKED
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-body" style={{color:"hsl(250 10% 50%)"}}>Completed tournament select karo → Players auto-load honge → Kills daalo → Submit karo</p>

                  {/* Tournament - Completed only (runtime computed) */}
                  <div>
                    <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>
                      Tournament (Completed) <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
                      {brTourneys.length > 0 && <span className="ml-2 px-1.5 py-0.5 rounded text-[9px]" style={{background:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"}}>{brTourneys.length} available</span>}
                    </label>
                    <select className={ic} style={icStyle} value={brTourneyId} onChange={e => { setBrTourneyId(e.target.value); setBrMatchName(""); loadBrPlayers(e.target.value); }}>
                      <option value="">-- Select tournament --</option>
                      {brTourneys.map(t => <option key={t.id} value={t.id}>{t.name} ({t.mode})</option>)}
                    </select>
                    {tournaments.length === 0 && (
                      <p className="text-[10px] font-body mt-1 flex items-center gap-1" style={{color:"hsl(200 100% 65%)"}}>
                        <span className="inline-block w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" /> Tournaments load ho rahe hain...
                      </p>
                    )}
                    {tournaments.length > 0 && brTourneys.length === 0 && (
                      <p className="text-[10px] font-body mt-1" style={{color:"hsl(40 100% 65%)"}}>⚠ Koi completed BR tournament nahi mila ({tournaments.length} total tournaments mein se) — tournament ka scheduled time + 15 min baad yahan dikhega</p>
                    )}
                  </div>

                  {/* Match Name */}
                  <div>
                    <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Match Name <span style={{color:"hsl(0 80% 70%)"}}>*required</span></label>
                    <input className={ic} style={icStyle} placeholder="e.g. Grand Final, Match 1..." value={brMatchName} onChange={e=>setBrMatchName(e.target.value)} />
                  </div>

                  {/* Players loaded status */}
                  {brLoading ? (
                    <div className="text-center py-4"><p className="font-display text-xs animate-pulse" style={{color:"hsl(270 100% 65%)"}}>Players load ho rahe hain...</p></div>
                  ) : brTourneyId && brPlayers.length === 0 ? (
                    <div className="glass-card p-3 text-center" style={{border:"1px solid hsl(40 100% 55% / 0.3)"}}>
                      <p className="font-body text-xs" style={{color:"hsl(40 100% 65%)"}}>Is tournament mein koi registered player nahi mila</p>
                    </div>
                  ) : brPlayers.length > 0 ? (
                    <>
                      <div className="flex items-center justify-between">
                        <p className="font-display text-[10px] font-bold" style={{color:"hsl(0 0% 75%)"}}>{brPlayers.length} PLAYERS LOADED</p>
                        <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>Kills daalo → Auto rank + points</p>
                      </div>

                      {/* Player kills table */}
                      <div className="rounded-xl overflow-hidden" style={{border:"1px solid hsl(260 15% 20%)"}}>
                        <div className="grid px-3 py-1.5" style={{gridTemplateColumns:"1fr 1fr 80px",background:"hsl(255 20% 10%)"}}>
                          <span className="text-[9px] font-display" style={{color:"hsl(250 10% 50%)"}}>PLAYER</span>
                          <span className="text-[9px] font-display" style={{color:"hsl(250 10% 50%)"}}>GAME NAME / UID</span>
                          <span className="text-[9px] font-display text-center" style={{color:"hsl(250 10% 50%)"}}>KILLS</span>
                        </div>
                        <div className="max-h-64 overflow-y-auto" style={{scrollbarWidth:"none"}}>
                          {brPlayers.map((p, i) => (
                            <div key={p.user_id} className="grid px-3 py-2 items-center border-t" style={{gridTemplateColumns:"1fr 1fr 80px",borderColor:"hsl(260 15% 16%)"}}>
                              <span className="font-display text-[10px]" style={{color:"hsl(0 0% 90%)"}}>{p.display_name}</span>
                              {/* Fix #6/#7: show both Free Fire in-game name AND UID clearly */}
                              <div>
                                <span className="text-[10px] font-body block" style={{color:"hsl(270 100% 78%)"}}>{p.free_fire_name || "—"}</span>
                                {p.ff_uid && <span className="text-[9px] font-body" style={{color:"hsl(250 10% 52%)"}}>{p.ff_uid}</span>}
                              </div>
                              <input type="number" min="0" max="99" value={p.kills||""} placeholder="0"
                                className="w-full text-center rounded-lg px-2 py-1 text-xs font-display outline-none"
                                style={{background:"hsl(255 15% 16%)",border:"1px solid hsl(260 15% 22%)",color:"hsl(270 100% 80%)"}}
                                onChange={e => {
                                  const v = Math.max(0, Math.min(99, +e.target.value||0));
                                  setBrPlayers(prev => prev.map((pl,j) => j===i ? {...pl, kills:v} : pl));
                                }}
                                disabled={brLocked}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : null}

                  {/* Proof Required */}
                  {brPlayers.length > 0 && !brLocked && (
                    <div>
                      <p className="text-[10px] font-body mb-1.5 flex items-center gap-1" style={{color:"hsl(250 10% 55%)"}}>
                        <ImagePlus className="w-3 h-3" /> Match Proof Screenshot <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
                      </p>
                      {brProofPreview ? (
                        <div className="relative rounded-xl overflow-hidden" style={{border:"1px solid hsl(120 60% 45% / 0.4)"}}>
                          <img src={brProofPreview} alt="br proof" className="w-full max-h-32 object-cover" />
                          <button onClick={() => { setBrProofFile(null); URL.revokeObjectURL(brProofPreview); setBrProofPreview(""); }}
                            className="absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center"
                            style={{background:"hsl(0 80% 55% / 0.85)"}}>
                            <X className="w-3 h-3 text-white" />
                          </button>
                        </div>
                      ) : (
                        <label htmlFor="br-proof" className="flex items-center gap-2 px-3 py-2.5 rounded-xl cursor-pointer"
                          style={{background:"hsl(255 20% 10%)",border:"2px dashed hsl(270 100% 65% / 0.35)"}}>
                          <ImagePlus className="w-4 h-4 flex-shrink-0" style={{color:"hsl(270 100% 65%)"}} />
                          <span className="font-display text-[10px]" style={{color:"hsl(270 100% 70%)"}}>UPLOAD MATCH PROOF</span>
                          <input id="br-proof" type="file" accept="image/*" className="hidden" onChange={e => {
                            const f = e.target.files?.[0]; if (!f) return;
                            setBrProofFile(f); setBrProofPreview(URL.createObjectURL(f));
                          }} />
                        </label>
                      )}
                    </div>
                  )}

                  {/* Submit + Lock + View Result buttons */}
                  {brPlayers.length > 0 && (
                    <div className="space-y-2">
                      {!brLocked && (
                        <div className="flex gap-2">
                          <button onClick={handleBrSubmit} disabled={brSubmitting || !brTourneyId || !brMatchName.trim() || !brProofFile}
                            className="flex-1 py-3 rounded-xl font-display text-xs disabled:opacity-50 flex items-center justify-center gap-2"
                            style={{background:"hsl(270 100% 65%)",color:"white"}}>
                            {brSubmitting ? <><span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving...</> : <><Save className="w-4 h-4" /> SUBMIT RESULTS</>}
                          </button>
                          {brResults.length > 0 && (
                            <button onClick={handleBrLock}
                              className="px-4 py-3 rounded-xl font-display text-xs flex items-center gap-1"
                              style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.35)"}}>
                              <Lock className="w-4 h-4" /> LOCK
                            </button>
                          )}
                        </div>
                      )}
                      {brResults.length > 0 && (
                        <button onClick={() => setBrResultsVisible(v => !v)}
                          className="w-full py-2.5 rounded-xl font-display text-xs flex items-center justify-center gap-2"
                          style={{background:"hsl(255 15% 18%)",color:"hsl(270 100% 75%)",border:"1px solid hsl(270 100% 65% / 0.3)"}}>
                          <Trophy className="w-3.5 h-3.5" /> {brResultsVisible ? "HIDE RESULT" : "VIEW RESULT"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Results table (view) */}
                {brResults.length > 0 && brResultsVisible && (
                  <div className="glass-card p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-display text-xs font-bold" style={{color:"hsl(270 100% 75%)"}}>RESULT PREVIEW</p>
                      <button onClick={() => setBrResultsVisible(false)} className="text-[10px] font-display" style={{color:"hsl(250 10% 45%)"}}>HIDE</button>
                    </div>
                    <div className="rounded-xl overflow-hidden" style={{border:"1px solid hsl(260 15% 20%)"}}>
                      <div className="grid px-3 py-1.5" style={{gridTemplateColumns:"36px 1fr 44px 44px 60px",background:"hsl(255 20% 10%)"}}>
                        {["RANK","PLAYER","KILLS","PTS","PRIZE"].map(h => (
                          <span key={h} className="text-[9px] font-display text-center" style={{color:"hsl(250 10% 50%)"}}>{h}</span>
                        ))}
                      </div>
                      {brResults.slice(0,10).map((r, i) => (
                        <div key={i} className="grid px-3 py-2 items-center border-t" style={{gridTemplateColumns:"36px 1fr 44px 44px 60px",borderColor:"hsl(260 15% 16%)"}}>
                          <span className="font-display text-xs font-bold text-center" style={{color:r.rank===1?"hsl(40 100% 65%)":r.rank<=3?"hsl(270 100% 75%)":"hsl(250 10% 55%)"}}>#{r.rank}</span>
                          <span className="font-display text-[10px] truncate" style={{color:"hsl(0 0% 90%)"}}>{r.display_name}</span>
                          <span className="text-[10px] font-body text-center" style={{color:"hsl(0 80% 70%)"}}>{r.kills}</span>
                          <span className="text-[10px] font-body text-center" style={{color:"hsl(270 100% 70%)"}}>{r.points}</span>
                          <span className="text-[10px] font-display text-center" style={{color:"hsl(120 60% 60%)"}}>C{r.prize}</span>
                        </div>
                      ))}
                      {brResults.length > 10 && (
                        <div className="py-2 text-center">
                          <span className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>+{brResults.length-10} more players</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── CS RESULT SYSTEM (Team vs Team) ─────────────── */}
        {tab === "cs" && (
          <div className="pt-2 space-y-3 pb-4">
            {!can("results.save") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Result save karne ki permission nahi hai</p>
              </div>
            ) : (
              <>
                <div className="glass-card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-display text-xs font-bold tracking-wider" style={{color:"hsl(200 100% 75%)"}}>CS / TEAM RESULT SYSTEM</p>
                    {csLocked && (
                      <span className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-display" style={{background:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                        <Lock className="w-3 h-3" /> LOCKED
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-body" style={{color:"hsl(250 10% 50%)"}}>Tournament select karo → Team A aur Team B players add karo → Kills daalo → Winner auto decide</p>

                  {/* Tournament — runtime completed, CS modes only */}
                  <div>
                    <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>
                      Tournament (Completed) <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
                      {csTourneys.length > 0 && <span className="ml-2 px-1.5 py-0.5 rounded text-[9px]" style={{background:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"}}>{csTourneys.length} available</span>}
                    </label>
                    <select className={ic} style={icStyle} value={csTourneyId} onChange={e => loadCsTournament(e.target.value)}>
                      <option value="">-- Select tournament --</option>
                      {csTourneys.map(t => <option key={t.id} value={t.id}>{t.name} ({t.mode}, {t.max_slots}v{t.max_slots})</option>)}
                    </select>
                    {tournaments.length === 0 && (
                      <p className="text-[10px] font-body mt-1 flex items-center gap-1" style={{color:"hsl(200 100% 65%)"}}>
                        <span className="inline-block w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" /> Load ho raha hai...
                      </p>
                    )}
                    {tournaments.length > 0 && csTourneys.length === 0 && (
                      <p className="text-[10px] font-body mt-1" style={{color:"hsl(40 100% 65%)"}}>⚠ Koi completed CS/Lone Wolf/Headshot tournament nahi mila — tournament ka scheduled time + 15 min baad yahan dikhega</p>
                    )}
                  </div>

                  {/* Match Name */}
                  <div>
                    <label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Match Name <span style={{color:"hsl(0 80% 70%)"}}>*required</span></label>
                    <input className={ic} style={icStyle} placeholder="e.g. CS Final, Match 3..." value={csMatchName} onChange={e=>setCsMatchName(e.target.value)} />
                  </div>

                  {/* Team size info */}
                  {csTourneyId && (
                    <div className="rounded-xl px-3 py-2" style={{background:"hsl(200 100% 55% / 0.08)",border:"1px solid hsl(200 100% 55% / 0.2)"}}>
                      <p className="text-[10px] font-body" style={{color:"hsl(200 100% 70%)"}}>Team size: {csTeamSize} player{csTeamSize>1?"s":""} per team</p>
                    </div>
                  )}
                </div>

                {/* Team A + Team B layout */}
                {csTourneyId && (
                  <div className="grid grid-cols-2 gap-2">
                    {/* Team A */}
                    <div className="glass-card p-3 space-y-2">
                      <p className="font-display text-[10px] font-bold" style={{color:"hsl(120 60% 65%)"}}>TEAM A</p>
                      <p className="text-[9px] font-body" style={{color:"hsl(250 10% 50%)"}}>Total: {csTeamA.reduce((s,p)=>s+p.kills,0)} kills</p>
                      {/* Search */}
                      {csTeamA.length < csTeamSize && (
                        <div className="relative">
                          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3" style={{color:"hsl(250 10% 45%)"}} />
                          <input className="w-full pl-6 pr-2 py-1.5 rounded-lg text-[10px] font-body outline-none"
                            style={{background:"hsl(255 15% 14%)",border:"1px solid hsl(260 15% 20%)",color:"hsl(0 0% 90%)"}}
                            placeholder="Search player..." value={csSearchA} onChange={e=>setCsSearchA(e.target.value)} />
                        </div>
                      )}
                      {csSearchFilteredA.length > 0 && (
                        <div className="rounded-lg overflow-hidden" style={{border:"1px solid hsl(260 15% 20%)"}}>
                          {csSearchFilteredA.map(p => (
                            <button key={p.id} onClick={() => { setCsTeamA(prev => [...prev, {user_id:p.id,display_name:p.display_name,ff_uid:p.ff_uid||"",kills:0}]); setCsSearchA(""); }}
                              className="w-full px-2 py-1.5 text-left text-[10px] font-display border-b last:border-b-0"
                              style={{background:"hsl(255 15% 12%)",color:"hsl(0 0% 90%)",borderColor:"hsl(260 15% 16%)"}}>
                              {p.display_name}
                            </button>
                          ))}
                        </div>
                      )}
                      {/* Team A players */}
                      {csTeamA.map((p, i) => (
                        <div key={p.user_id} className="rounded-lg p-2 space-y-1" style={{background:"hsl(120 60% 45% / 0.06)",border:"1px solid hsl(120 60% 45% / 0.15)"}}>
                          <div className="flex items-center justify-between">
                            <span className="font-display text-[10px]" style={{color:"hsl(0 0% 90%)"}}>{p.display_name}</span>
                            <button onClick={() => setCsTeamA(prev => prev.filter((_,j)=>j!==i))} className="w-4 h-4 rounded-full flex items-center justify-center" style={{background:"hsl(0 80% 55% / 0.3)"}}>
                              <X className="w-2.5 h-2.5" style={{color:"hsl(0 80% 70%)"}} />
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>Kills:</span>
                            <input type="number" min="0" max="99" value={p.kills||""} placeholder="0"
                              className="flex-1 text-center rounded px-1 py-0.5 text-[10px] outline-none"
                              style={{background:"hsl(255 15% 16%)",border:"1px solid hsl(260 15% 22%)",color:"hsl(120 60% 75%)"}}
                              onChange={e => setCsTeamA(prev => prev.map((pl,j) => j===i ? {...pl,kills:Math.max(0,+e.target.value||0)} : pl))} />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Team B */}
                    <div className="glass-card p-3 space-y-2">
                      <p className="font-display text-[10px] font-bold" style={{color:"hsl(0 80% 70%)"}}>TEAM B</p>
                      <p className="text-[9px] font-body" style={{color:"hsl(250 10% 50%)"}}>Total: {csTeamB.reduce((s,p)=>s+p.kills,0)} kills</p>
                      {csTeamB.length < csTeamSize && (
                        <div className="relative">
                          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3" style={{color:"hsl(250 10% 45%)"}} />
                          <input className="w-full pl-6 pr-2 py-1.5 rounded-lg text-[10px] font-body outline-none"
                            style={{background:"hsl(255 15% 14%)",border:"1px solid hsl(260 15% 20%)",color:"hsl(0 0% 90%)"}}
                            placeholder="Search player..." value={csSearchB} onChange={e=>setCsSearchB(e.target.value)} />
                        </div>
                      )}
                      {csSearchFilteredB.length > 0 && (
                        <div className="rounded-lg overflow-hidden" style={{border:"1px solid hsl(260 15% 20%)"}}>
                          {csSearchFilteredB.map(p => (
                            <button key={p.id} onClick={() => { setCsTeamB(prev => [...prev, {user_id:p.id,display_name:p.display_name,ff_uid:p.ff_uid||"",kills:0}]); setCsSearchB(""); }}
                              className="w-full px-2 py-1.5 text-left text-[10px] font-display border-b last:border-b-0"
                              style={{background:"hsl(255 15% 12%)",color:"hsl(0 0% 90%)",borderColor:"hsl(260 15% 16%)"}}>
                              {p.display_name}
                            </button>
                          ))}
                        </div>
                      )}
                      {csTeamB.map((p, i) => (
                        <div key={p.user_id} className="rounded-lg p-2 space-y-1" style={{background:"hsl(0 80% 55% / 0.06)",border:"1px solid hsl(0 80% 55% / 0.15)"}}>
                          <div className="flex items-center justify-between">
                            <span className="font-display text-[10px]" style={{color:"hsl(0 0% 90%)"}}>{p.display_name}</span>
                            <button onClick={() => setCsTeamB(prev => prev.filter((_,j)=>j!==i))} className="w-4 h-4 rounded-full flex items-center justify-center" style={{background:"hsl(0 80% 55% / 0.3)"}}>
                              <X className="w-2.5 h-2.5" style={{color:"hsl(0 80% 70%)"}} />
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>Kills:</span>
                            <input type="number" min="0" max="99" value={p.kills||""} placeholder="0"
                              className="flex-1 text-center rounded px-1 py-0.5 text-[10px] outline-none"
                              style={{background:"hsl(255 15% 16%)",border:"1px solid hsl(260 15% 22%)",color:"hsl(0 80% 80%)"}}
                              onChange={e => setCsTeamB(prev => prev.map((pl,j) => j===i ? {...pl,kills:Math.max(0,+e.target.value||0)} : pl))} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Winner preview */}
                {csTourneyId && csTeamA.length > 0 && csTeamB.length > 0 && (
                  <div className="glass-card p-3">
                    {(() => {
                      const aK = csTeamA.reduce((s,p)=>s+p.kills,0);
                      const bK = csTeamB.reduce((s,p)=>s+p.kills,0);
                      const winner = aK > bK ? "A" : bK > aK ? "B" : "draw";
                      return (
                        <div className="flex items-center justify-between">
                          <div className="text-center flex-1">
                            <p className="font-display text-lg font-bold" style={{color:winner==="A"?"hsl(120 60% 65%)":"hsl(250 10% 45%)"}}>{aK}</p>
                            <p className="font-display text-[10px]" style={{color:winner==="A"?"hsl(120 60% 65%)":"hsl(250 10% 45%)"}}>TEAM A {winner==="A"?"🏆":""}</p>
                          </div>
                          <div className="px-3">
                            <p className="font-display text-xs font-bold" style={{color:"hsl(270 100% 75%)"}}>VS</p>
                            {winner !== "draw" && <p className="font-display text-[9px] mt-0.5" style={{color:"hsl(120 60% 65%)"}}>WINNER: TEAM {winner.toUpperCase()}</p>}
                            {winner === "draw" && <p className="font-display text-[9px] mt-0.5" style={{color:"hsl(40 100% 65%)"}}>DRAW</p>}
                          </div>
                          <div className="text-center flex-1">
                            <p className="font-display text-lg font-bold" style={{color:winner==="B"?"hsl(0 80% 70%)":"hsl(250 10% 45%)"}}>{bK}</p>
                            <p className="font-display text-[10px]" style={{color:winner==="B"?"hsl(0 80% 70%)":"hsl(250 10% 45%)"}}>TEAM B {winner==="B"?"🏆":""}</p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Proof + Submit + Lock + View */}
                {csTourneyId && csTeamA.length > 0 && csTeamB.length > 0 && (
                  <div className="glass-card p-4 space-y-3">
                    {!csLocked && (
                      <>
                        <p className="text-[10px] font-body flex items-center gap-1" style={{color:"hsl(250 10% 55%)"}}>
                          <ImagePlus className="w-3 h-3" /> Match Proof <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
                        </p>
                        {csProofPreview ? (
                          <div className="relative rounded-xl overflow-hidden" style={{border:"1px solid hsl(120 60% 45% / 0.4)"}}>
                            <img src={csProofPreview} alt="cs proof" className="w-full max-h-32 object-cover" />
                            <button onClick={() => { setCsProofFile(null); URL.revokeObjectURL(csProofPreview); setCsProofPreview(""); }}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center"
                              style={{background:"hsl(0 80% 55% / 0.85)"}}>
                              <X className="w-3 h-3 text-white" />
                            </button>
                          </div>
                        ) : (
                          <label htmlFor="cs-proof" className="flex items-center gap-2 px-3 py-2.5 rounded-xl cursor-pointer"
                            style={{background:"hsl(255 20% 10%)",border:"2px dashed hsl(200 100% 55% / 0.35)"}}>
                            <ImagePlus className="w-4 h-4" style={{color:"hsl(200 100% 65%)"}} />
                            <span className="font-display text-[10px]" style={{color:"hsl(200 100% 70%)"}}>UPLOAD MATCH PROOF</span>
                            <input id="cs-proof" type="file" accept="image/*" className="hidden" onChange={e => {
                              const f = e.target.files?.[0]; if (!f) return;
                              setCsProofFile(f); setCsProofPreview(URL.createObjectURL(f));
                            }} />
                          </label>
                        )}
                        <div className="flex gap-2">
                          <button onClick={handleCsSubmit}
                            disabled={csSubmitting || !csTourneyId || !csMatchName.trim() || !csProofFile || csTeamA.length===0 || csTeamB.length===0}
                            className="flex-1 py-3 rounded-xl font-display text-xs disabled:opacity-50 flex items-center justify-center gap-2"
                            style={{background:"hsl(200 100% 55%)",color:"white"}}>
                            {csSubmitting ? <><span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving...</> : <><Save className="w-4 h-4" /> SAVE CS RESULT</>}
                          </button>
                          {csResults.length > 0 && (
                            <button onClick={handleCsLock}
                              className="px-4 py-3 rounded-xl font-display text-xs flex items-center gap-1"
                              style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.35)"}}>
                              <Lock className="w-4 h-4" /> LOCK
                            </button>
                          )}
                        </div>
                      </>
                    )}
                    {csResults.length > 0 && (
                      <button onClick={() => setCsResultsVisible(v => !v)}
                        className="w-full py-2.5 rounded-xl font-display text-xs flex items-center justify-center gap-2"
                        style={{background:"hsl(255 15% 18%)",color:"hsl(200 100% 75%)",border:"1px solid hsl(200 100% 55% / 0.3)"}}>
                        <Trophy className="w-3.5 h-3.5" /> {csResultsVisible ? "HIDE RESULT" : "VIEW RESULT"}
                      </button>
                    )}
                  </div>
                )}

                {/* CS View Result */}
                {csResults.length > 0 && csResultsVisible && (
                  <div className="glass-card p-4 space-y-2">
                    <p className="font-display text-xs font-bold" style={{color:"hsl(200 100% 75%)"}}>CS RESULT PREVIEW</p>
                    {(["A","B"] as const).map(team => {
                      const teamPlayers = csResults.filter(r => r.team === team);
                      const totalKills = teamPlayers.reduce((s,p)=>s+p.kills,0);
                      const otherKills = csResults.filter(r => r.team !== team).reduce((s,p)=>s+p.kills,0);
                      const isWinner = totalKills > otherKills;
                      return (
                        <div key={team} className="rounded-xl p-3 space-y-2" style={{background: team==="A" ? "hsl(120 60% 45% / 0.07)" : "hsl(0 80% 55% / 0.07)", border: `1px solid ${team==="A"?"hsl(120 60% 45% / 0.2)":"hsl(0 80% 55% / 0.2)"}`}}>
                          <div className="flex items-center justify-between">
                            <p className="font-display text-[10px] font-bold" style={{color:team==="A"?"hsl(120 60% 65%)":"hsl(0 80% 70%)"}}>
                              TEAM {team} {isWinner ? "🏆 WINNER" : ""}
                            </p>
                            <p className="font-display text-xs font-bold" style={{color:team==="A"?"hsl(120 60% 65%)":"hsl(0 80% 70%)"}}>{totalKills} kills</p>
                          </div>
                          {teamPlayers.map((p, i) => (
                            <div key={i} className="flex items-center justify-between text-[10px]">
                              <span className="font-display" style={{color:"hsl(0 0% 85%)"}}>{p.display_name}</span>
                              <span className="font-body" style={{color:"hsl(0 80% 70%)"}}>{p.kills}K</span>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── KYC ────────────────────────────────────────── */}
        {tab === "kyc" && (
          <div className="pt-2 space-y-2 pb-4">
            {/* KYC Summary */}
            <div className="glass-card p-3 flex items-center gap-3">
              <div className="flex-1 text-center">
                <p className="font-display text-lg font-bold" style={{color:"hsl(120 60% 60%)"}}>{kycAllUsers.filter(u=>u.kyc_status==="verified").length}</p>
                <p className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>VERIFIED</p>
              </div>
              <div className="flex-1 text-center">
                <p className="font-display text-lg font-bold" style={{color:"hsl(45 100% 65%)"}}>{kycUsers.length}</p>
                <p className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>PENDING</p>
              </div>
              <div className="flex-1 text-center">
                <p className="font-display text-lg font-bold" style={{color:"hsl(0 80% 65%)"}}>{kycAllUsers.filter(u=>u.kyc_status==="rejected").length}</p>
                <p className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>REJECTED</p>
              </div>
            </div>

            {/* Search box — only KYC'd users appear */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{color:"hsl(250 10% 45%)"}} />
              <input
                className={ic} style={{...icStyle, paddingLeft:"2rem"}}
                placeholder="KYC user search karo (naam, email, UPI)..."
                value={kycSearch}
                onChange={e => setKycSearch(e.target.value)}
              />
            </div>

            {/* Approve-all pending */}
            {kycUsers.length > 1 && can("kyc.verify") && !kycSearch.trim() && (
              <button
                onClick={async () => {
                  if (!confirm(`Saare ${kycUsers.length} pending KYC requests approve karo?`)) return;
                  for (const u of kycUsers) {
                    try { await kycApi.adminApprove(u.id); } catch { /* continue */ }
                  }
                  showMsg(`${kycUsers.length} KYC requests approved!`);
                  await fetchAll();
                }}
                className="w-full py-2.5 rounded-xl font-display text-xs font-bold tracking-wider flex items-center justify-center gap-2"
                style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 65%)",border:"1px solid hsl(120 60% 45% / 0.35)"}}>
                <CheckCircle className="w-4 h-4" /> APPROVE ALL PENDING ({kycUsers.length})
              </button>
            )}

            {/* KYC user list — filtered by search, only kyc_status != none */}
            {(() => {
              const q = kycSearch.toLowerCase().trim();
              const list = q
                ? kycAllUsers.filter(u =>
                    u.display_name?.toLowerCase().includes(q) ||
                    u.email?.toLowerCase().includes(q) ||
                    u.bank_upi_id?.toLowerCase().includes(q) ||
                    u.ff_uid?.toLowerCase().includes(q)
                  )
                : kycAllUsers;
              if (list.length === 0) return (
                <div className="glass-card p-8 text-center">
                  <p className="font-body text-sm" style={{color:"hsl(250 10% 55%)"}}>
                    {q ? "Koi match nahi mila" : "Abhi tak kisi ne KYC nahi kiya"}
                  </p>
                </div>
              );
              return list.map(u => (
                <div key={u.id} className="glass-card p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{u.display_name}</p>
                        <span className="px-1.5 py-0.5 rounded text-[8px] font-display font-bold" style={{
                          background: u.kyc_status==="verified" ? "hsl(120 60% 45% / 0.2)" : u.kyc_status==="pending" ? "hsl(45 100% 55% / 0.2)" : "hsl(0 80% 55% / 0.2)",
                          color: u.kyc_status==="verified" ? "hsl(120 60% 65%)" : u.kyc_status==="pending" ? "hsl(45 100% 65%)" : "hsl(0 80% 70%)",
                          border: `1px solid ${u.kyc_status==="verified" ? "hsl(120 60% 45% / 0.4)" : u.kyc_status==="pending" ? "hsl(45 100% 55% / 0.4)" : "hsl(0 80% 55% / 0.3)"}`,
                        }}>
                          {u.kyc_status.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>{u.email}</p>
                      <p className="text-[10px] font-body" style={{color:"hsl(250 10% 45%)"}}>FF UID: {u.ff_uid||"—"}</p>
                      {(u.bank_first_name||u.bank_last_name) && (
                        <p className="text-[10px] font-body mt-0.5" style={{color:"hsl(250 10% 55%)"}}>
                          Name: {[u.bank_first_name, u.bank_last_name].filter(Boolean).join(" ")}
                        </p>
                      )}
                      {u.bank_upi_id && (
                        <p className="text-[10px] font-body" style={{color:"hsl(200 100% 65%)"}}>UPI: {u.bank_upi_id}</p>
                      )}
                    </div>
                    {u.bank_qr_url && (
                      <button onClick={()=>setKycQrModal({name:u.display_name, url:u.bank_qr_url!})}
                        className="flex-shrink-0 w-12 h-12 rounded-lg overflow-hidden border"
                        style={{borderColor:"hsl(270 100% 65% / 0.4)"}}>
                        <img src={u.bank_qr_url} alt="QR" className="w-full h-full object-cover" />
                      </button>
                    )}
                  </div>
                  {u.kyc_status === "pending" && (
                    <div className="flex gap-2">
                      {can("kyc.verify") ? (
                        <button onClick={()=>handleKycApprove(u.id)} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 60%)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                          <CheckCircle className="w-3 h-3"/> APPROVE
                        </button>
                      ) : <NoPerm label="APPROVE" />}
                      {can("kyc.reject") ? (
                        <button onClick={()=>handleKycReject(u.id)} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                          <XCircle className="w-3 h-3"/> REJECT
                        </button>
                      ) : <NoPerm label="REJECT" />}
                    </div>
                  )}
                </div>
              ));
            })()}
          </div>
        )}

        {/* ── REPORTS ────────────────────────────────────── */}
        {tab === "reports" && (
          <div className="pt-2 space-y-2 pb-4">
            {reports.length===0 ? (
              <div className="glass-card p-8 text-center"><p className="font-body text-sm" style={{color:"hsl(250 10% 55%)"}}>No reports</p></div>
            ) : reports.map(r => (
              <div key={r.id} className="glass-card p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>Reported UID: {r.reported_uid}</p>
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>By: {r.reporter_name}</p>
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 45%)"}}>{r.reason}</p>
                  </div>
                  {statusBadge(r.status)}
                </div>
                {r.status==="pending" && can("report.review") && (
                  <div className="flex gap-2">
                    <button onClick={()=>handleReportUpdate(r.id,"reviewed")} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 60%)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                      <CheckCircle className="w-3 h-3"/> REVIEWED
                    </button>
                    <button onClick={()=>handleReportUpdate(r.id,"dismissed")} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                      <XCircle className="w-3 h-3"/> DISMISS
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── NOTIFY ─────────────────────────────────────── */}
        {tab === "notify" && (
          <div className="pt-2 space-y-3 pb-4">
            {!can("notification.broadcast") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Notification bhejne ki permission nahi hai</p>
              </div>
            ) : (
              <div className="glass-card p-4 space-y-3">
                <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>SEND NOTIFICATION</p>
                <div className="flex gap-2">
                  {(["all","user","tournament"] as NotifyTarget[]).map(t => (
                    <button key={t} onClick={() => setNotifyTarget(t)} className="flex-1 py-2 rounded-xl font-display text-[10px]" style={notifyTarget===t?{background:"hsl(270 100% 65%)",color:"white"}:{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>
                      {t.toUpperCase()}
                    </button>
                  ))}
                </div>
                {notifyTarget === "user" && (
                  <>
                    {/* Selected tags */}
                    {notifySelectedIds.length > 0 && (
                      <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                        {notifySelectedIds.map(id => {
                          const pl = players.find(p => p.id === id);
                          return (
                            <span key={id} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-display"
                              style={{background:"hsl(270 100% 65% / 0.2)",border:"1px solid hsl(270 100% 65% / 0.4)",color:"hsl(270 100% 80%)"}}>
                              {pl?.display_name || id}
                              <button onClick={() => toggleNotifySelected(id)} style={{color:"hsl(270 100% 65%)"}}>
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {/* Live search input */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{color:"hsl(250 10% 45%)"}} />
                      <input className={ic} style={{...icStyle,paddingLeft:"2rem"}} placeholder="Player naam khojo..."
                        value={notifySearch} onChange={e => setNotifySearch(e.target.value)} />
                    </div>
                    {notifySearchFiltered.length > 0 && (
                      <div className="rounded-xl overflow-hidden" style={{border:"1px solid hsl(260 15% 22%)"}}>
                        {notifySearchFiltered.map(p => (
                          <button key={p.id}
                            onClick={() => { toggleNotifySelected(p.id); setNotifySearch(""); }}
                            className="w-full px-3 py-2 flex items-center gap-2 text-left transition-colors"
                            style={{background: notifySelectedIds.includes(p.id) ? "hsl(270 100% 65% / 0.15)" : "hsl(255 15% 12%)"}}>
                            <span className="font-display text-xs flex-1" style={{color:"hsl(0 0% 90%)"}}>{p.display_name}</span>
                            {notifySelectedIds.includes(p.id) && <CheckCircle className="w-3 h-3" style={{color:"hsl(270 100% 65%)"}} />}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>{notifySelectedIds.length} player(s) selected</p>
                  </>
                )}
                {notifyTarget === "tournament" && (
                  <select className={ic} style={icStyle} value={notifyTourneyId} onChange={e=>setNotifyTourneyId(e.target.value)}>
                    <option value="">Select tournament...</option>
                    {tournaments.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                )}
                <input className={ic} style={icStyle} placeholder="Title" value={notifyTitle} onChange={e=>setNotifyTitle(e.target.value)} />
                <textarea className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none resize-none" style={{...icStyle,minHeight:"64px"}}
                  placeholder="Message..." value={notifyBody} onChange={e=>setNotifyBody(e.target.value)} rows={2} />
                <button onClick={handleSendNotification} disabled={notifySending} className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2 disabled:opacity-50" style={{background:"hsl(270 100% 65%)",color:"white"}}>
                  {notifySending ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send className="w-4 h-4"/>}
                  {notifySending ? "Sending..." : "SEND"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── GAME ID VERIFICATION ────────────────────────── */}
        {tab === "gameid" && (
          <div className="pt-2 space-y-3 pb-4">
            {/* Sub-tabs */}
            <div className="flex gap-2">
              {([
                { id: "verif" as const, label: `NEW VERIF${gameIdVerifReqs.filter(r=>r.status==="pending").length > 0 ? ` (${gameIdVerifReqs.filter(r=>r.status==="pending").length})` : ""}` },
                { id: "changes" as const, label: `CHANGES${gameIdChangeReqs.filter(r=>r.status==="pending").length > 0 ? ` (${gameIdChangeReqs.filter(r=>r.status==="pending").length})` : ""}` },
              ]).map(st => (
                <button key={st.id} onClick={() => setGameIdSubTab(st.id)}
                  className="flex-1 py-2 rounded-xl font-display text-[10px] tracking-wide"
                  style={gameIdSubTab === st.id
                    ? { background: "hsl(270 100% 65%)", color: "white" }
                    : { background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }
                  }>
                  {st.label}
                </button>
              ))}
              <button onClick={fetchGameIdRequests} className="px-3 py-2 rounded-xl font-display text-[10px]"
                style={{ background: "hsl(255 15% 15%)", color: "hsl(270 100% 65%)" }}>
                ↻
              </button>
            </div>

            {gameIdMsg && (
              <div className="glass-card p-3 text-center">
                <p className="text-[11px] font-body" style={{ color: "hsl(0 80% 68%)" }}>{gameIdMsg}</p>
              </div>
            )}

            {gameIdLoading ? (
              <div className="flex justify-center py-8">
                <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
              </div>
            ) : gameIdSubTab === "verif" ? (
              <>
                {gameIdVerifReqs.length === 0 ? (
                  <div className="glass-card p-8 text-center">
                    <ShieldCheck className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 40%)" }} />
                    <p className="font-body text-sm" style={{ color: "hsl(250 10% 55%)" }}>No verification requests</p>
                  </div>
                ) : gameIdVerifReqs.map(req => (
                  <div key={req.id} className="glass-card p-4 space-y-3">
                    {/* User info */}
                    <div className="flex items-center gap-3">
                      {req.user_photo ? (
                        <img src={req.user_photo} alt="" className="w-10 h-10 rounded-full object-cover" />
                      ) : (
                        <div className="w-10 h-10 rounded-full flex items-center justify-center font-display text-sm font-bold"
                          style={{ background: "hsl(270 100% 65% / 0.2)", color: "hsl(270 100% 70%)" }}>
                          {(req.user_name || "?")[0].toUpperCase()}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-display text-xs font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>{req.user_name}</p>
                        <p className="text-[10px] font-body truncate" style={{ color: "hsl(250 10% 50%)" }}>{req.user_email}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] font-display px-2 py-0.5 rounded-full"
                          style={req.status === "pending"
                            ? { background: "hsl(40 100% 55% / 0.2)", color: "hsl(40 100% 65%)" }
                            : req.status === "approved"
                              ? { background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)" }
                              : { background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)" }
                          }>
                          {req.status.toUpperCase()}
                        </span>
                        <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 40%)" }}>
                          {new Date(req.created_at).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                    </div>

                    {/* Submitted details */}
                    <div className="rounded-xl p-3 space-y-1.5" style={{ background: "hsl(255 15% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-body" style={{ color: "hsl(250 10% 50%)" }}>Free Fire UID</span>
                        <span className="font-display text-xs font-bold" style={{ color: "hsl(270 100% 75%)" }}>{req.ff_uid}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-body" style={{ color: "hsl(250 10% 50%)" }}>In-Game Name</span>
                        <span className="font-display text-xs" style={{ color: "hsl(0 0% 90%)" }}>{req.ff_name}</span>
                      </div>
                      {req.proof_url && (
                        <a href={req.proof_url} target="_blank" rel="noopener noreferrer"
                          className="flex items-center gap-1 text-[10px] font-body mt-1"
                          style={{ color: "hsl(200 100% 65%)" }}>
                          <ExternalLink className="w-3 h-3" /> Proof Screenshot
                        </a>
                      )}
                    </div>

                    {/* Action buttons */}
                    {req.status === "pending" && can("kyc.verify") && (
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            setGameIdMsg("");
                            try {
                              await gameIdApi.admin.approveVerification(req.id);
                              await fetchGameIdRequests();
                            } catch (e) { setGameIdMsg((e as Error).message); }
                          }}
                          className="flex-1 py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5"
                          style={{ background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)", border: "1px solid hsl(120 60% 45% / 0.3)" }}>
                          <CheckCircle className="w-3.5 h-3.5" /> APPROVE
                        </button>
                        <button
                          onClick={() => setGameIdRejectModal({ kind: "verif", id: req.id, name: req.user_name })}
                          className="flex-1 py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5"
                          style={{ background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)", border: "1px solid hsl(0 80% 55% / 0.3)" }}>
                          <XCircle className="w-3.5 h-3.5" /> REJECT
                        </button>
                      </div>
                    )}

                    {req.reject_reason && (
                      <p className="text-[10px] font-body px-1" style={{ color: "hsl(0 70% 68%)" }}>
                        Reject reason: {req.reject_reason}
                      </p>
                    )}
                  </div>
                ))}
              </>
            ) : (
              <>
                {gameIdChangeReqs.length === 0 ? (
                  <div className="glass-card p-8 text-center">
                    <ShieldCheck className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 40%)" }} />
                    <p className="font-body text-sm" style={{ color: "hsl(250 10% 55%)" }}>No change requests</p>
                  </div>
                ) : gameIdChangeReqs.map(req => (
                  <div key={req.id} className="glass-card p-4 space-y-3">
                    {/* User info */}
                    <div className="flex items-center gap-3">
                      {req.user_photo ? (
                        <img src={req.user_photo} alt="" className="w-10 h-10 rounded-full object-cover" />
                      ) : (
                        <div className="w-10 h-10 rounded-full flex items-center justify-center font-display text-sm font-bold"
                          style={{ background: "hsl(270 100% 65% / 0.2)", color: "hsl(270 100% 70%)" }}>
                          {(req.user_name || "?")[0].toUpperCase()}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-display text-xs font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>{req.user_name}</p>
                        <p className="text-[10px] font-body truncate" style={{ color: "hsl(250 10% 50%)" }}>{req.user_email}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] font-display px-2 py-0.5 rounded-full"
                          style={req.status === "pending"
                            ? { background: "hsl(40 100% 55% / 0.2)", color: "hsl(40 100% 65%)" }
                            : req.status === "approved"
                              ? { background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)" }
                              : { background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)" }
                          }>
                          {req.status.toUpperCase()}
                        </span>
                        <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 40%)" }}>
                          Fee: C{req.fee_amount} {req.payment_status === "paid" ? "✓" : ""}
                        </p>
                      </div>
                    </div>

                    {/* Old → New UID */}
                    <div className="rounded-xl p-3 space-y-2" style={{ background: "hsl(255 15% 12%)", border: "1px solid hsl(260 15% 18%)" }}>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 text-center">
                          <p className="text-[9px] font-body mb-0.5" style={{ color: "hsl(250 10% 50%)" }}>OLD UID</p>
                          <p className="font-display text-xs" style={{ color: "hsl(0 80% 70%)" }}>{req.old_uid || "—"}</p>
                          <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>{req.old_name || "—"}</p>
                        </div>
                        <span style={{ color: "hsl(250 10% 40%)" }}>→</span>
                        <div className="flex-1 text-center">
                          <p className="text-[9px] font-body mb-0.5" style={{ color: "hsl(250 10% 50%)" }}>NEW UID</p>
                          <p className="font-display text-xs" style={{ color: "hsl(120 60% 60%)" }}>{req.new_uid}</p>
                          <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 45%)" }}>{req.new_name}</p>
                        </div>
                      </div>
                    </div>

                    {req.status === "pending" && can("kyc.verify") && (
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            setGameIdMsg("");
                            try {
                              await gameIdApi.admin.approveChange(req.id);
                              await fetchGameIdRequests();
                            } catch (e) { setGameIdMsg((e as Error).message); }
                          }}
                          className="flex-1 py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5"
                          style={{ background: "hsl(120 60% 45% / 0.2)", color: "hsl(120 60% 60%)", border: "1px solid hsl(120 60% 45% / 0.3)" }}>
                          <CheckCircle className="w-3.5 h-3.5" /> APPROVE
                        </button>
                        <button
                          onClick={() => setGameIdRejectModal({ kind: "change", id: req.id, name: req.user_name })}
                          className="flex-1 py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5"
                          style={{ background: "hsl(0 80% 55% / 0.2)", color: "hsl(0 80% 70%)", border: "1px solid hsl(0 80% 55% / 0.3)" }}>
                          <XCircle className="w-3.5 h-3.5" /> REJECT
                        </button>
                      </div>
                    )}

                    {req.reject_reason && (
                      <p className="text-[10px] font-body px-1" style={{ color: "hsl(0 70% 68%)" }}>
                        Reject reason: {req.reject_reason}
                      </p>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ── AUDIT LOG ──────────────────────────────────── */}
        {tab === "audit" && (() => {
          // ── Audit category classifier ────────────────────────────
          const getAuditCat = (action: string) => {
            const a = (action || "").toLowerCase();
            if (a.includes("deposit") || a.includes("withdrawal") || a.includes("wallet") || a.includes("bonus") || a.includes("prize") || a.includes("refund") || a.includes("credit") || a.includes("debit") || a.includes("manual_wallet") || a.includes("payout")) return "wallet";
            if (a.includes("tournament") || a.includes("match") || a.includes("room") || a.includes("slot") || a.includes("entry_fee") || a.includes("prize_change") || a.includes("cancel_match")) return "tournament";
            if (a.includes("signup") || a.includes("username") || a.includes("profile") || a.includes("avatar") || a.includes("kyc") || a.includes("game_id") || a.includes("uid_change") || a.includes("account_delete")) return "user";
            if (a.includes("ban") || a.includes("mute") || a.includes("spam") || a.includes("security") || a.includes("login_fail") || a.includes("device") || a.includes("fraud") || a.includes("suspicious")) return "suspicious";
            if (a.includes("approve") || a.includes("reject") || a.includes("role") || a.includes("setting") || a.includes("admin") || a.includes("permission")) return "admin";
            if (a.includes("result") || a.includes("kill") || a.includes("completed") || a.includes("result_lock") || a.includes("score") || a.includes("leaderboard")) return "match";
            if (a.includes("notif") || a.includes("announce") || a.includes("push") || a.includes("alert") || a.includes("broadcast")) return "notification";
            return "system";
          };
          const getSeverity = (action: string) => {
            const a = (action || "").toLowerCase();
            if (a.includes("ban") || a.includes("fraud") || a.includes("delete") || a.includes("account_delete") || a.includes("spam") || a.includes("reject")) return { label: "HIGH", color: "hsl(0 80% 65%)", bg: "hsl(0 80% 65% / 0.15)" };
            if (a.includes("approve") || a.includes("cancel") || a.includes("role") || a.includes("credit") || a.includes("debit") || a.includes("manual") || a.includes("prize")) return { label: "MEDIUM", color: "hsl(40 100% 65%)", bg: "hsl(40 100% 65% / 0.12)" };
            return { label: "LOW", color: "hsl(120 60% 55%)", bg: "hsl(120 60% 55% / 0.1)" };
          };
          const catConfig: Record<string, { label: string; color: string; bg: string; emoji: string }> = {
            all:          { label: "ALL",        color: "hsl(270 100% 70%)", bg: "hsl(270 100% 65% / 0.15)", emoji: "📋" },
            wallet:       { label: "WALLET",     color: "hsl(120 60% 60%)", bg: "hsl(120 60% 60% / 0.12)", emoji: "💰" },
            tournament:   { label: "TOURNEY",    color: "hsl(45 100% 65%)", bg: "hsl(45 100% 65% / 0.12)", emoji: "🏆" },
            user:         { label: "USER",       color: "hsl(200 100% 65%)", bg: "hsl(200 100% 65% / 0.12)", emoji: "👤" },
            admin:        { label: "ADMIN",      color: "hsl(270 60% 75%)", bg: "hsl(270 60% 75% / 0.12)", emoji: "⚡" },
            match:        { label: "MATCH",      color: "hsl(160 60% 60%)", bg: "hsl(160 60% 60% / 0.12)", emoji: "🎯" },
            notification: { label: "NOTIF",      color: "hsl(30 100% 65%)", bg: "hsl(30 100% 65% / 0.12)", emoji: "📢" },
            suspicious:   { label: "SECURITY",   color: "hsl(0 80% 65%)",   bg: "hsl(0 80% 65% / 0.12)",   emoji: "🔐" },
            system:       { label: "SYSTEM",     color: "hsl(250 10% 55%)", bg: "hsl(250 10% 55% / 0.10)", emoji: "⚙️" },
          };
          const filtered = auditLogs.filter(l => {
            const catMatch = auditCat === "all" || getAuditCat(l.action) === auditCat;
            const textMatch = !auditFilter || (l.action?.toLowerCase().includes(auditFilter.toLowerCase()) || l.note?.toLowerCase().includes(auditFilter.toLowerCase()) || l.admin_name?.toLowerCase().includes(auditFilter.toLowerCase()));
            const fromMatch = !auditFrom || l.created_at >= auditFrom;
            const toMatch = !auditTo || l.created_at <= auditTo + "T23:59:59.999Z";
            return catMatch && textMatch && fromMatch && toMatch;
          });
          // Category counts
          const counts: Record<string, number> = { all: auditLogs.length };
          auditLogs.forEach(l => { const c = getAuditCat(l.action); counts[c] = (counts[c] || 0) + 1; });

          return (
          <div className="pt-2 pb-4 space-y-3">
            {!can("audit.view") ? (
              <div className="glass-card p-6 text-center">
                <Lock className="w-8 h-8 mx-auto mb-3" style={{color:"hsl(250 10% 40%)"}} />
                <p className="font-display text-xs" style={{color:"hsl(250 10% 55%)"}}>Audit log dekhne ki permission nahi hai</p>
              </div>
            ) : (
              <>
                {/* ── Header stats ── */}
                <div className="glass-card p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-display text-xs font-bold tracking-wider" style={{color:"hsl(270 100% 75%)"}}>🛡️ ACTIVITY CONTROL CENTER</p>
                    <button onClick={fetchAuditLogs} className="flex items-center gap-1 px-2 py-1 rounded-lg font-display text-[9px]" style={{background:"hsl(270 100% 65% / 0.15)",color:"hsl(270 100% 70%)"}}>
                      <RefreshCw className="w-2.5 h-2.5" /> REFRESH
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: "Total Logs", val: auditLogs.length, color: "hsl(270 100% 70%)" },
                      { label: "Wallet", val: counts["wallet"] || 0, color: "hsl(120 60% 60%)" },
                      { label: "Security", val: counts["suspicious"] || 0, color: "hsl(0 80% 65%)" },
                      { label: "Admin", val: counts["admin"] || 0, color: "hsl(45 100% 65%)" },
                    ].map(s => (
                      <div key={s.label} className="rounded-xl p-2 text-center" style={{background:"hsl(255 15% 13%)"}}>
                        <p className="font-display text-sm font-bold" style={{color:s.color}}>{s.val}</p>
                        <p className="text-[8px] font-body" style={{color:"hsl(250 10% 45%)"}}>{s.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* ── Category filter tabs ── */}
                <div className="flex gap-1.5 overflow-x-auto pb-1" style={{scrollbarWidth:"none"}}>
                  {(["all","wallet","tournament","user","admin","match","notification","suspicious"] as const).map(cat => {
                    const cfg = catConfig[cat];
                    const isActive = auditCat === cat;
                    return (
                      <button key={cat} onClick={() => setAuditCat(cat)}
                        className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-display text-[9px] font-bold tracking-wider"
                        style={isActive ? {background:cfg.color,color:"hsl(250 25% 8%)"} : {background:"hsl(255 15% 14%)",color:"hsl(250 10% 55%)"}}>
                        <span>{cfg.emoji}</span> {cfg.label}
                        {counts[cat] !== undefined && <span className="px-1 rounded-full text-[8px]" style={{background: isActive ? "rgba(0,0,0,0.2)" : "hsl(255 15% 20%)"}}>{counts[cat] || 0}</span>}
                      </button>
                    );
                  })}
                </div>

                {/* ── Text search ── */}
                <input className={ic} style={icStyle} placeholder="🔍 Search action, note, admin..." value={auditFilter} onChange={e=>setAuditFilter(e.target.value)} />

                {/* ── Date/time filters ── */}
                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <label className="text-[9px] font-body block mb-0.5" style={{color:"hsl(250 10% 45%)"}}>From Date</label>
                    <input type="date" className={ic} style={{...icStyle, padding:"5px 8px", fontSize:"10px"}} value={auditFrom} onChange={e => setAuditFrom(e.target.value)} />
                  </div>
                  <div className="flex-1">
                    <label className="text-[9px] font-body block mb-0.5" style={{color:"hsl(250 10% 45%)"}}>To Date</label>
                    <input type="date" className={ic} style={{...icStyle, padding:"5px 8px", fontSize:"10px"}} value={auditTo} onChange={e => setAuditTo(e.target.value)} />
                  </div>
                  {(auditFrom || auditTo) && (
                    <button onClick={() => { setAuditFrom(""); setAuditTo(""); }}
                      className="px-2 py-1.5 rounded-lg font-display text-[9px] whitespace-nowrap"
                      style={{background:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                      ✕ Clear
                    </button>
                  )}
                </div>

                {/* ── Live update indicator ── */}
                <p className="text-[9px] font-body px-1 flex items-center gap-1" style={{color:"hsl(250 10% 45%)"}}>
                  <span className="w-1.5 h-1.5 rounded-full inline-block live-pulse" style={{background:"hsl(120 60% 55%)"}} />
                  {filtered.length} log{filtered.length !== 1 ? "s" : ""} {auditCat !== "all" ? `in ${catConfig[auditCat]?.label}` : "total"}{auditFilter ? ` matching "${auditFilter}"` : ""}{(auditFrom || auditTo) ? ` (date filtered)` : ""} — auto-refreshes every 30s
                </p>

                {/* ── Log cards ── */}
                {auditLoading ? (
                  <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 rounded-full animate-spin" style={{borderColor:"hsl(270 100% 65%)",borderTopColor:"transparent"}} /></div>
                ) : filtered.length === 0 ? (
                  <div className="glass-card p-8 text-center">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-30" style={{color:"hsl(250 10% 55%)"}} />
                    <p className="text-xs font-body" style={{color:"hsl(250 10% 50%)"}}>Koi log nahi mila</p>
                  </div>
                ) : filtered.map(l => {
                  const cat = getAuditCat(l.action);
                  const cfg = catConfig[cat] || catConfig["system"];
                  const sev = getSeverity(l.action);
                  return (
                    <div key={l.id} className="rounded-xl p-3 space-y-1.5" style={{background:"hsl(255 15% 11%)",border:`1px solid ${cfg.color}28`}}>
                      {/* Top row: category badge + action + severity */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span className="text-sm flex-shrink-0">{cfg.emoji}</span>
                          <div className="min-w-0">
                            <p className="font-display text-[10px] font-bold truncate" style={{color:cfg.color}}>{l.action.replace(/_/g," ").toUpperCase()}</p>
                            <div className="flex items-center gap-1 mt-0.5">
                              <span className="px-1.5 py-0.5 rounded-full font-display text-[8px] font-bold" style={{background:cfg.bg,color:cfg.color}}>{cfg.label}</span>
                              <span className="px-1.5 py-0.5 rounded-full font-display text-[8px] font-bold" style={{background:sev.bg,color:sev.color}}>{sev.label}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-[8px] font-body" style={{color:"hsl(250 10% 40%)"}}>{new Date(l.created_at).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</p>
                        </div>
                      </div>
                      {/* Admin who performed action */}
                      {l.admin_name && (
                        <div className="flex items-center gap-1">
                          <Shield className="w-2.5 h-2.5 flex-shrink-0" style={{color:"hsl(270 60% 65%)"}} />
                          <p className="text-[9px] font-body" style={{color:"hsl(270 60% 70%)"}}>{l.admin_name}</p>
                        </div>
                      )}
                      {/* Target ID */}
                      {l.target_id && (
                        <div className="flex items-center gap-1">
                          <p className="text-[8px] font-body font-mono" style={{color:"hsl(200 100% 65% / 0.6)"}}>ID: {l.target_id.slice(0,20)}…</p>
                        </div>
                      )}
                      {/* Note / detail */}
                      {l.note && (
                        <div className="rounded-lg px-2 py-1.5" style={{background:"hsl(255 15% 8%)"}}>
                          <p className="text-[9px] font-body leading-relaxed" style={{color:"hsl(250 10% 60%)"}}>{l.note}</p>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* ── Explanation cards for missing categories ── */}
                {auditCat !== "all" && counts[auditCat] === 0 && !auditLoading && (
                  <div className="rounded-xl p-4 text-center" style={{background:"hsl(255 15% 10%)",border:"1px solid hsl(255 15% 18%)"}}>
                    <p className="text-2xl mb-1">{catConfig[auditCat]?.emoji}</p>
                    <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 80%)"}}>Abhi tak koi {catConfig[auditCat]?.label} log nahi</p>
                    <p className="text-[9px] font-body mt-1" style={{color:"hsl(250 10% 45%)"}}>Jab bhi is category ka action hoga, yahan automatically record ho jayega</p>
                  </div>
                )}
              </>
            )}
          </div>
          );
        })()}

        {/* ── CUSTOM GAME MODES ──────────────────────────────── */}
        {tab === "modes" && (
          <div className="pt-2 space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 90%)"}}>CUSTOM GAME MODES</p>
              <button
                onClick={() => {
                  setModeEditing(null);
                  setModeForm({ name: "", label: "", color: "#A855F7", icon_emoji: "🎮", is_active: true, sort_order: modes.length });
                  setModeShowForm(true);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-display text-[10px] tracking-wider"
                style={{background:"hsl(270 100% 65%)",color:"white"}}
              >
                <Plus className="w-3 h-3" /> ADD MODE
              </button>
            </div>

            {modesMsg && (
              <div className="px-4 py-2 rounded-xl text-xs font-body" style={{background:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)"}}>
                {modesMsg}
              </div>
            )}

            <div className="rounded-xl px-4 py-3 text-xs font-body" style={{background:"hsl(270 100% 65% / 0.1)",border:"1px solid hsl(270 100% 65% / 0.25)",color:"hsl(250 15% 72%)"}}>
              Yahan add kiye gaye modes <strong style={{color:"hsl(270 100% 80%)"}}>Home Screen → MORE</strong> mein dikhenge. Tournament ka <code style={{color:"hsl(200 100% 70%)"}}>mode</code> field iske <strong>name</strong> se match karna chahiye.
            </div>

            {modeShowForm && (
              <div className="glass-card rounded-2xl p-4 space-y-3">
                <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 90%)"}}>{modeEditing ? "EDIT MODE" : "NEW MODE"}</p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <p className="text-[9px] font-display mb-1" style={{color:"hsl(250 10% 55%)"}}>DISPLAY NAME <span style={{color:"hsl(250 10% 40%)"}}>— shown to players on home screen</span></p>
                    <input className={ic} style={icStyle} placeholder="e.g. Headshot 2.0"
                      value={modeForm.label}
                      onChange={e => {
                        const label = e.target.value;
                        const autoKey = label.trim().toLowerCase().replace(/\s+/g,"_").replace(/[^a-z0-9_]/g,"");
                        setModeForm(f => ({
                          ...f,
                          label,
                          name: f.name && f.name !== autoKey && modeEditing ? f.name : autoKey,
                        }));
                      }}
                    />
                  </div>
                  <div className="col-span-2">
                    <p className="text-[9px] font-display mb-1" style={{color:"hsl(250 10% 55%)"}}>
                      MODE KEY <span style={{color:"hsl(250 10% 40%)"}}>— auto-generated, used to match tournament mode field</span>
                    </p>
                    <input className={ic} style={icStyle} placeholder="auto-generated from name"
                      value={modeForm.name}
                      onChange={e => setModeForm(f => ({...f, name: e.target.value.replace(/\s+/g,"_").toLowerCase().replace(/[^a-z0-9_]/g,"")}))}
                    />
                  </div>
                  <div>
                    <p className="text-[9px] font-display mb-1" style={{color:"hsl(250 10% 55%)"}}>COLOR (hex)</p>
                    <div className="flex items-center gap-2">
                      <input type="color" value={modeForm.color}
                        onChange={e => setModeForm(f => ({...f, color: e.target.value}))}
                        className="w-10 h-9 rounded-lg border-0 cursor-pointer"
                        style={{background:"transparent"}}
                      />
                      <input className={`${ic} flex-1`} style={icStyle} value={modeForm.color}
                        onChange={e => setModeForm(f => ({...f, color: e.target.value}))} />
                    </div>
                  </div>
                  <div>
                    <p className="text-[9px] font-display mb-1" style={{color:"hsl(250 10% 55%)"}}>ICON EMOJI</p>
                    <input className={ic} style={icStyle} placeholder="🎮"
                      value={modeForm.icon_emoji}
                      onChange={e => setModeForm(f => ({...f, icon_emoji: e.target.value}))}
                    />
                  </div>
                  <div>
                    <p className="text-[9px] font-display mb-1" style={{color:"hsl(250 10% 55%)"}}>SORT ORDER</p>
                    <input type="number" min={0} className={ic} style={icStyle}
                      value={modeForm.sort_order}
                      onChange={e => setModeForm(f => ({...f, sort_order: Number(e.target.value)}))}
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-4">
                    <input type="checkbox" id="mode-active" checked={modeForm.is_active}
                      onChange={e => setModeForm(f => ({...f, is_active: e.target.checked}))}
                      style={{accentColor:"hsl(270 100% 65%)"}}
                    />
                    <label htmlFor="mode-active" className="text-xs font-body" style={{color:"hsl(250 15% 72%)"}}>Active (visible on home)</label>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => { setModeShowForm(false); setModeEditing(null); }}
                    className="flex-1 py-2.5 rounded-xl font-display text-[10px]"
                    style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>CANCEL</button>
                  <button
                    onClick={async () => {
                      if (!modeForm.name.trim() || !modeForm.label.trim()) { setModesMsg("Name aur Label required hai"); return; }
                      setModesMsg("");
                      try {
                        if (modeEditing) {
                          await gameModeApi.update(modeEditing.id, modeForm);
                          setModesMsg("Mode updated!");
                        } else {
                          await gameModeApi.create(modeForm);
                          setModesMsg("Mode created!");
                        }
                        setModeShowForm(false); setModeEditing(null);
                        await fetchModes();
                      } catch (e) { setModesMsg((e as Error).message); }
                    }}
                    className="flex-1 py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5"
                    style={{background:"hsl(270 100% 65%)",color:"white"}}>
                    <Save className="w-3 h-3" /> {modeEditing ? "UPDATE" : "CREATE"}
                  </button>
                </div>
              </div>
            )}

            {modesLoading ? (
              <div className="flex justify-center py-6">
                <div className="w-5 h-5 border-2 rounded-full animate-spin" style={{borderColor:"hsl(270 100% 65%)",borderTopColor:"transparent"}} />
              </div>
            ) : modes.length === 0 ? (
              <div className="text-center py-8" style={{color:"hsl(250 10% 40%)"}}>
                <Gamepad2 className="w-8 h-8 mx-auto mb-2" />
                <p className="text-xs font-body">Koi custom mode nahi hai. ADD MODE pe click karo.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {modes.map(m => (
                  <div key={m.id} className="glass-card rounded-xl p-3 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                      style={{background:`${m.color}22`,border:`1.5px solid ${m.color}55`}}>
                      {m.icon_emoji || "🎮"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-display text-xs font-bold truncate" style={{color:"hsl(0 0% 90%)"}}>{m.label}</p>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-display" style={{
                          background: m.is_active ? "hsl(120 60% 45% / 0.15)" : "hsl(0 0% 30% / 0.15)",
                          color: m.is_active ? "hsl(120 60% 65%)" : "hsl(250 10% 50%)",
                        }}>{m.is_active ? "ACTIVE" : "INACTIVE"}</span>
                      </div>
                      <p className="text-[10px] font-body mt-0.5" style={{color:"hsl(250 10% 50%)"}}>
                        name: <code style={{color:`${m.color}`}}>{m.name}</code> &nbsp;·&nbsp; order: {m.sort_order}
                      </p>
                    </div>
                    <div className="flex gap-1.5 flex-shrink-0">
                      <button
                        onClick={() => {
                          setModeEditing(m);
                          setModeForm({ name: m.name, label: m.label, color: m.color, icon_emoji: m.icon_emoji, is_active: m.is_active, sort_order: m.sort_order });
                          setModeShowForm(true);
                        }}
                        className="w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{background:"hsl(270 100% 65% / 0.15)"}}>
                        <Edit3 className="w-3.5 h-3.5" style={{color:"hsl(270 100% 72%)"}} />
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm(`"${m.label}" delete karo?`)) return;
                          try { await gameModeApi.delete(m.id); setModesMsg("Deleted!"); await fetchModes(); }
                          catch (e) { setModesMsg((e as Error).message); }
                        }}
                        className="w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{background:"hsl(0 80% 55% / 0.15)"}}>
                        <Trash2 className="w-3.5 h-3.5" style={{color:"hsl(0 80% 70%)"}} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── VISUAL GALLERY ──────────────────────────────── */}
        {tab === "gallery" && (
          <TournamentVisualGallery />
        )}

      </div>

      {/* ── REJECT MODAL ─────────────────────────────────── */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{background:"rgba(0,0,0,0.7)"}}>
          <div className="w-full max-w-md glass-card rounded-t-2xl p-6 space-y-4 mx-4 mb-4">
            <p className="font-display text-sm font-bold" style={{color:"hsl(0 0% 95%)"}}>
              Reject {rejectModal.kind === "deposit" ? "Deposit" : "Withdrawal"} — C{rejectModal.amount}
            </p>
            <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>User: {rejectModal.name}</p>
            <textarea
              className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none resize-none"
              style={{...icStyle,minHeight:"80px"}}
              placeholder="Rejection reason (min 5 characters)..."
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              rows={3}
            />
            <div className="flex gap-2">
              <button onClick={() => setRejectModal(null)} className="flex-1 py-3 rounded-xl font-display text-[10px]" style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 65%)"}}>
                CANCEL
              </button>
              <button onClick={submitReject} disabled={rejectBusy || rejectReason.trim().length < 5} className="flex-1 py-3 rounded-xl font-display text-[10px] disabled:opacity-50 flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55%)",color:"white"}}>
                {rejectBusy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                REJECT
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── PAY NOW CONFIRMATION MODAL ───────────────────── */}
      {payNowModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{background:"rgba(0,0,0,0.78)"}}>
          <div className="w-full max-w-md glass-card rounded-t-2xl p-6 space-y-4 mx-4 mb-4">
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-bold" style={{color:"hsl(0 0% 95%)"}}>
                UPI Payment — ₹{payNowModal.amount.toLocaleString()}
              </p>
              <button onClick={() => setPayNowModal(null)}><X className="w-4 h-4" style={{color:"hsl(250 10% 55%)"}} /></button>
            </div>
            {/* Payment details */}
            <div className="rounded-xl p-3 space-y-2" style={{background:"hsl(200 100% 55% / 0.06)",border:"1px solid hsl(200 100% 55% / 0.2)"}}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>Player</span>
                <span className="text-[11px] font-display font-bold" style={{color:"hsl(0 0% 90%)"}}>{payNowModal.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>UPI ID</span>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-display font-bold" style={{color:"hsl(200 100% 75%)"}}>{payNowModal.upi_id}</span>
                  <button onClick={() => navigator.clipboard.writeText(payNowModal.upi_id).then(() => showMsg("UPI copied!"))} style={{color:"hsl(270 100% 65%)"}}><Copy className="w-3 h-3" /></button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>Amount</span>
                <span className="text-lg font-display font-bold" style={{color:"hsl(200 100% 75%)"}}>₹{payNowModal.amount.toLocaleString()}</span>
              </div>
              {/* Player UPI QR */}
              {payNowModal.bank_qr_url && (
                <div className="flex flex-col items-center gap-1 pt-1">
                  <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>Player ka UPI QR:</p>
                  <img src={payNowModal.bank_qr_url} alt="UPI QR" className="w-20 h-20 rounded-lg object-contain" style={{background:"white",padding:"3px"}} />
                </div>
              )}
            </div>
            {/* Warning */}
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl" style={{background:"hsl(40 100% 55% / 0.08)",border:"1px solid hsl(40 100% 55% / 0.25)"}}>
              <span className="text-[10px] font-body leading-relaxed" style={{color:"hsl(40 100% 70%)"}}>
                App button tap karo → selected UPI app directly khulega, amount prefilled hoga → pay karo → wapas aakar UTR ke saath <strong>MARK PAID</strong> karo.
              </span>
            </div>
            {/* UPI App Buttons */}
            <div className="space-y-2">
              <p className="text-[9px] font-body" style={{color:"hsl(250 10% 50%)"}}>App select karo:</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { name: "GPay",    emoji: "🟡", scheme: "tez://upi/pay",    color: "hsl(48 100% 50%)" },
                  { name: "PhonePe", emoji: "🟣", scheme: "phonepe://pay",    color: "hsl(270 80% 65%)" },
                  { name: "Paytm",   emoji: "🔵", scheme: "paytmmp://pay",   color: "hsl(210 100% 55%)" },
                  { name: "BHIM",    emoji: "🟠", scheme: "bhim://upi/pay",  color: "hsl(25 90% 55%)" },
                ].map(app => (
                  <button
                    key={app.name}
                    disabled={payNowBusy}
                    onClick={() => openUpiApp(app.scheme, payNowModal!)}
                    className="py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5 disabled:opacity-50"
                    style={{background:`${app.color}18`,color:app.color,border:`1px solid ${app.color}44`}}>
                    <span>{app.emoji}</span>
                    {app.name}
                    {payNowBusy && <div className="w-3 h-3 border-2 rounded-full animate-spin" style={{borderColor:app.color,borderTopColor:"transparent"}} />}
                  </button>
                ))}
              </div>
              <button
                disabled={payNowBusy}
                onClick={() => openUpiApp("upi://pay", payNowModal!)}
                className="w-full py-2.5 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5 disabled:opacity-50"
                style={{background:"hsl(200 100% 45% / 0.15)",color:"hsl(200 100% 70%)",border:"1px solid hsl(200 100% 45% / 0.4)"}}>
                💳 Any UPI App (Chooser)
                {payNowBusy && <div className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />}
              </button>
            </div>
            <button onClick={() => setPayNowModal(null)} className="w-full py-2 rounded-xl font-display text-[10px]" style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 65%)"}}>
              CANCEL
            </button>
          </div>
        </div>
      )}

      {/* ── PAYMENT RETURN CONFIRMATION MODAL ─────────────── */}
      {payReturnModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{background:"rgba(0,0,0,0.82)"}}>
          <div className="w-full max-w-md glass-card rounded-t-2xl p-6 space-y-4 mx-4 mb-4">
            <div className="text-center space-y-2">
              <div className="text-4xl">💸</div>
              <p className="font-display text-sm font-bold" style={{color:"hsl(0 0% 95%)"}}>
                Payment complete hua?
              </p>
              <div className="rounded-xl p-3 space-y-1" style={{background:"hsl(120 60% 45% / 0.06)",border:"1px solid hsl(120 60% 45% / 0.2)"}}>
                <p className="font-display text-lg font-bold" style={{color:"hsl(120 60% 65%)"}}>₹{payReturnModal.amount.toLocaleString()}</p>
                <p className="text-[11px] font-body" style={{color:"hsl(250 10% 65%)"}}>
                  {payReturnModal.name} · {payReturnModal.upi_id}
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setPayReturnModal(null)}
                className="flex-1 py-3 rounded-xl font-display text-[10px]"
                style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 65%)"}}>
                BAAD MEIN
              </button>
              <button
                onClick={() => {
                  const m = payReturnModal;
                  setPayReturnModal(null);
                  setMarkPaidModal({ id: m.id, amount: m.amount, name: m.name, upi_id: m.upi_id, bank_qr_url: "" });
                  setMarkPaidUtr("");
                  setMarkPaidProofFile(null);
                  setMarkPaidProofPreview("");
                }}
                className="flex-1 py-3 rounded-xl font-display text-[10px] flex items-center justify-center gap-1.5"
                style={{background:"hsl(120 60% 42%)",color:"white",boxShadow:"0 0 14px hsl(120 60% 42% / 0.4)"}}>
                ✅ HAAN — UTR DAALO
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MARK PAID MODAL ──────────────────────────────── */}
      {markPaidModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{background:"rgba(0,0,0,0.75)"}}>
          <div className="w-full max-w-md glass-card rounded-t-2xl p-6 space-y-4 mx-4 mb-4">
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-bold" style={{color:"hsl(0 0% 95%)"}}>
                Mark Withdrawal Paid — C{markPaidModal.amount.toLocaleString()}
              </p>
              <button onClick={closeMarkPaidModal}><X className="w-4 h-4" style={{color:"hsl(250 10% 55%)"}} /></button>
            </div>
            <div className="space-y-1 rounded-xl p-3" style={{background:"hsl(255 20% 10%)",border:"1px solid hsl(260 15% 16%)"}}>
              <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>Player: <span style={{color:"hsl(0 0% 85%)"}}>{markPaidModal.name}</span></p>
              <div className="flex items-center gap-1">
                <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>UPI: <span style={{color:"hsl(0 0% 85%)"}}>{markPaidModal.upi_id}</span></p>
                <button onClick={() => navigator.clipboard.writeText(markPaidModal.upi_id).then(() => showMsg("UPI copied!"))} style={{color:"hsl(270 100% 65%)"}}>
                  <Copy className="w-3 h-3" />
                </button>
              </div>
              {/* Player's UPI QR code */}
              {markPaidModal.bank_qr_url && (
                <div className="mt-2 flex flex-col items-center gap-1">
                  <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>Player ka UPI QR Code:</p>
                  <img
                    src={markPaidModal.bank_qr_url}
                    alt="UPI QR"
                    className="w-24 h-24 rounded-xl object-contain"
                    style={{background:"white",padding:"4px"}}
                  />
                </div>
              )}
            </div>
            <div>
              <p className="text-[10px] font-body mb-1.5" style={{color:"hsl(250 10% 55%)"}}>
                UTR Number <span style={{color:"hsl(0 80% 70%)"}}>*required</span>
              </p>
              <input
                value={markPaidUtr}
                onChange={e => setMarkPaidUtr(e.target.value)}
                placeholder="12-digit UTR number daalo"
                maxLength={24}
                className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none"
                style={{background:"hsl(255 20% 10%)",border:"1px solid hsl(260 15% 22%)",color:"hsl(0 0% 90%)"}}
              />
            </div>
            <div>
              <p className="text-[10px] font-body mb-1.5 flex items-center gap-1" style={{color:"hsl(250 10% 55%)"}}>
                <ImagePlus className="w-3 h-3" /> Payment Proof Screenshot (optional)
              </p>
              {markPaidProofPreview ? (
                <div className="relative rounded-xl overflow-hidden" style={{border:"1px solid hsl(120 60% 45% / 0.4)"}}>
                  <img src={markPaidProofPreview} alt="paid proof" className="w-full max-h-28 object-cover" />
                  <button
                    onClick={() => { setMarkPaidProofFile(null); URL.revokeObjectURL(markPaidProofPreview); setMarkPaidProofPreview(""); }}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center"
                    style={{background:"hsl(0 80% 55% / 0.85)"}}
                  ><X className="w-3 h-3 text-white" /></button>
                </div>
              ) : (
                <label htmlFor="mark-paid-proof"
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl cursor-pointer"
                  style={{background:"hsl(255 20% 10%)",border:"2px dashed hsl(270 100% 65% / 0.35)"}}>
                  <ImagePlus className="w-4 h-4 flex-shrink-0" style={{color:"hsl(270 100% 65%)"}} />
                  <span className="font-display text-[10px]" style={{color:"hsl(270 100% 70%)"}}>UPLOAD PAYMENT PROOF</span>
                  <input id="mark-paid-proof" type="file" accept="image/*" className="hidden"
                    onChange={e => handleMarkPaidProofFile(e.target.files?.[0])} />
                </label>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={closeMarkPaidModal} className="flex-1 py-3 rounded-xl font-display text-[10px]" style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 65%)"}}>
                CANCEL
              </button>
              <button onClick={submitMarkPaid} disabled={markPaidBusy || !markPaidUtr.trim()} className="flex-1 py-3 rounded-xl font-display text-[10px] disabled:opacity-50 flex items-center justify-center gap-1.5" style={{background:"hsl(120 60% 40%)",color:"white"}}>
                {markPaidBusy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                CONFIRM MARK PAID
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KYC QR Modal */}
      {kycQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{background:"rgba(0,0,0,0.85)"}}>
          <div className="rounded-2xl p-4 w-full max-w-xs space-y-3" style={{background:"hsl(255 15% 12%)",border:"1px solid hsl(260 15% 20%)"}}>
            <div className="flex items-center justify-between">
              <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{kycQrModal.name} — UPI QR</p>
              <button onClick={()=>setKycQrModal(null)} className="p-1 rounded-lg" style={{color:"hsl(250 10% 55%)"}}><X className="w-4 h-4"/></button>
            </div>
            <img src={kycQrModal.url} alt="QR Code" className="w-full rounded-xl" />
          </div>
        </div>
      )}

      {/* KYC Reject Reason Modal */}
      {kycRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{background:"rgba(0,0,0,0.85)"}}>
          <div className="rounded-2xl p-4 w-full max-w-xs space-y-3" style={{background:"hsl(255 15% 12%)",border:"1px solid hsl(260 15% 20%)"}}>
            <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>KYC REJECT — {kycRejectModal.name}</p>
            <textarea className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none resize-none" style={{...icStyle,minHeight:"80px"}}
              placeholder="Reject karne ka reason (optional)..." value={kycRejectReason}
              onChange={e => setKycRejectReason(e.target.value)} rows={3} />
            <div className="flex gap-2">
              <button onClick={()=>setKycRejectModal(null)} className="flex-1 py-3 rounded-xl font-display text-[10px]" style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 65%)"}}>CANCEL</button>
              <button onClick={confirmKycReject} disabled={kycRejectBusy} className="flex-1 py-3 rounded-xl font-display text-[10px] disabled:opacity-50 flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55%)",color:"white"}}>
                {kycRejectBusy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                REJECT
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── GAME ID REJECT MODAL ───────────────────────────── */}
      {gameIdRejectModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{background:"rgba(0,0,0,0.75)"}}>
          <div className="w-full max-w-md glass-card rounded-t-2xl p-6 space-y-4 mx-4 mb-4">
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-bold" style={{color:"hsl(0 0% 95%)"}}>
                Reject {gameIdRejectModal.kind === "verif" ? "Verification" : "UID Change"} — {gameIdRejectModal.name}
              </p>
              <button onClick={() => { setGameIdRejectModal(null); setGameIdRejectReason(""); }}>
                <X className="w-4 h-4" style={{color:"hsl(250 10% 55%)"}} />
              </button>
            </div>
            <textarea
              className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none resize-none"
              style={{background:"hsl(255 15% 14%)",border:"1px solid hsl(260 15% 18%)",color:"hsl(0 0% 95%)",minHeight:"80px"}}
              placeholder="Rejection reason (min 5 characters)..."
              value={gameIdRejectReason}
              onChange={e => setGameIdRejectReason(e.target.value)}
              rows={3}
            />
            <div className="flex gap-2">
              <button
                onClick={() => { setGameIdRejectModal(null); setGameIdRejectReason(""); }}
                className="flex-1 py-3 rounded-xl font-display text-[10px]"
                style={{background:"hsl(255 15% 15%)",color:"hsl(250 10% 65%)"}}>
                CANCEL
              </button>
              <button
                onClick={async () => {
                  if (gameIdRejectReason.trim().length < 5) return;
                  setGameIdRejectBusy(true);
                  try {
                    if (gameIdRejectModal.kind === "verif") {
                      await gameIdApi.admin.rejectVerification(gameIdRejectModal.id, gameIdRejectReason.trim());
                    } else {
                      await gameIdApi.admin.rejectChange(gameIdRejectModal.id, gameIdRejectReason.trim());
                    }
                    setGameIdRejectModal(null);
                    setGameIdRejectReason("");
                    await fetchGameIdRequests();
                  } catch (e) { setGameIdMsg((e as Error).message); }
                  finally { setGameIdRejectBusy(false); }
                }}
                disabled={gameIdRejectBusy || gameIdRejectReason.trim().length < 5}
                className="flex-1 py-3 rounded-xl font-display text-[10px] disabled:opacity-50 flex items-center justify-center gap-1"
                style={{background:"hsl(0 80% 55%)",color:"white"}}>
                {gameIdRejectBusy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                REJECT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── BANNER CONTROL ─────────────────────────────── */}
      {tab === "banner" && (
        <div className="px-4 py-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold tracking-wider" style={{color:"hsl(0 0% 95%)"}}>BANNER CONTROL</h2>
              <p className="text-[10px] font-body" style={{color:"hsl(250 10% 50%)"}}>Home screen featured banners manage karo</p>
            </div>
            <button onClick={fetchAdminBanners} className="w-8 h-8 rounded-full flex items-center justify-center" style={{background:"hsl(255 15% 15%)"}}>
              <RefreshCw className="w-3.5 h-3.5" style={{color:"hsl(270 100% 65%)"}} />
            </button>
          </div>

          {adminBannerMsg && (
            <div className="glass-card p-3 text-center">
              <p className="text-xs font-body" style={{color:"hsl(0 80% 70%)"}}>{adminBannerMsg}</p>
            </div>
          )}

          {!can("banner.manage") ? (
            <div className="glass-card p-4 text-center space-y-2">
              <Lock className="w-6 h-6 mx-auto" style={{color:"hsl(250 10% 40%)"}} />
              <p className="text-xs font-body" style={{color:"hsl(250 10% 50%)"}}>
                Aapke paas <span className="font-display" style={{color:"hsl(270 100% 70%)"}}>banner.manage</span> permission nahi hai. Owner se request karo.
              </p>
            </div>
          ) : (
            <>
              {/* ── Add Banner Form with Live Preview ── */}
              <div className="glass-card p-4 space-y-3">
                <p className="font-display text-xs font-bold tracking-wider" style={{color:"hsl(270 100% 75%)"}}>ADD BANNER</p>

                {/* Tournament Selection */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>Tournament</label>
                  <select value={adminBannerTId} onChange={e => setAdminBannerTId(e.target.value)} className={ic} style={icStyle}>
                    <option value="">— Select Tournament —</option>
                    {tournaments.filter(t => t.status !== "completed" && t.status !== "cancelled").map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.status})</option>
                    ))}
                  </select>
                </div>

                {/* Tournament Image URL */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>
                    Tournament Image URL <span style={{color:"hsl(250 10% 38%)"}}>— right-side bg image (optional)</span>
                  </label>
                  <input value={adminBannerImgUrl} onChange={e => setAdminBannerImgUrl(e.target.value)} className={ic} style={icStyle} placeholder="https://... (blank = map image use hoga)" />
                </div>

                {/* ── Map Visual Controls ── */}
                <div className="space-y-2.5 p-3 rounded-xl" style={{background:"hsl(255 15% 11%)", border:"1px solid hsl(270 100% 65% / 0.2)"}}>
                  <p className="text-[10px] font-display font-bold tracking-wider" style={{color:"hsl(270 100% 75%)"}}>🗺 MAP BACKGROUND CONTROLS</p>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>Zoom / Scale</label>
                      <span className="text-[9px] font-display font-bold" style={{color:"hsl(270 100% 70%)"}}>{adminBannerMapScale.toFixed(2)}x</span>
                    </div>
                    <input type="range" min="1" max="2.5" step="0.05" value={adminBannerMapScale}
                      onChange={e => setAdminBannerMapScale(Number(e.target.value))}
                      className="w-full cursor-pointer" style={{accentColor:"hsl(270 100% 65%)"}} />
                    <div className="flex justify-between text-[8px] font-body" style={{color:"hsl(250 10% 38%)"}}>
                      <span>1x (normal)</span><span>2.5x (zoomed in)</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>← X Position →</label>
                        <span className="text-[9px] font-display font-bold" style={{color:"hsl(270 100% 70%)"}}>{adminBannerMapPosX}%</span>
                      </div>
                      <input type="range" min="0" max="100" step="1" value={adminBannerMapPosX}
                        onChange={e => setAdminBannerMapPosX(Number(e.target.value))}
                        className="w-full cursor-pointer" style={{accentColor:"hsl(270 100% 65%)"}} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-body" style={{color:"hsl(250 10% 55%)"}}>↑ Y Position ↓</label>
                        <span className="text-[9px] font-display font-bold" style={{color:"hsl(270 100% 70%)"}}>{adminBannerMapPosY}%</span>
                      </div>
                      <input type="range" min="0" max="100" step="1" value={adminBannerMapPosY}
                        onChange={e => setAdminBannerMapPosY(Number(e.target.value))}
                        className="w-full cursor-pointer" style={{accentColor:"hsl(270 100% 65%)"}} />
                    </div>
                  </div>

                  <button onClick={() => { setAdminBannerMapScale(1.0); setAdminBannerMapPosX(50); setAdminBannerMapPosY(50); }}
                    className="text-[9px] font-display px-2 py-1 rounded-lg" style={{background:"hsl(255 15% 18%)",color:"hsl(250 10% 55%)"}}>
                    ↺ Reset Defaults
                  </button>
                </div>

                {/* ── LIVE PREVIEW ── */}
                {adminBannerTId && (() => {
                  const tour = tournaments.find(t => t.id === adminBannerTId);
                  if (!tour) return null;
                  const bgMap = (mapImages as Record<string,string>)[tour.map] || assetUrl("/map-bermuda.png");
                  return (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{background:"hsl(120 60% 55%)"}} />
                        <p className="text-[9px] font-display font-bold tracking-wider" style={{color:"hsl(120 60% 65%)"}}>LIVE PREVIEW</p>
                      </div>
                      <div className="relative rounded-2xl overflow-hidden" style={{height:"160px", border:"1px solid hsl(270 100% 65% / 0.4)", boxShadow:"0 0 20px hsl(270 100% 65% / 0.15)"}}>
                        {/* Map background with zoom/position */}
                        <div className="absolute inset-0 overflow-hidden">
                          <img src={bgMap} alt="" draggable={false}
                            className="absolute inset-0 w-full h-full object-cover"
                            style={{
                              objectPosition: `${adminBannerMapPosX}% ${adminBannerMapPosY}%`,
                              transform: `scale(${adminBannerMapScale})`,
                              transformOrigin: `${adminBannerMapPosX}% ${adminBannerMapPosY}%`,
                            }} />
                        </div>
                        {/* Tournament image right-side bg (if set) */}
                        {adminBannerImgUrl && (
                          <div className="absolute inset-0" style={{
                            backgroundImage: `url(${adminBannerImgUrl})`,
                            backgroundSize: "cover",
                            backgroundPosition: "center",
                            clipPath: "inset(0 0 0 35%)",
                            opacity: 0.7,
                          }} />
                        )}
                        {/* Dark gradient overlay */}
                        <div className="absolute inset-0" style={{background:"linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.1) 80%, transparent 100%)"}} />
                        {/* FEATURED pill */}
                        <div className="absolute top-2.5 left-3 flex items-center gap-1 px-2 py-0.5 rounded-full"
                          style={{fontSize:"9px",background:"hsl(270 100% 65% / 0.25)",color:"hsl(270 100% 85%)",border:"1px solid hsl(270 100% 65% / 0.5)",backdropFilter:"blur(8px)"}}>
                          🔥 FEATURED
                        </div>
                        {/* Timer placeholder */}
                        {adminBannerShowTimer && (
                          <div className="absolute top-2.5 right-3 flex items-center gap-1 px-2 py-0.5 rounded-full"
                            style={{fontSize:"9px",background:"hsl(255 15% 14% / 0.6)",color:"hsl(0 0% 92%)",border:"1px solid hsl(255 15% 24%)",backdropFilter:"blur(8px)"}}>
                            ⏱ 01:54:03
                          </div>
                        )}
                        {/* Bottom row */}
                        <div className="absolute bottom-0 left-0 right-0 flex items-end gap-2.5" style={{padding:"0 10px 10px 10px"}}>
                          {/* Map card LEFT */}
                          <div className="flex-shrink-0 rounded-xl overflow-hidden"
                            style={{width:"80px",background:"rgba(10,8,20,0.72)",border:"1px solid hsl(270 100% 65% / 0.45)",backdropFilter:"blur(10px)",boxShadow:"0 0 10px hsl(270 100% 65% / 0.25)"}}>
                            <img src={bgMap} alt="" draggable={false} className="w-full object-cover"
                              style={{height:"52px", objectPosition:`${adminBannerMapPosX}% ${adminBannerMapPosY}%`}} />
                            <div className="px-1.5 pb-1.5 pt-1 text-center">
                              <p style={{fontSize:"8px",color:"hsl(270 100% 85%)",fontWeight:700,letterSpacing:"0.04em"}}>{(tour.map||"").toUpperCase()}</p>
                              <p style={{fontSize:"7px",color:"hsl(0 0% 70%)",marginTop:"2px"}}>{(tour.mode||"").toUpperCase()}</p>
                            </div>
                          </div>
                          {/* Text RIGHT */}
                          <div className="flex-1 min-w-0 flex flex-col gap-1 pb-0.5">
                            <div style={{fontSize:"9px",color:"hsl(270 100% 80%)"}}>{tour.mode} · {tour.map}</div>
                            <h3 style={{fontSize:"16px",color:"white",fontWeight:600,lineHeight:1.2,textShadow:"0 2px 8px rgba(0,0,0,0.7)"}}>{tour.name}</h3>
                            <div className="flex items-center gap-2 flex-wrap">
                              {adminBannerShowPrize && (
                                <div className="flex items-center gap-1">
                                  <Trophy className="w-3 h-3" style={{color:"hsl(45 100% 65%)"}} />
                                  <span style={{fontSize:"11px",color:"white",fontWeight:700}}>C{tour.prize_pool.toLocaleString()}</span>
                                </div>
                              )}
                              {adminBannerShowEntry && (
                                <div className="flex items-center gap-1">
                                  <span style={{fontSize:"9px",color:"hsl(250 10% 75%)"}}>Entry:</span>
                                  <span style={{fontSize:"11px",color:"white",fontWeight:700}}>{tour.entry_fee > 0 ? `C${tour.entry_fee}` : "FREE"}</span>
                                </div>
                              )}
                              {adminBannerShowSlots && (
                                <div className="flex items-center gap-1">
                                  <Users className="w-3 h-3" style={{color:"hsl(200 80% 70%)"}} />
                                  <span style={{fontSize:"11px",color:"white",fontWeight:700}}>{tour.filled_slots}/{tour.max_slots}</span>
                                </div>
                              )}
                            </div>
                            <div className="self-start px-3 py-1.5 rounded-lg font-display"
                              style={{fontSize:"11px",background:"hsl(270 100% 72%)",color:"white",boxShadow:"0 0 16px hsl(270 100% 72% / 0.5)"}}>
                              JOIN NOW
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Priority */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>Priority (higher = pehle dikhega)</label>
                  <input type="number" value={adminBannerPriority} onChange={e => setAdminBannerPriority(Number(e.target.value))} className={ic} style={icStyle} min={0} max={100} />
                </div>

                {/* Show toggles */}
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { label: "Show Timer", val: adminBannerShowTimer, set: setAdminBannerShowTimer },
                    { label: "Show Entry Fee", val: adminBannerShowEntry, set: setAdminBannerShowEntry },
                    { label: "Show Prize Pool", val: adminBannerShowPrize, set: setAdminBannerShowPrize },
                    { label: "Show Slots", val: adminBannerShowSlots, set: setAdminBannerShowSlots },
                  ]).map(({ label, val, set }) => (
                    <button key={label} onClick={() => set(!val)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-display text-left"
                      style={val
                        ? {background:"hsl(270 100% 65% / 0.2)",color:"hsl(270 100% 80%)",border:"1px solid hsl(270 100% 65% / 0.4)"}
                        : {background:"hsl(255 15% 14%)",color:"hsl(250 10% 50%)",border:"1px solid hsl(260 15% 20%)"}
                      }>
                      <div className="w-3 h-3 rounded-sm flex-shrink-0 flex items-center justify-center" style={{background: val ? "hsl(270 100% 65%)" : "hsl(255 15% 25%)"}}>
                        {val && <CheckCircle className="w-2.5 h-2.5" style={{color:"white"}} />}
                      </div>
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  disabled={!adminBannerTId || adminBannerBusyId === "__add"}
                  onClick={async () => {
                    if (!adminBannerTId) return;
                    setAdminBannerBusyId("__add");
                    setAdminBannerMsg("");
                    try {
                      await bannerApi.upsert({
                        tournament_id: adminBannerTId,
                        banner_image_url: adminBannerImgUrl.trim(),
                        priority: adminBannerPriority,
                        show_timer: adminBannerShowTimer,
                        show_entry_fee: adminBannerShowEntry,
                        show_prize_pool: adminBannerShowPrize,
                        show_slots: adminBannerShowSlots,
                      });
                      localStorage.setItem(
                        `fearplay:banner:vs:${adminBannerTId}`,
                        JSON.stringify({ scale: adminBannerMapScale, posX: adminBannerMapPosX, posY: adminBannerMapPosY })
                      );
                      setAdminBannerTId("");
                      setAdminBannerImgUrl("");
                      setAdminBannerPriority(0);
                      setAdminBannerMapScale(1.0);
                      setAdminBannerMapPosX(50);
                      setAdminBannerMapPosY(50);
                      setAdminBannerMsg("");
                      await fetchAdminBanners();
                    } catch (e) {
                      setAdminBannerMsg((e as Error).message);
                    } finally {
                      setAdminBannerBusyId(null);
                    }
                  }}
                  className="w-full py-2.5 rounded-xl font-display text-[11px] tracking-wider flex items-center justify-center gap-2 disabled:opacity-50"
                  style={{background:"hsl(270 100% 65%)", color:"white"}}
                >
                  {adminBannerBusyId === "__add"
                    ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <><Plus className="w-3.5 h-3.5" /> ADD BANNER</>
                  }
                </button>
              </div>

              {/* Banner List */}
              {adminBannerLoading ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{borderColor:"hsl(270 100% 65%)", borderTopColor:"transparent"}} />
                </div>
              ) : adminBanners.length === 0 ? (
                <div className="glass-card p-6 text-center">
                  <ImagePlus className="w-8 h-8 mx-auto mb-2 opacity-30" style={{color:"hsl(250 10% 55%)"}} />
                  <p className="text-xs font-body" style={{color:"hsl(250 10% 55%)"}}>Koi banner nahi. Upar se ek banao.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {adminBanners.map(b => {
                    const tour = tournaments.find(t => t.id === b.tournament_id);
                    return (
                      <div key={b.id} className="glass-card p-3">
                        <div className="flex items-start gap-3">
                          <div
                            className="w-16 h-10 rounded-lg flex-shrink-0 bg-cover bg-center overflow-hidden"
                            style={{ background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 22%)" }}
                          >
                            {b.banner_image_url && (
                              <img src={b.banner_image_url} alt="" className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[11px] font-display font-bold truncate" style={{color:"hsl(0 0% 95%)"}}>
                              {tour?.name || b.tournament_id.slice(0, 12) + "..."}
                            </p>
                            <p className="text-[9px] font-body mt-0.5" style={{color:"hsl(250 10% 50%)"}}>
                              Priority: {b.priority} · {b.is_active ? (
                                <span style={{color:"hsl(120 60% 60%)"}}>Active</span>
                              ) : (
                                <span style={{color:"hsl(0 80% 65%)"}}>Inactive</span>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-1.5 mt-2.5 flex-wrap">
                          <button
                            disabled={adminBannerBusyId === b.id + "_toggle"}
                            onClick={async () => {
                              setAdminBannerBusyId(b.id + "_toggle");
                              try { await bannerApi.setActive(b.id, !b.is_active); await fetchAdminBanners(); }
                              catch (e) { setAdminBannerMsg((e as Error).message); }
                              finally { setAdminBannerBusyId(null); }
                            }}
                            className="px-2.5 py-1.5 rounded-lg font-display text-[9px] tracking-wider disabled:opacity-50 flex items-center gap-1"
                            style={b.is_active
                              ? {background:"hsl(120 60% 55% / 0.15)", color:"hsl(120 60% 65%)", border:"1px solid hsl(120 60% 55% / 0.35)"}
                              : {background:"hsl(255 15% 14%)", color:"hsl(250 10% 55%)", border:"1px solid hsl(260 15% 22%)"}
                            }
                          >
                            {b.is_active ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                            {b.is_active ? "ACTIVE" : "INACTIVE"}
                          </button>
                          <button
                            disabled={adminBannerBusyId === b.id + "_up"}
                            onClick={async () => {
                              setAdminBannerBusyId(b.id + "_up");
                              try { await bannerApi.setPriority(b.id, b.priority + 1); await fetchAdminBanners(); }
                              catch (e) { setAdminBannerMsg((e as Error).message); }
                              finally { setAdminBannerBusyId(null); }
                            }}
                            className="px-2.5 py-1.5 rounded-lg font-display text-[9px] tracking-wider disabled:opacity-50 flex items-center gap-1"
                            style={{background:"hsl(255 15% 14%)", color:"hsl(250 10% 65%)", border:"1px solid hsl(260 15% 22%)"}}
                          >
                            <ChevronUp className="w-3 h-3" /> UP
                          </button>
                          <button
                            disabled={adminBannerBusyId === b.id + "_dn"}
                            onClick={async () => {
                              setAdminBannerBusyId(b.id + "_dn");
                              try { await bannerApi.setPriority(b.id, Math.max(0, b.priority - 1)); await fetchAdminBanners(); }
                              catch (e) { setAdminBannerMsg((e as Error).message); }
                              finally { setAdminBannerBusyId(null); }
                            }}
                            className="px-2.5 py-1.5 rounded-lg font-display text-[9px] tracking-wider disabled:opacity-50 flex items-center gap-1"
                            style={{background:"hsl(255 15% 14%)", color:"hsl(250 10% 65%)", border:"1px solid hsl(260 15% 22%)"}}
                          >
                            <ChevronDown className="w-3 h-3" /> DN
                          </button>
                          <button
                            disabled={adminBannerBusyId === b.id + "_rm"}
                            onClick={async () => {
                              if (!confirm("Is banner ko remove karein?")) return;
                              setAdminBannerBusyId(b.id + "_rm");
                              try { await bannerApi.remove(b.id); await fetchAdminBanners(); }
                              catch (e) { setAdminBannerMsg((e as Error).message); }
                              finally { setAdminBannerBusyId(null); }
                            }}
                            className="px-2.5 py-1.5 rounded-lg font-display text-[9px] tracking-wider disabled:opacity-50 flex items-center gap-1 ml-auto"
                            style={{background:"hsl(0 80% 55% / 0.15)", color:"hsl(0 80% 70%)", border:"1px solid hsl(0 80% 55% / 0.35)"}}
                          >
                            <Trash2 className="w-3 h-3" /> REMOVE
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

    </div>
  );
};

export default Admin;
