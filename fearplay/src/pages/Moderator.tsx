import { useState, useEffect, useCallback, useMemo } from "react";
import { ArrowLeft, Users, Trophy, Flag, Megaphone, Shield, Search, Ban, Mic, MicOff, CheckCircle, XCircle, MessageSquare, Save, FileText, Medal, Lock } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { adminApi, tournamentApi, chatApi, reportApi, kycApi, resultsApi, type Tournament, type AdminUser } from "@/lib/api";
import RoleBadge from "@/components/RoleBadge";
import { normalizeRole } from "@/lib/permissions";

/**
 * Moderator Panel
 * ──────────────
 * Limited staff panel for role=moderator (and above, since /admin redirects
 * admins and owners to the full panel automatically).
 *
 * WHAT MODERATORS CAN DO:
 *   - View & search player list
 *   - Ban/unban abusive players
 *   - Mute/unmute players in chat
 *   - Review & resolve reports
 *   - Review & approve/reject KYC
 *   - Edit tournament room info + toggle chat
 *   - Post match announcements
 *   - Save match results
 *   - View their own audit log actions
 *
 * WHAT MODERATORS CANNOT DO:
 *   - Approve/reject deposits or withdrawals (wallet.approve_* is admin only)
 *   - Manual wallet adjustments (wallet.manual_* is admin only)
 *   - Create or delete tournaments (tournament.create/delete is admin only)
 *   - Change any user's role
 *   - Send platform-wide broadcast notifications
 */

const ic = "w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none";
const icStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

type ModTab = "players" | "reports" | "kyc" | "ann" | "results" | "audit";

const Moderator = () => {
  const navigate = useNavigate();
  const { can, signOut, user: me } = useAuth();
  const [tab, setTab] = useState<ModTab>("players");
  const [msg, setMsg] = useState("");

  const [players, setPlayers] = useState<AdminUser[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [reports, setReports] = useState<Array<{id:string;reporter_name:string;tournament_id:string;reported_uid:string;reason:string;status:string;created_at:string}>>([]);
  const [kycUsers, setKycUsers] = useState<Array<{id:string;display_name:string;ff_uid:string|null;email:string}>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{id:string;action:string;target_id:string|null;note:string|null;created_at:string;admin_name:string|null}>>([]);
  const [playerSearch, setPlayerSearch] = useState("");

  const [annTourneyId, setAnnTourneyId] = useState("");
  const [annMsg, setAnnMsg] = useState("");
  const [resTourneyId, setResTourneyId] = useState("");
  const [resRank, setResRank] = useState(1);
  const [resName, setResName] = useState("");
  const [resUid, setResUid] = useState("");
  const [resKills, setResKills] = useState(0);
  const [resPrize, setResPrize] = useState(0);
  const [resPoints, setResPoints] = useState(0);

  const fetchAll = useCallback(async () => {
    try {
      const [pRes, tRes, rRes, kRes] = await Promise.all([
        adminApi.getUsers(),
        tournamentApi.list(),
        reportApi.getReports().catch(() => ({ reports: [] })),
        kycApi.getAllPending().catch(() => ({ users: [] })),
      ]);
      setPlayers(pRes.users);
      setTournaments(tRes.tournaments);
      setReports(rRes.reports);
      setKycUsers(kRes.users);
    } catch { }
  }, []);

  const fetchAudit = useCallback(async () => {
    try {
      const res = await (adminApi as any).getAuditLogs(50);
      // Filter to only show logs performed by the current moderator
      const myId = me?.id;
      const allLogs: typeof auditLogs = res.logs || [];
      setAuditLogs(myId ? allLogs.filter((l: any) => l.actor_id === myId) : allLogs);
    } catch { }
  }, [me?.id]);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => { if (tab === "audit") fetchAudit(); }, [tab, fetchAudit]);

  const showMsg = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3000); };

  const pendingReports = reports.filter(r => r.status === "pending").length;
  const pendingKyc = kycUsers.length;

  const filteredPlayers = useMemo(() => {
    if (!playerSearch.trim()) return players;
    const q = playerSearch.toLowerCase();
    return players.filter(p =>
      p.display_name?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.ff_uid?.toLowerCase().includes(q)
    );
  }, [players, playerSearch]);

  const handleBan = async (p: AdminUser) => {
    const perm = p.is_banned ? "user.unban" : "user.ban";
    if (!can(perm)) { showMsg("Permission nahi hai"); return; }
    try {
      if (p.is_banned) { await adminApi.unbanUser(p.id); showMsg(`${p.display_name} unbanned.`); }
      else { await adminApi.banUser(p.id); showMsg(`${p.display_name} banned.`); }
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const handleMute = async (p: AdminUser) => {
    const perm = p.is_muted ? "user.unmute" : "user.mute";
    if (!can(perm)) { showMsg("Permission nahi hai"); return; }
    try {
      if (p.is_muted) { await adminApi.unmuteUser(p.id); showMsg(`${p.display_name} unmuted.`); }
      else { await adminApi.muteUser(p.id); showMsg(`${p.display_name} muted.`); }
      await fetchAll();
    } catch (e) { showMsg((e as Error).message); }
  };

  const handleReport = async (id: string, status: "reviewed" | "dismissed") => {
    if (!can("report.review")) { showMsg("Report review ki permission nahi hai"); return; }
    try { await reportApi.updateReport(id, status); showMsg("Report updated!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const handleKycApprove = async (uid: string) => {
    if (!can("kyc.verify")) { showMsg("KYC approve ki permission nahi hai"); return; }
    try { await kycApi.adminApprove(uid); showMsg("KYC approved!"); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const handleKycReject = async (uid: string) => {
    if (!can("kyc.reject")) { showMsg("KYC reject ki permission nahi hai"); return; }
    try { await kycApi.adminReject(uid); showMsg("KYC rejected."); await fetchAll(); }
    catch (e) { showMsg((e as Error).message); }
  };

  const handleAnn = async () => {
    if (!can("announcement.post")) { showMsg("Announcement post ki permission nahi hai"); return; }
    if (!annTourneyId || !annMsg.trim()) { showMsg("Tournament aur message dono chahiye"); return; }
    try { await chatApi.postAnnouncement(annTourneyId, annMsg); showMsg("Announcement bhej di!"); setAnnMsg(""); }
    catch (e) { showMsg((e as Error).message); }
  };

  const handleSaveResult = async () => {
    if (!can("results.save")) { showMsg("Result save ki permission nahi hai"); return; }
    if (!resTourneyId || !resName || !resUid) { showMsg("Sab fields fill karo"); return; }
    try {
      await resultsApi.saveResult({ tournament_id: resTourneyId, rank: resRank, display_name: resName, ff_uid: resUid, kills: resKills, points: resPoints, prize: resPrize });
      showMsg("Result save!"); setResName(""); setResUid(""); setResKills(0); setResPrize(0); setResPoints(0); setResRank(p => p + 1);
    } catch (e) { showMsg((e as Error).message); }
  };

  const statusBadge = (s: string) => {
    const c: Record<string, {bg:string;color:string}> = {
      pending: {bg:"hsl(40 100% 55% / 0.15)",color:"hsl(40 100% 65%)"},
      approved: {bg:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"},
      rejected: {bg:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)"},
      reviewed: {bg:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"},
      dismissed: {bg:"hsl(250 10% 40% / 0.15)",color:"hsl(250 10% 55%)"},
    };
    const cc = c[s] || c.pending;
    return <span className="text-[9px] font-display px-2 py-0.5 rounded-full" style={{background:cc.bg,color:cc.color}}>{s.toUpperCase()}</span>;
  };

  const tabs: { id: ModTab; label: string; icon: typeof Users }[] = [
    { id: "players", label: "PLAYERS",   icon: Users },
    { id: "reports", label: pendingReports > 0 ? `REPORTS(${pendingReports})` : "REPORTS", icon: Flag },
    { id: "kyc",     label: pendingKyc > 0 ? `KYC(${pendingKyc})` : "KYC", icon: Shield },
    { id: "ann",     label: "ANN",       icon: Megaphone },
    { id: "results", label: "RESULTS",   icon: Medal },
    { id: "audit",   label: "MY AUDIT",  icon: FileText },
  ];

  return (
    <div className="app-screen">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-3 glass border-b sticky top-0 z-40" style={{borderColor:"hsl(260 15% 18% / 0.3)"}}>
        <button onClick={() => navigate("/")} className="w-8 h-8 rounded-full flex items-center justify-center" style={{background:"hsl(255 15% 15%)"}}>
          <ArrowLeft className="w-4 h-4" style={{color:"hsl(0 0% 95%)"}} />
        </button>
        <div className="flex-1">
          <h1 className="font-display text-sm font-bold tracking-wider" style={{color:"hsl(0 0% 95%)"}}>MODERATOR PANEL</h1>
          <p className="text-[9px] font-body" style={{color:"hsl(200 80% 55%)"}}>Content Moderation Access</p>
        </div>
        <div className="flex items-center gap-2">
          {(pendingReports + pendingKyc) > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-display" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)"}}>
              {pendingReports + pendingKyc} pending
            </span>
          )}
          <button onClick={() => { signOut(); navigate("/login"); }} className="text-xs font-display px-3 py-1.5 rounded-full" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)"}}>LOGOUT</button>
        </div>
      </header>

      {/* Permission notice */}
      <div className="mx-4 mt-2 px-3 py-2 rounded-xl flex items-center gap-2" style={{background:"hsl(200 80% 55% / 0.1)",border:"1px solid hsl(200 80% 55% / 0.25)"}}>
        <Lock className="w-3 h-3 flex-shrink-0" style={{color:"hsl(200 80% 55%)"}} />
        <p className="text-[9px] font-body" style={{color:"hsl(200 80% 65%)"}}>
          Moderator panel — Money flow (deposits/withdrawals/wallet) aur role management sirf Admin ke paas hai.
        </p>
      </div>

      {msg && (
        <div className="mx-4 mt-2 px-4 py-2 rounded-xl text-sm font-body text-center" style={{background:"hsl(270 100% 65% / 0.15)",border:"1px solid hsl(270 100% 65% / 0.3)",color:"hsl(270 100% 80%)"}}>
          {msg}
        </div>
      )}

      {/* Tab bar */}
      <div className="flex gap-1 px-4 py-2 overflow-x-auto" style={{scrollbarWidth:"none"}}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="flex items-center gap-1 px-3 py-2 rounded-xl font-display text-[10px] tracking-wider whitespace-nowrap transition-all"
            style={tab === t.id ? {background:"hsl(200 80% 55%)",color:"white"} : {background:"hsl(255 15% 15%)",color:"hsl(250 10% 55%)"}}>
            <t.icon className="w-3 h-3" /> {t.label}
          </button>
        ))}
      </div>

      <div className="screen-content px-4">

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
                      {p.is_banned && <span className="text-[9px] font-display px-1.5 py-0.5 rounded-full" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)"}}>BANNED</span>}
                      {p.is_muted && <span className="text-[9px] font-display px-1.5 py-0.5 rounded-full" style={{background:"hsl(40 100% 55% / 0.2)",color:"hsl(40 100% 65%)"}}>MUTED</span>}
                    </div>
                    <p className="text-[10px] font-body truncate" style={{color:"hsl(250 10% 55%)"}}>{p.email}</p>
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 45%)"}}>FF: {p.ff_uid || "—"} · {p.registrations} matches</p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => handleBan(p)} className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1"
                    style={p.is_banned ? {background:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"} : {background:"hsl(0 80% 55% / 0.15)",color:"hsl(0 80% 70%)"}}>
                    <Ban className="w-3 h-3" /> {p.is_banned ? "UNBAN" : "BAN"}
                  </button>
                  <button onClick={() => handleMute(p)} className="flex-1 py-1.5 rounded-lg font-display text-[10px] flex items-center justify-center gap-1"
                    style={p.is_muted ? {background:"hsl(120 60% 45% / 0.15)",color:"hsl(120 60% 60%)"} : {background:"hsl(40 100% 55% / 0.15)",color:"hsl(40 100% 65%)"}}>
                    {p.is_muted ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                    {p.is_muted ? "UNMUTE" : "MUTE"}
                  </button>
                </div>
                {/* Role is read-only for moderators */}
                {me?.id !== p.id && (
                  <p className="mt-1.5 text-[9px] font-body text-center" style={{color:"hsl(250 10% 40%)"}}>
                    Role management sirf Admin ke paas hai
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── REPORTS ─────────────────────────────────────── */}
        {tab === "reports" && (
          <div className="pt-2 space-y-2 pb-4">
            {reports.length === 0 ? (
              <div className="glass-card p-8 text-center"><p className="font-body text-sm" style={{color:"hsl(250 10% 55%)"}}>No reports</p></div>
            ) : reports.map(r => (
              <div key={r.id} className="glass-card p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>Reported UID: {r.reported_uid}</p>
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>By: {r.reporter_name}</p>
                    <p className="text-[10px] font-body" style={{color:"hsl(250 10% 45%)"}}>{r.reason}</p>
                    <p className="text-[9px] font-body" style={{color:"hsl(250 10% 35%)"}}>{new Date(r.created_at).toLocaleString("en-IN")}</p>
                  </div>
                  {statusBadge(r.status)}
                </div>
                {r.status === "pending" && (
                  <div className="flex gap-2">
                    <button onClick={() => handleReport(r.id, "reviewed")} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 60%)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                      <CheckCircle className="w-3 h-3"/> REVIEWED
                    </button>
                    <button onClick={() => handleReport(r.id, "dismissed")} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                      <XCircle className="w-3 h-3"/> DISMISS
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── KYC ─────────────────────────────────────────── */}
        {tab === "kyc" && (
          <div className="pt-2 space-y-2 pb-4">
            {kycUsers.length === 0 ? (
              <div className="glass-card p-8 text-center"><p className="font-body text-sm" style={{color:"hsl(250 10% 55%)"}}>No pending KYC requests</p></div>
            ) : kycUsers.map(u => (
              <div key={u.id} className="glass-card p-3 space-y-2">
                <div>
                  <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>{u.display_name}</p>
                  <p className="text-[10px] font-body" style={{color:"hsl(250 10% 55%)"}}>{u.email}</p>
                  <p className="text-[10px] font-body" style={{color:"hsl(250 10% 45%)"}}>FF UID: {u.ff_uid || "—"}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleKycApprove(u.id)} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(120 60% 45% / 0.2)",color:"hsl(120 60% 60%)",border:"1px solid hsl(120 60% 45% / 0.3)"}}>
                    <CheckCircle className="w-3 h-3"/> APPROVE
                  </button>
                  <button onClick={() => handleKycReject(u.id)} className="flex-1 py-2 rounded-xl font-display text-[10px] flex items-center justify-center gap-1" style={{background:"hsl(0 80% 55% / 0.2)",color:"hsl(0 80% 70%)",border:"1px solid hsl(0 80% 55% / 0.3)"}}>
                    <XCircle className="w-3 h-3"/> REJECT
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── ANNOUNCEMENTS ───────────────────────────────── */}
        {tab === "ann" && (
          <div className="pt-2 space-y-3 pb-4">
            <div className="glass-card p-4 space-y-3">
              <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>POST ANNOUNCEMENT</p>
              <select className={ic} style={icStyle} value={annTourneyId} onChange={e => setAnnTourneyId(e.target.value)}>
                <option value="">Select tournament...</option>
                {tournaments.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <textarea className="w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none resize-none" style={{...icStyle,minHeight:"80px"}}
                placeholder="Players ko message..." value={annMsg} onChange={e => setAnnMsg(e.target.value)} rows={3} />
              <button onClick={handleAnn} className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2" style={{background:"hsl(200 80% 55%)",color:"white"}}>
                <Megaphone className="w-4 h-4"/> POST ANNOUNCEMENT
              </button>
            </div>
          </div>
        )}

        {/* ── RESULTS ─────────────────────────────────────── */}
        {tab === "results" && (
          <div className="pt-2 space-y-3 pb-4">
            <div className="glass-card p-4 space-y-3">
              <p className="font-display text-xs font-bold" style={{color:"hsl(0 0% 95%)"}}>ADD MATCH RESULT</p>
              <select className={ic} style={icStyle} value={resTourneyId} onChange={e=>setResTourneyId(e.target.value)}>
                <option value="">Select tournament...</option>
                {tournaments.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Rank</label>
                  <input type="number" min="1" value={resRank} onChange={e=>setResRank(+e.target.value)} className={ic} style={icStyle} /></div>
                <div><label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Prize (Coins)</label>
                  <input type="number" min="0" value={resPrize} onChange={e=>setResPrize(+e.target.value)} className={ic} style={icStyle} /></div>
              </div>
              <input className={ic} style={icStyle} placeholder="Player Name" value={resName} onChange={e=>setResName(e.target.value)} />
              <input className={ic} style={icStyle} placeholder="FF UID" value={resUid} onChange={e=>setResUid(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <div><label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Kills</label>
                  <input type="number" min="0" value={resKills} onChange={e=>setResKills(+e.target.value)} className={ic} style={icStyle} /></div>
                <div><label className="text-[10px] font-body mb-1 block" style={{color:"hsl(250 10% 55%)"}}>Points</label>
                  <input type="number" min="0" value={resPoints} onChange={e=>setResPoints(+e.target.value)} className={ic} style={icStyle} /></div>
              </div>
              <button onClick={handleSaveResult} className="w-full py-3 rounded-xl font-display text-xs flex items-center justify-center gap-2" style={{background:"hsl(200 80% 55%)",color:"white"}}>
                <Save className="w-4 h-4"/> SAVE RESULT
              </button>
            </div>
          </div>
        )}

        {/* ── MY AUDIT LOG ────────────────────────────────── */}
        {tab === "audit" && (
          <div className="pt-2 space-y-2 pb-4">
            <p className="text-[10px] font-body px-1 mb-2" style={{color:"hsl(250 10% 55%)"}}>
              Yahan sirf aapke apne actions dikhte hain. Admin full audit log dekh sakta hai.
            </p>
            {auditLogs.length === 0 ? (
              <div className="glass-card p-8 text-center"><p className="font-body text-sm" style={{color:"hsl(250 10% 55%)"}}>Koi action nahi mila abhi tak</p></div>
            ) : auditLogs.map(l => (
              <div key={l.id} className="glass-card p-3">
                <div className="flex items-center justify-between">
                  <p className="font-display text-[10px] font-bold" style={{color:"hsl(200 80% 65%)"}}>{l.action}</p>
                  <p className="text-[9px] font-body" style={{color:"hsl(250 10% 45%)"}}>{new Date(l.created_at).toLocaleString("en-IN")}</p>
                </div>
                {l.note && <p className="text-[10px] font-body mt-0.5" style={{color:"hsl(250 10% 60%)"}}>{l.note}</p>}
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  );
};

export default Moderator;
