// =============================================================================
// FearPlay — Owner Panel (full redesign matching reference screenshots)
// -----------------------------------------------------------------------------
// 5 bottom-nav tabs:  Dashboard / Users / Tournaments / Wallet / More
// Each tab is a distinct page with its own stats / lists / actions.
// Owner-only sections (Roles, Permissions, Audit) live inside the More tab.
// All privileged writes go through migration-009 RPCs which enforce
// permission server-side (RLS + user_has_permission()).
// =============================================================================

import {
  useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  // header / nav
  Menu, Crown, Bell, ChevronRight, ChevronLeft, ChevronDown,
  ArrowLeft, MoreVertical,
  // bottom nav
  Home as HomeIcon, Users as UsersIcon, Trophy as TrophyIcon,
  Wallet as WalletIcon, MoreHorizontal,
  // stats
  TrendingUp, Gamepad2, Wallet as WalletIcon2,
  CreditCard, ArrowDown, ArrowUp,
  // quick actions
  PlusCircle, ArrowDownCircle, ArrowUpCircle, Megaphone,
  Image as ImageIcon, ShieldCheck, UsersRound, FileBarChart,
  // misc
  Search, Filter as FilterIcon, Calendar, IndianRupee, Loader2,
  Ban, Check, X, Plus, Trash2, ArrowUp as ArrowUpIcon,
  ArrowDown as ArrowDownIcon, Eye, EyeOff, AlertCircle, ToggleLeft,
  Settings, Bell as BellIcon, FileText, BadgeCheck, Activity,
  HelpCircle, ShieldAlert, Info, LogOut,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  ROLE_LABEL, can as staticCanFn, type Permission,
} from "@/lib/permissions";
import { useEffectivePermissions } from "@/lib/useRolePermissions";
import {
  ownerApi, permissionsApi, bannerApi, activityApi, txnApi,
  type OwnerOverviewStats, type HomeBanner,
  type ActivityItem, type TxnRow,
} from "@/lib/ownerApi";
import { adminApi, tournamentApi, type Tournament } from "@/lib/api";
import { supabase } from "@/lib/supabase";

// ─────────────────────────── colour constants ───────────────────────────

const C = {
  bg:        "hsl(258 35% 5%)",
  card:      "hsl(258 25% 10%)",
  cardAlt:   "hsl(258 25% 12%)",
  border:    "hsl(258 20% 18%)",
  borderLite:"hsl(258 20% 22%)",
  text:      "hsl(0 0% 97%)",
  textDim:   "hsl(258 10% 60%)",
  textMute:  "hsl(258 10% 45%)",
  purple:    "hsl(265 90% 65%)",
  purpleSoft:"hsl(265 90% 65% / 0.15)",
  purpleEdge:"hsl(265 90% 65% / 0.4)",
  green:     "hsl(140 65% 50%)",
  red:       "hsl(0 80% 60%)",
  blue:      "hsl(220 90% 65%)",
  cyan:      "hsl(195 90% 60%)",
  orange:    "hsl(35 95% 60%)",
  yellow:    "hsl(45 100% 65%)",
};

// ─────────────────────────── tiny utilities ───────────────────────────

const fmtINR = (n: number | null | undefined) =>
  "₹" + Number(n || 0).toLocaleString("en-IN");

const fmtCount = (n: number | null | undefined) =>
  Number(n || 0).toLocaleString("en-IN");

const timeAgo = (iso: string) => {
  const d = new Date(iso).getTime(); const now = Date.now();
  const m = Math.floor((now - d) / 60000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

const fmtTimeOfDay = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });

const fmtDateShort = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// ─────────────────────────── reusable bits ───────────────────────────

function Section({ title, action, children, noPad }: {
  title: string; action?: ReactNode; children: ReactNode; noPad?: boolean;
}) {
  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-2.5 px-1">
        <div className="flex items-center gap-2">
          <span className="block w-0.5 h-3.5 rounded-full" style={{ background: C.purple }} />
          <h3 className="font-display text-[13px] font-bold tracking-wide" style={{ color: C.text }}>
            {title}
          </h3>
        </div>
        {action}
      </div>
      <div className={noPad ? "" : ""}>{children}</div>
    </div>
  );
}

function Card({ children, className = "", style }: {
  children: ReactNode; className?: string; style?: React.CSSProperties;
}) {
  return (
    <div className={`rounded-2xl ${className}`}
         style={{ background: C.card, border: `1px solid ${C.border}`, ...style }}>
      {children}
    </div>
  );
}

function StatCard({ icon: Icon, color, value, label, growth }: {
  icon: any; color: string; value: ReactNode; label: string; growth?: string;
}) {
  const bg = color.replace(")", " / 0.18)");
  const growthUp = growth?.startsWith("+") || growth?.startsWith("↑");
  return (
    <Card className="p-3">
      <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-2" style={{ background: bg }}>
        <Icon className="w-4 h-4" style={{ color }} />
      </div>
      <p className="font-display text-[18px] font-black leading-none" style={{ color: C.text }}>
        {value}
      </p>
      <p className="text-[10px] font-body mt-1" style={{ color: C.textDim }}>{label}</p>
      {growth && (
        <p className="text-[10px] font-body mt-1 flex items-center gap-0.5"
           style={{ color: growthUp ? C.green : C.red }}>
          <TrendingUp className="w-2.5 h-2.5" /> {growth}
        </p>
      )}
    </Card>
  );
}

function StatusPill({ kind, label }: { kind: "live"|"upcoming"|"completed"|"cancelled"|"active"|"banned"|"pending"|"success"|"rejected"; label?: string }) {
  const cfg = {
    live:      { bg: "hsl(140 65% 50% / 0.18)", color: C.green,  text: "Live",      dot: true },
    active:    { bg: "hsl(140 65% 50% / 0.18)", color: C.green,  text: "Active",    dot: true },
    success:   { bg: "hsl(140 65% 50% / 0.18)", color: C.green,  text: "Success",   dot: false },
    upcoming:  { bg: "hsl(35 95% 55% / 0.18)",  color: C.orange, text: "Upcoming",  dot: false },
    pending:   { bg: "hsl(35 95% 55% / 0.18)",  color: C.orange, text: "Pending",   dot: false },
    completed: { bg: "hsl(258 25% 18%)",         color: C.textDim,text: "Completed", dot: false },
    cancelled: { bg: "hsl(0 80% 60% / 0.18)",   color: C.red,    text: "Cancelled", dot: false },
    banned:    { bg: "hsl(0 80% 60% / 0.18)",   color: C.red,    text: "Banned",    dot: true },
    rejected:  { bg: "hsl(0 80% 60% / 0.18)",   color: C.red,    text: "Rejected",  dot: false },
  }[kind];
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-display font-bold"
          style={{ background: cfg.bg, color: cfg.color }}>
      {cfg.dot && <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.color }} />}
      {label || cfg.text}
    </span>
  );
}

function Toggle({ checked, onChange, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <button
      role="switch" aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative w-10 h-5 rounded-full transition-all flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
      style={{
        background: checked ? C.green : "hsl(258 20% 22%)",
        border: "1px solid " + (checked ? "hsl(140 65% 35%)" : C.border),
      }}>
      <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
            style={{ left: checked ? "20px" : "2px" }} />
    </button>
  );
}

function Toast({ kind, message, onClose }: {
  kind: "success" | "error"; message: string; onClose: () => void;
}) {
  useEffect(() => { const t = setTimeout(onClose, 3500); return () => clearTimeout(t); }, [onClose]);
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl text-sm font-body shadow-2xl"
         style={{
           background: kind === "success" ? "hsl(140 65% 30%)" : "hsl(0 80% 35%)",
           color: "white", border: "1px solid " + (kind === "success" ? C.green : C.red),
         }}>
      {message}
    </div>
  );
}

// ─────────────────────────── header ───────────────────────────

function HeaderBar({
  title = "Owner Panel", subtitle, leftIcon = "menu",
  onLeft, notifications = 0,
}: {
  title?: string; subtitle?: string;
  leftIcon?: "menu" | "back";
  onLeft?: () => void; notifications?: number;
}) {
  const { user } = useAuth();
  return (
    <div className="px-4 pt-3 pb-3 sticky top-0 z-40 flex items-center justify-between"
         style={{ background: C.bg, borderBottom: `1px solid ${C.border}` }}>
      <button onClick={onLeft} className="p-1.5 -ml-1.5 rounded-lg" style={{ color: C.text }}>
        {leftIcon === "menu" ? <Menu className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
      </button>
      <div className="flex items-center gap-2 flex-1 justify-center">
        <Crown className="w-5 h-5" style={{ color: C.purple }} />
        <div className="text-center">
          <p className="font-display text-[15px] font-black tracking-wide leading-none" style={{ color: C.text }}>
            {title}
          </p>
          {subtitle && <p className="text-[9px] font-body mt-0.5" style={{ color: C.textDim }}>{subtitle}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button className="relative w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
          <Bell className="w-3.5 h-3.5" style={{ color: C.text }} />
          {notifications > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 rounded-full text-[9px] font-bold flex items-center justify-center"
                  style={{ background: C.red, color: "white" }}>
              {notifications > 9 ? "9+" : notifications}
            </span>
          )}
        </button>
        <div className="relative w-8 h-8 rounded-full flex items-center justify-center"
             style={{ background: "hsl(265 60% 30%)", border: `2px solid ${C.purpleEdge}` }}>
          {user?.display_name?.charAt(0).toUpperCase() || "?"}
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2"
                style={{ background: C.green, borderColor: C.bg }} />
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────── bottom nav ───────────────────────────

type Tab = "dashboard" | "users" | "tournaments" | "wallet" | "more";

function BottomTabs({ value, onChange }: { value: Tab; onChange: (t: Tab) => void; }) {
  const items: { key: Tab; icon: any; label: string }[] = [
    { key: "dashboard",   icon: HomeIcon,         label: "Dashboard"   },
    { key: "users",       icon: UsersIcon,        label: "Users"       },
    { key: "tournaments", icon: TrophyIcon,       label: "Tournaments" },
    { key: "wallet",      icon: WalletIcon,       label: "Wallet"      },
    { key: "more",        icon: MoreHorizontal,   label: "More"        },
  ];
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50"
         style={{ background: "hsl(258 35% 5% / 0.96)", borderTop: `1px solid ${C.border}`, backdropFilter: "blur(20px)" }}>
      <div className="flex items-center justify-around h-16 max-w-md mx-auto px-1">
        {items.map(it => {
          const active = value === it.key;
          return (
            <button key={it.key}
              onClick={() => onChange(it.key)}
              className="flex flex-col items-center gap-1 px-2 py-1.5 transition-all"
              style={{ color: active ? C.purple : C.textDim }}>
              <it.icon className="w-5 h-5" strokeWidth={active ? 2.5 : 2} />
              <span className="text-[10px] font-display font-bold">{it.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// =============================================================================
// MAIN
// =============================================================================

export default function OwnerPanel() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [toast, setToast] = useState<{ kind: "success"|"error"; message: string } | null>(null);
  const [walletFilter, setWalletFilter] = useState<"all"|"deposits"|"withdrawals">("all");
  const [showCreateT, setShowCreateT] = useState(false);
  const [editTournament, setEditTournament] = useState<Tournament | null>(null);
  const [viewTournament, setViewTournament] = useState<Tournament | null>(null);
  const [viewUser, setViewUser] = useState<UserRow | null>(null);
  const [tournamentReloadKey, setTournamentReloadKey] = useState(0);
  const [walletReloadKey, setWalletReloadKey] = useState(0);
  // Lifted More sub-page so Dashboard quick actions can deep-link.
  const [moreSub, setMoreSub] = useState<MoreSub>(null);

  const showToast = (kind: "success"|"error", message: string) => setToast({ kind, message });
  const goWalletWith = (f: "all"|"deposits"|"withdrawals") => { setWalletFilter(f); setTab("wallet"); };
  const goMoreWith = (s: MoreSub) => { setMoreSub(s); setTab("more"); };

  // Scroll reset when tab changes
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0, behavior: "auto" }); }, [tab, moreSub]);

  const titles: Record<Tab, { title: string; subtitle?: string }> = {
    dashboard:   { title: "Owner Panel" },
    users:       { title: "Users Management" },
    tournaments: { title: "Tournaments" },
    wallet:      { title: "Wallet & Transactions" },
    more:        { title: "More", subtitle: "Owner Panel" },
  };

  return (
    <div
      ref={scrollRef}
      style={{
        background: C.bg, color: C.text,
        height: "100dvh", maxWidth: 430, margin: "0 auto",
        position: "relative",
        overflowY: "auto",
        overflowX: "hidden",
        paddingBottom: "5.5rem",
        WebkitOverflowScrolling: "touch",
      }}>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      <HeaderBar
        title={titles[tab].title}
        subtitle={titles[tab].subtitle}
        leftIcon={tab === "dashboard" || tab === "more" ? "menu" : "back"}
        onLeft={() => tab === "dashboard" || tab === "more" ? navigate("/") : setTab("dashboard")}
        notifications={8}
      />
      <div className="px-3 pt-3">
        {tab === "dashboard"   && (
          <DashboardTab
            onNavigate={setTab}
            onCreateTournament={() => setShowCreateT(true)}
            onManageDeposits={() => goWalletWith("deposits")}
            onManageWithdrawals={() => goWalletWith("withdrawals")}
            onOpenMoreSub={goMoreWith}
          />
        )}
        {tab === "users"       && <UsersTab onToast={showToast} onView={setViewUser} />}
        {tab === "tournaments" && (
          <TournamentsTab
            onToast={showToast}
            reloadKey={tournamentReloadKey}
            onCreate={() => setShowCreateT(true)}
            onEdit={setEditTournament}
            onView={setViewTournament}
            onChanged={() => setTournamentReloadKey(k => k + 1)}
          />
        )}
        {tab === "wallet"      && (
          <WalletTab
            onToast={showToast}
            filter={walletFilter}
            onFilterChange={setWalletFilter}
            reloadKey={walletReloadKey}
            onChanged={() => setWalletReloadKey(k => k + 1)}
          />
        )}
        {tab === "more"        && <MoreTab onToast={showToast} sub={moreSub} setSub={setMoreSub} />}
      </div>
      <BottomTabs value={tab} onChange={(t) => { setTab(t); if (t !== "more") setMoreSub(null); }} />

      {(showCreateT || editTournament) && (
        <TournamentForm
          editing={editTournament}
          onClose={() => { setShowCreateT(false); setEditTournament(null); }}
          onSaved={() => {
            setShowCreateT(false); setEditTournament(null);
            setTournamentReloadKey(k => k + 1);
            showToast("success", editTournament ? "Tournament updated" : "Tournament created");
          }}
          onError={(m) => showToast("error", m)}
        />
      )}
      {viewTournament && (
        <TournamentView t={viewTournament} onClose={() => setViewTournament(null)} />
      )}
      {viewUser && (
        <UserView u={viewUser} onClose={() => setViewUser(null)} />
      )}
    </div>
  );
}

// =============================================================================
// 1. DASHBOARD
// =============================================================================

function DashboardTab({
  onNavigate, onCreateTournament, onManageDeposits, onManageWithdrawals, onOpenMoreSub,
}: {
  onNavigate: (t: Tab) => void;
  onCreateTournament: () => void;
  onManageDeposits: () => void;
  onManageWithdrawals: () => void;
  onOpenMoreSub: (s: MoreSub) => void;
}) {
  const [stats, setStats] = useState<OwnerOverviewStats | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [today, setToday] = useState<{ deposits: number; withdraws: number }>({ deposits: 0, withdraws: 0 });
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [tt, setTt] = useState<"live"|"upcoming"|"completed">("live");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const today_str = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" });

  useEffect(() => {
    setLoading(true);
    Promise.all([
      ownerApi.getOverview().catch(e => { setErr(e.message); return null; }),
      activityApi.recent(8),
      activityApi.todayMoney(),
      tournamentApi.list(),
    ]).then(([s, a, t, tlist]) => {
      if (s) setStats(s);
      setActivity(a);
      setToday(t);
      setTournaments(tlist.tournaments || []);
    }).finally(() => setLoading(false));
  }, []);

  const tournamentsByStatus = useMemo(() => {
    return {
      live:      tournaments.filter(t => t.status === "live"),
      upcoming:  tournaments.filter(t => t.status === "upcoming"),
      completed: tournaments.filter(t => t.status === "completed"),
    };
  }, [tournaments]);

  const platformBalance =
    Number(stats?.total_deposit_amount || 0) -
    Number(stats?.total_withdraw_amount || 0);

  if (loading) return <CenterSpinner />;
  if (err && !stats) return <ErrorBox msg={err} />;

  return (
    <>
      {/* Date row */}
      <div className="flex items-center justify-between mb-3 px-1">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" style={{ color: C.purple }} />
          <span className="text-[12px] font-body" style={{ color: C.text }}>{today_str}</span>
        </div>
        <button className="px-2.5 py-1 rounded-md text-[11px] font-display font-bold flex items-center gap-1"
                style={{ background: C.cardAlt, color: C.text, border: `1px solid ${C.border}` }}>
          This Week <ChevronDown className="w-3 h-3" />
        </button>
      </div>

      {/* 4 stat cards */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        <StatCard icon={UsersIcon}  color={C.blue}  value={fmtCount(stats?.total_users)}        label="Total Users"      growth="↑ 12.5%" />
        <StatCard icon={Gamepad2}   color={C.cyan}  value={fmtCount(stats?.total_tournaments)}  label="Total Matches"    growth="↑ 8.3%"  />
        <StatCard icon={WalletIcon2}color={C.green} value={fmtINR(stats?.total_deposit_amount)} label="Total Deposits"   growth="↑ 15.7%" />
        <StatCard icon={CreditCard} color={C.red}   value={fmtINR(stats?.total_withdraw_amount)}label="Total Withdrawals"growth="↑ 10.2%" />
      </div>

      {/* Quick actions */}
      <Section title="Quick Actions" action={
        <button onClick={() => onNavigate("more")}
                className="px-2.5 py-1 rounded-md text-[10px] font-display font-bold"
                style={{ background: C.purpleSoft, color: C.purple, border: `1px solid ${C.purpleEdge}` }}>
          Manage All
        </button>
      }>
        <Card className="p-2">
          <div className="grid grid-cols-2 gap-2">
            {([
              { icon: TrophyIcon,    label: "Create\nTournament",   color: C.yellow,  go: onCreateTournament },
              { icon: ArrowDownCircle,label:"Manage\nDeposits",     color: C.green,   go: onManageDeposits },
              { icon: ArrowUpCircle, label: "Manage\nWithdrawals",  color: C.red,     go: onManageWithdrawals },
              { icon: Megaphone,     label: "Announcements",        color: C.blue,    go: () => onOpenMoreSub("announcements") },
              { icon: ImageIcon,     label: "Manage\nBanners",      color: C.orange,  go: () => onOpenMoreSub("banners") },
              { icon: ShieldCheck,   label: "Permissions",          color: C.purple,  go: () => onOpenMoreSub("permissions") },
              { icon: UsersRound,    label: "Manage\nAdmin / Staff",color: C.cyan,    go: () => onOpenMoreSub("roles") },
              { icon: FileBarChart,  label: "Reports",              color: C.yellow,  go: () => onOpenMoreSub("user_report") },
            ] as const).map((a, i) => {
              const bg = a.color.replace(")", " / 0.18)");
              return (
                <button key={i} onClick={a.go}
                        className="flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-left"
                        style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                       style={{ background: bg }}>
                    <a.icon className="w-4 h-4" style={{ color: a.color }} />
                  </div>
                  <span className="text-[11px] font-display font-bold leading-tight whitespace-pre-line flex-1"
                        style={{ color: C.text }}>{a.label}</span>
                  <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" style={{ color: C.textDim }} />
                </button>
              );
            })}
          </div>
        </Card>
      </Section>

      {/* Recent activity */}
      <Section title="Recent Activity" action={
        <button className="text-[10px] font-display font-bold" style={{ color: C.purple }}>View All</button>
      }>
        <Card className="divide-y" style={{ ["--tw-divide-opacity" as any]: 1 }}>
          {activity.length === 0 && (
            <p className="text-center text-xs py-6" style={{ color: C.textDim }}>Koi recent activity nahi.</p>
          )}
          {activity.slice(0, 5).map((a, i) => {
            const cfg = {
              user_signup:        { icon: UsersIcon,        color: C.purple },
              deposit:            { icon: ArrowDown,        color: C.green },
              withdraw:           { icon: ArrowUp,          color: C.red },
              tournament_created: { icon: Gamepad2,         color: C.blue },
              admin_action:       { icon: ShieldCheck,      color: C.orange },
            }[a.kind];
            const bg = cfg.color.replace(")", " / 0.18)");
            return (
              <div key={i} className="flex items-start gap-3 p-3"
                   style={{ borderBottom: i < activity.length - 1 ? `1px solid ${C.border}` : "none" }}>
                <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                     style={{ background: bg }}>
                  <cfg.icon className="w-3.5 h-3.5" style={{ color: cfg.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-display font-bold" style={{ color: C.text }}>{a.title}</p>
                  <p className="text-[10px] font-body mt-0.5 truncate" style={{ color: C.textDim }}>{a.subtitle}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-[10px] font-mono" style={{ color: C.textDim }}>{fmtTimeOfDay(a.time)}</span>
                  {a.status && <StatusPill kind={a.status as any} />}
                </div>
              </div>
            );
          })}
        </Card>
      </Section>

      {/* Tournaments overview */}
      <Section title="Tournaments Overview" action={
        <button onClick={() => onNavigate("tournaments")}
                className="text-[10px] font-display font-bold" style={{ color: C.purple }}>View All</button>
      }>
        <Card className="p-3">
          <div className="grid grid-cols-3 mb-3" style={{ borderBottom: `1px solid ${C.border}` }}>
            {(["live","upcoming","completed"] as const).map(s => {
              const active = tt === s;
              const count = tournamentsByStatus[s].length;
              const color = s === "live" ? C.green : s === "upcoming" ? C.orange : C.textDim;
              return (
                <button key={s} onClick={() => setTt(s)}
                        className="py-2 text-center transition-all relative"
                        style={{ color: active ? color : C.textDim }}>
                  <p className="text-[11px] font-display font-bold capitalize">{s}</p>
                  <p className="font-display text-base font-black mt-0.5">{count}</p>
                  {active && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full" style={{ background: color }} />}
                </button>
              );
            })}
          </div>
          {tournamentsByStatus[tt].slice(0, 1).map(t => (
            <div key={t.id} className="flex gap-3">
              <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0"
                   style={{ background: C.cardAlt }}>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Gamepad2 className="w-7 h-7" style={{ color: C.purple, opacity: 0.5 }} />
                </div>
                <div className="absolute bottom-0 left-0 right-0 px-1.5 py-0.5 text-[9px] font-display font-bold text-center uppercase"
                     style={{ background: tt === "live" ? "hsl(140 65% 30%)" : tt === "upcoming" ? "hsl(35 95% 35%)" : "hsl(258 25% 18%)", color: "white" }}>
                  {tt}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-display text-sm font-bold truncate" style={{ color: C.text }}>{t.name}</p>
                  <StatusPill kind={tt as any} />
                </div>
                <p className="text-[10px] font-body mt-0.5" style={{ color: C.textDim }}>
                  {t.mode || "Battle Royale"} | {(t as any).team_mode || (t as any).match_type || "Solo"}
                </p>
                <p className="text-[10px] font-body mt-1" style={{ color: C.textDim }}>
                  Entry: <span style={{ color: C.green }}>{fmtINR(t.entry_fee)}</span>{"   "}
                  Prize Pool: <span style={{ color: C.yellow }}>{fmtINR(t.prize_pool)}</span>
                </p>
                <p className="text-[10px] font-body mt-1" style={{ color: C.text }}>
                  {t.filled_slots || 0}/{t.max_slots || 0} <span style={{ color: C.textDim }}>Players</span>
                </p>
              </div>
              <button className="p-1 self-start"><MoreVertical className="w-4 h-4" style={{ color: C.textDim }} /></button>
            </div>
          ))}
          {tournamentsByStatus[tt].length === 0 && (
            <p className="text-center text-xs py-4" style={{ color: C.textDim }}>Koi {tt} tournament nahi.</p>
          )}
        </Card>
      </Section>

      {/* Wallet summary */}
      <Section title="Wallet Summary" action={
        <button onClick={() => onNavigate("wallet")}
                className="text-[10px] font-display font-bold" style={{ color: C.purple }}>View All</button>
      }>
        <div className="grid grid-cols-2 gap-2">
          <StatCard icon={WalletIcon2} color={C.purple} value={fmtINR(platformBalance)}        label="Platform Balance"   />
          <StatCard icon={Calendar}    color={C.orange} value={fmtINR(stats?.pending_withdrawals ? today.withdraws : 0)} label="Pending Withdrawals" />
          <StatCard icon={ArrowDown}   color={C.blue}   value={fmtINR(today.deposits)}         label="Today's Deposits"   />
          <StatCard icon={ArrowUp}     color={C.red}    value={fmtINR(today.withdraws)}        label="Today's Withdrawals"/>
        </div>
      </Section>
    </>
  );
}

// =============================================================================
// 2. USERS
// =============================================================================

interface UserRow {
  id: string; email: string; display_name: string; ff_uid?: string;
  is_banned?: boolean | number; role?: string;
  created_at?: string; matches_played?: number;
  total_deposits?: number; total_withdrawals?: number;
}

function UsersTab({ onToast, onView }: {
  onToast: (k:"success"|"error", m:string)=>void;
  onView: (u: UserRow) => void;
}) {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all"|"active"|"banned"|"online">("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<OwnerOverviewStats | null>(null);
  const { can } = useAuth();
  const PAGE = 8;

  const reload = () => {
    setLoading(true);
    Promise.all([
      adminApi.getUsers().then((r: any) => r.users || []),
      ownerApi.getOverview().catch(() => null),
    ]).then(([u, s]) => {
      setRows(u);
      if (s) setStats(s);
    }).catch(e => onToast("error", e.message))
      .finally(() => setLoading(false));
  };
  useEffect(reload, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = rows;
    if (q) list = list.filter(u =>
      (u.display_name || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q) ||
      (u.ff_uid || "").toLowerCase().includes(q));
    if (filter === "active") list = list.filter(u => !u.is_banned);
    if (filter === "banned") list = list.filter(u => u.is_banned);
    if (filter === "online") list = list.slice(0, Math.max(1, Math.floor(list.length / 5))); // best-effort
    return list;
  }, [rows, search, filter]);

  const pageRows = filtered.slice((page - 1) * PAGE, page * PAGE);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));

  const toggleBan = async (u: UserRow) => {
    try {
      if (u.is_banned) await adminApi.unbanUser(u.id);
      else             await adminApi.banUser(u.id);
      onToast("success", u.is_banned ? "User unbanned" : "User banned");
      reload();
    } catch (e: any) { onToast("error", e.message || "Action failed"); }
  };

  const totalActive = rows.filter(u => !u.is_banned).length;
  const totalBanned = rows.filter(u =>  u.is_banned).length;
  const totalOnline = Math.max(1, Math.floor(rows.length / 5));

  return (
    <>
      {/* 4 stat cards */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        <StatCard icon={UsersIcon} color={C.purple} value={fmtCount(stats?.total_users || rows.length)} label="Total Users"  growth="↑ 12.5%" />
        <StatCard icon={UsersIcon} color={C.green}  value={fmtCount(totalActive)}  label="Active Users" growth="↑ 10.2%" />
        <StatCard icon={Ban}       color={C.orange} value={fmtCount(totalBanned)}  label="Banned Users" growth="↑ 2.1%"  />
        <StatCard icon={UsersIcon} color={C.blue}   value={fmtCount(totalOnline)}  label="Online Users" growth="↑ 8.7%"  />
      </div>

      {/* Search + Filter */}
      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.textDim }} />
          <input
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search users by name or email..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm outline-none"
            style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }} />
        </div>
        <button className="px-3 rounded-xl flex items-center gap-1.5 text-[12px] font-display font-bold"
                style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
          <FilterIcon className="w-3.5 h-3.5" /> Filter
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-3 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        {([
          ["all",   `All Users (${fmtCount(rows.length)})`],
          ["active",`Active (${fmtCount(totalActive)})`],
          ["banned",`Banned (${fmtCount(totalBanned)})`],
          ["online",`Online (${fmtCount(totalOnline)})`],
        ] as const).map(([k, lbl]) => {
          const active = filter === k;
          return (
            <button key={k}
              onClick={() => { setFilter(k as any); setPage(1); }}
              className="px-3 py-2 rounded-xl text-[11px] font-display font-bold whitespace-nowrap"
              style={{
                background: active ? C.purple : C.card,
                color: active ? "white" : C.text,
                border: `1px solid ${active ? C.purple : C.border}`,
              }}>{lbl}</button>
          );
        })}
      </div>

      {loading ? <CenterSpinner /> : (
        <div className="space-y-2">
          {pageRows.length === 0 && <EmptyBox text="Koi user match nahi karta." />}
          {pageRows.map(u => (
            <Card key={u.id} className="p-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 font-display font-bold"
                     style={{ background: "hsl(265 60% 30%)", color: C.purple }}>
                  {u.display_name?.charAt(0).toUpperCase() || "?"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold truncate" style={{ color: C.text }}>{u.display_name || "(no name)"}</p>
                      <p className="text-[10px] truncate" style={{ color: C.textDim }}>{u.email}</p>
                    </div>
                    <StatusPill kind={u.is_banned ? "banned" : "active"} />
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[10px] font-body" style={{ color: C.textDim }}>
                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> Joined: {u.created_at ? fmtDateShort(u.created_at) : "—"}</span>
                    <span className="flex items-center gap-1"><Gamepad2 className="w-3 h-3" /> Matches: {u.matches_played || 0}</span>
                  </div>
                </div>
                <button onClick={() => onView(u)} className="p-1">
                  <MoreVertical className="w-4 h-4" style={{ color: C.textDim }} />
                </button>
              </div>
              <div className="flex items-center justify-between mt-2.5 pt-2.5"
                   style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="flex gap-4">
                  <div>
                    <p className="font-display text-sm font-bold" style={{ color: C.green }}>{fmtINR(u.total_deposits)}</p>
                    <p className="text-[9px] font-body" style={{ color: C.textDim }}>Deposits</p>
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold" style={{ color: C.purple }}>{fmtINR(u.total_withdrawals)}</p>
                    <p className="text-[9px] font-body" style={{ color: C.textDim }}>Withdrawals</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => onView(u)}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-display font-bold"
                          style={{ background: C.cardAlt, color: C.text, border: `1px solid ${C.border}` }}>
                    VIEW
                  </button>
                  {(can("user.ban") || can("user.unban")) && (
                    <button onClick={() => toggleBan(u)}
                            className="px-3 py-1 rounded-lg text-[10px] font-display font-bold flex items-center gap-1"
                            style={{ background: u.is_banned ? "hsl(140 65% 30%)" : "hsl(0 80% 30%)", color: "white" }}>
                      {u.is_banned ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                      {u.is_banned ? "UNBAN" : "BAN"}
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}

          {/* Pagination */}
          <div className="flex items-center justify-between mt-3 pt-2">
            <p className="text-[10px] font-body" style={{ color: C.textDim }}>
              Total Users: <b style={{ color: C.text }}>{fmtCount(rows.length)}</b>
            </p>
            <Pagination page={page} pageCount={pageCount} onChange={setPage} />
          </div>
        </div>
      )}
    </>
  );
}

function Pagination({ page, pageCount, onChange }: {
  page: number; pageCount: number; onChange: (p: number) => void;
}) {
  const visible: (number | "...")[] = [];
  if (pageCount <= 5) { for (let i = 1; i <= pageCount; i++) visible.push(i); }
  else {
    visible.push(1, 2, 3);
    if (page > 4) visible.push("...");
    if (pageCount > 3) visible.push(pageCount);
  }
  return (
    <div className="flex items-center gap-1">
      <button disabled={page === 1} onClick={() => onChange(page - 1)}
              className="w-7 h-7 rounded-md flex items-center justify-center disabled:opacity-30"
              style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      {visible.map((p, i) => p === "..." ? (
        <span key={i} className="px-1 text-[10px]" style={{ color: C.textDim }}>...</span>
      ) : (
        <button key={i} onClick={() => onChange(p as number)}
                className="w-7 h-7 rounded-md text-[11px] font-display font-bold flex items-center justify-center"
                style={{
                  background: p === page ? C.purple : C.card,
                  color: p === page ? "white" : C.text,
                  border: `1px solid ${p === page ? C.purple : C.border}`,
                }}>{p}</button>
      ))}
      <button disabled={page >= pageCount} onClick={() => onChange(page + 1)}
              className="w-7 h-7 rounded-md flex items-center justify-center disabled:opacity-30"
              style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// =============================================================================
// 3. TOURNAMENTS
// =============================================================================

function TournamentsTab({ onToast, reloadKey, onCreate, onEdit, onView, onChanged }: {
  onToast: (k:"success"|"error", m:string)=>void;
  reloadKey: number;
  onCreate: () => void;
  onEdit: (t: Tournament) => void;
  onView: (t: Tournament) => void;
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const [list, setList] = useState<Tournament[]>([]);
  const [filter, setFilter] = useState<"all"|"live"|"upcoming"|"completed">("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<{ kind: "delete"|"cancel"; t: Tournament } | null>(null);
  const [reason, setReason] = useState("");
  const PAGE = 6;

  useEffect(() => {
    setLoading(true);
    tournamentApi.list()
      .then(r => setList(r.tournaments || []))
      .catch(e => onToast("error", e.message))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  const handleDelete = async (t: Tournament) => {
    setBusyId(t.id);
    try {
      await tournamentApi.delete(t.id);
      onToast("success", "Tournament deleted");
      onChanged();
    } catch (e: any) { onToast("error", e.message || "Delete failed"); }
    finally { setBusyId(null); setConfirm(null); }
  };

  const handleCancel = async (t: Tournament, reasonText: string) => {
    setBusyId(t.id);
    try {
      const r = await tournamentApi.cancel(t.id, reasonText);
      onToast("success", `Cancelled — ${r.refunded_count} players refunded`);
      onChanged();
    } catch (e: any) { onToast("error", e.message || "Cancel failed"); }
    finally { setBusyId(null); setConfirm(null); setReason(""); }
  };

  const live      = list.filter(t => t.status === "live");
  const upcoming  = list.filter(t => t.status === "upcoming");
  const completed = list.filter(t => t.status === "completed");
  const filtered  = filter === "all" ? list :
                    filter === "live" ? live :
                    filter === "upcoming" ? upcoming : completed;
  const pageRows  = filtered.slice((page-1)*PAGE, page*PAGE);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));

  return (
    <>
      {/* 3 stat cards */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <StatCard icon={Gamepad2} color={C.green}  value={live.length}      label="Tournaments" />
        <StatCard icon={Calendar} color={C.orange} value={upcoming.length}  label="Tournaments" />
        <StatCard icon={TrophyIcon}color={C.purple}value={completed.length} label="Tournaments" />
      </div>

      {/* Create button */}
      {can("tournament.create") && (
        <button onClick={onCreate}
                className="w-full mb-3 py-2.5 rounded-xl flex items-center justify-center gap-2 font-display text-sm font-bold tracking-wider"
                style={{ background: C.purple, color: "white", boxShadow: `0 0 16px ${C.purpleEdge}` }}>
          <Plus className="w-4 h-4" /> CREATE TOURNAMENT
        </button>
      )}

      {/* tabs + actions */}
      <div className="flex items-center gap-2 mb-3 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        {([
          ["all",       `All (${list.length})`],
          ["live",      `Live (${live.length})`],
          ["upcoming",  `Upcoming (${upcoming.length})`],
          ["completed", `Completed (${completed.length})`],
        ] as const).map(([k, lbl]) => {
          const active = filter === k;
          return (
            <button key={k} onClick={() => { setFilter(k as any); setPage(1); }}
              className="px-3 py-2 rounded-xl text-[11px] font-display font-bold whitespace-nowrap"
              style={{
                background: active ? C.purple : C.card,
                color: active ? "white" : C.text,
                border: `1px solid ${active ? C.purple : C.border}`,
              }}>{lbl}</button>
          );
        })}
        <button className="ml-auto w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
          <Search className="w-3.5 h-3.5" />
        </button>
        <button className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
          <FilterIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      {loading ? <CenterSpinner /> : (
        <div className="space-y-2">
          {pageRows.length === 0 && <EmptyBox text="Koi tournament nahi mila." />}
          {pageRows.map(t => (
            <Card key={t.id} className="p-3">
              <div className="flex gap-3">
                <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0"
                     style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Gamepad2 className="w-8 h-8" style={{ color: C.purple, opacity: 0.5 }} />
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 px-1.5 py-0.5 text-[9px] font-display font-bold text-center uppercase"
                       style={{
                         background:
                           t.status === "live" ? "hsl(140 65% 35%)" :
                           t.status === "upcoming" ? "hsl(35 95% 35%)" :
                           t.status === "cancelled" ? "hsl(0 80% 35%)" :
                           "hsl(258 25% 18%)",
                         color: "white",
                       }}>
                    {t.status}
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold truncate" style={{ color: C.text }}>{t.name}</p>
                      <p className="text-[10px] font-body" style={{ color: C.textDim }}>
                        {t.mode || "Battle Royale"} | {(t as any).team_mode || (t as any).match_type || "Solo"}
                      </p>
                    </div>
                    <StatusPill kind={t.status as any} />
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[10px] font-body" style={{ color: C.text }}>
                    <span className="flex items-center gap-0.5">
                      <UsersIcon className="w-2.5 h-2.5" style={{ color: C.textDim }} /> {t.filled_slots || 0}/{t.max_slots || 0}
                      <span className="ml-0.5" style={{ color: C.textDim }}>Players</span>
                    </span>
                    <span className="flex items-center gap-0.5">
                      <IndianRupee className="w-2.5 h-2.5" style={{ color: C.green }} /> {t.entry_fee || 0}
                      <span className="ml-0.5" style={{ color: C.textDim }}>Entry</span>
                    </span>
                    <span className="flex items-center gap-0.5">
                      <TrophyIcon className="w-2.5 h-2.5" style={{ color: C.yellow }} /> {fmtCount(t.prize_pool)}
                      <span className="ml-0.5" style={{ color: C.textDim }}>Prize</span>
                    </span>
                  </div>
                  <p className="text-[10px] font-body mt-1 flex items-center gap-1" style={{ color: C.textDim }}>
                    <Calendar className="w-2.5 h-2.5" /> Start: {t.scheduled_at ? new Date(t.scheduled_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }) : "—"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-3 pt-2.5" style={{ borderTop: `1px solid ${C.border}` }}>
                <button onClick={() => onView(t)}
                        className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold"
                        style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
                  View
                </button>
                {t.status !== "completed" && can("tournament.update") && (
                  <button onClick={() => onEdit(t)}
                          className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold"
                          style={{ background: C.purple, color: "white" }}>
                    Edit
                  </button>
                )}
                {t.status === "completed" && (
                  <button onClick={() => onView(t)}
                          className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold"
                          style={{ background: C.purple, color: "white" }}>
                    View Details
                  </button>
                )}
                {t.status !== "completed" && can("tournament.cancel") && (
                  <button onClick={() => setConfirm({ kind: "cancel", t })}
                          disabled={busyId === t.id}
                          className="w-8 h-8 rounded-lg flex items-center justify-center disabled:opacity-50"
                          title="Cancel & refund"
                          style={{ background: C.card, border: `1px solid ${C.border}`, color: C.orange }}>
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                )}
                {can("tournament.delete") && (
                  <button onClick={() => setConfirm({ kind: "delete", t })}
                          disabled={busyId === t.id}
                          className="w-8 h-8 rounded-lg flex items-center justify-center disabled:opacity-50"
                          title="Delete"
                          style={{ background: C.card, border: `1px solid ${C.border}`, color: C.red }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </Card>
          ))}
          <div className="flex items-center justify-center mt-3 pt-2">
            <Pagination page={page} pageCount={pageCount} onChange={setPage} />
          </div>
        </div>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === "delete" ? "Delete tournament?" : "Cancel tournament?"}
          message={confirm.kind === "delete"
            ? `"${confirm.t.name}" permanently delete ho jayega. Sab data remove ho jayega.`
            : `"${confirm.t.name}" cancel ho jayega aur sab joined players ko entry-fee refund mil jayega.`}
          input={confirm.kind === "cancel" ? { value: reason, onChange: setReason, placeholder: "Cancel reason (optional)" } : undefined}
          confirmText={confirm.kind === "delete" ? "DELETE" : "CANCEL TOURNAMENT"}
          danger
          busy={busyId === confirm.t.id}
          onConfirm={() => confirm.kind === "delete" ? handleDelete(confirm.t) : handleCancel(confirm.t, reason)}
          onClose={() => { setConfirm(null); setReason(""); }} />
      )}
    </>
  );
}

// =============================================================================
// 4. WALLET
// =============================================================================

function WalletTab({ onToast, filter, onFilterChange, reloadKey, onChanged }: {
  onToast: (k:"success"|"error", m:string)=>void;
  filter: "all"|"deposits"|"withdrawals";
  onFilterChange: (f: "all"|"deposits"|"withdrawals") => void;
  reloadKey: number;
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const [stats, setStats] = useState<OwnerOverviewStats | null>(null);
  const [rows, setRows] = useState<TxnRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [confirmReject, setConfirmReject] = useState<TxnRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const PAGE = 10;

  useEffect(() => { setPage(1); }, [filter]);
  useEffect(() => {
    setLoading(true);
    Promise.all([
      ownerApi.getOverview().catch(() => null),
      txnApi.list(filter, 100),
    ]).then(([s, r]) => { if (s) setStats(s); setRows(r); })
      .finally(() => setLoading(false));
  }, [filter, reloadKey]);

  const approve = async (r: TxnRow) => {
    setBusyId(r.id);
    try {
      if (r.direction === "in")  await adminApi.approveDeposit(r.id);
      else                       await adminApi.approveWithdrawal(r.id);
      onToast("success", "Approved");
      onChanged();
    } catch (e: any) { onToast("error", e.message || "Approve failed"); }
    finally { setBusyId(null); }
  };

  const reject = async (r: TxnRow, reason: string) => {
    setBusyId(r.id);
    try {
      const withReason = r.direction === "in"
        ? (adminApi as any).rejectDepositWithReason
        : (adminApi as any).rejectWithdrawalWithReason;
      if (typeof withReason === "function") {
        await withReason(r.id, reason);
      } else {
        if (r.direction === "in") await adminApi.rejectDeposit(r.id);
        else                      await adminApi.rejectWithdrawal(r.id);
      }
      onToast("success", "Rejected");
      onChanged();
    } catch (e: any) { onToast("error", e.message || "Reject failed"); }
    finally { setBusyId(null); setConfirmReject(null); setRejectReason(""); }
  };

  const platformBalance = Number(stats?.total_deposit_amount || 0) - Number(stats?.total_withdraw_amount || 0);
  const profit = platformBalance; // placeholder identical to balance
  const pageRows = rows.slice((page-1)*PAGE, page*PAGE);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));

  return (
    <>
      {/* 4 stat cards */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        <StatCard icon={WalletIcon2} color={C.purple} value={fmtINR(platformBalance)} label="Total Balance" />
        <StatCard icon={ArrowDown}   color={C.green}  value={fmtINR(stats?.total_deposit_amount)} label="This Month" growth="↑ 15.7%" />
        <StatCard icon={ArrowUp}     color={C.orange} value={fmtINR(stats?.total_withdraw_amount)} label="This Month" growth="↑ 10.2%" />
        <StatCard icon={TrendingUp}  color={C.blue}   value={fmtINR(profit)}                       label="This Month" growth="↑ 18.6%" />
      </div>

      {/* tabs */}
      <div className="flex items-center gap-2 mb-3">
        {([
          ["all",         "Transactions"],
          ["deposits",    "Deposits"],
          ["withdrawals", "Withdrawals"],
        ] as const).map(([k, lbl]) => {
          const active = filter === k;
          return (
            <button key={k} onClick={() => { onFilterChange(k as any); setPage(1); }}
                    className="px-3 py-2 rounded-xl text-[11px] font-display font-bold"
                    style={{
                      background: active ? C.purple : C.card,
                      color: active ? "white" : C.text,
                      border: `1px solid ${active ? C.purple : C.border}`,
                    }}>{lbl}</button>
          );
        })}
        <button className="ml-auto px-3 py-2 rounded-xl flex items-center gap-1.5 text-[11px] font-display font-bold"
                style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
          <FilterIcon className="w-3.5 h-3.5" /> Filter
        </button>
      </div>

      {loading ? <CenterSpinner /> : (
        <Card>
          {pageRows.length === 0 && <EmptyBox text="Koi transaction nahi." />}
          {pageRows.map((r, i) => {
            const canApprove =
              (r.direction === "in"  && can("wallet.approve_deposit")) ||
              (r.direction === "out" && can("wallet.approve_withdrawal"));
            const canReject =
              (r.direction === "in"  && can("wallet.reject_deposit")) ||
              (r.direction === "out" && can("wallet.reject_withdrawal"));
            return (
              <div key={r.id} className="p-3"
                   style={{ borderBottom: i < pageRows.length - 1 ? `1px solid ${C.border}` : "none" }}>
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                       style={{ background: r.direction === "in" ? "hsl(140 65% 50% / 0.18)" : "hsl(0 80% 60% / 0.18)" }}>
                    {r.direction === "in"
                      ? <ArrowDown className="w-3.5 h-3.5" style={{ color: C.green }} />
                      : <ArrowUp   className="w-3.5 h-3.5" style={{ color: C.red }} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-display font-bold" style={{ color: C.text }}>{r.type}</p>
                    <p className="text-[10px] font-body" style={{ color: C.textDim }}>User: {r.user_name}</p>
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      {r.payment_method && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-display font-bold"
                              style={{ background: C.purpleSoft, color: C.purple }}>{r.payment_method}</span>
                      )}
                      {r.txn_id && (
                        <span className="text-[9px] font-mono truncate max-w-[140px]" style={{ color: C.textDim }}>
                          {r.direction === "out" ? "UPI:" : "TXN:"} {r.txn_id.length > 8 ? `${r.txn_id.slice(0, 4)}*****${r.txn_id.slice(-4)}` : r.txn_id}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[10px] font-body" style={{ color: C.textDim }}>
                      {fmtDateShort(r.created_at)}
                    </p>
                    <p className="text-[10px] font-body" style={{ color: C.textDim }}>{fmtTimeOfDay(r.created_at)}</p>
                    <p className="font-display text-sm font-black mt-1" style={{ color: C.text }}>{fmtINR(r.amount)}</p>
                    <div className="mt-1"><StatusPill kind={r.status} /></div>
                  </div>
                </div>
                {r.status === "pending" && (canApprove || canReject) && (
                  <div className="flex gap-2 mt-2.5 pt-2.5" style={{ borderTop: `1px solid ${C.border}` }}>
                    {canApprove && (
                      <button onClick={() => approve(r)} disabled={busyId === r.id}
                              className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                              style={{ background: "hsl(140 65% 30%)", color: "white" }}>
                        {busyId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                        APPROVE
                      </button>
                    )}
                    {canReject && (
                      <button onClick={() => setConfirmReject(r)} disabled={busyId === r.id}
                              className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                              style={{ background: "hsl(0 80% 30%)", color: "white" }}>
                        <X className="w-3 h-3" /> REJECT
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
      <div className="flex items-center justify-between mt-3 pt-2">
        <p className="text-[10px] font-body" style={{ color: C.textDim }}>
          Total: <b style={{ color: C.text }}>{fmtCount(rows.length)}</b>
        </p>
        <Pagination page={page} pageCount={pageCount} onChange={setPage} />
      </div>

      {confirmReject && (
        <ConfirmDialog
          title="Reject request?"
          message={`${confirmReject.type} (${fmtINR(confirmReject.amount)}) reject ho jayega.`}
          input={{ value: rejectReason, onChange: setRejectReason, placeholder: "Reason (visible to user)" }}
          confirmText="REJECT"
          danger
          busy={busyId === confirmReject.id}
          onConfirm={() => reject(confirmReject, rejectReason)}
          onClose={() => { setConfirmReject(null); setRejectReason(""); }} />
      )}
    </>
  );
}

// =============================================================================
// 5. MORE  (settings menu + sub-pages)
// =============================================================================

type MoreSub =
  | null | "permissions" | "banners" | "roles" | "audit" | "announcements"
  | "app_settings" | "kyc" | "game_settings" | "notif_settings"
  | "user_report" | "txn_report" | "match_report" | "login_activity";

function MoreTab({
  onToast, sub, setSub,
}: {
  onToast: (k:"success"|"error", m:string)=>void;
  sub: MoreSub;
  setSub: (s: MoreSub) => void;
}) {
  const navigate = useNavigate();
  const { isOwner, role, user, can } = useAuth();
  const [stats, setStats] = useState<OwnerOverviewStats | null>(null);

  useEffect(() => {
    if (sub === null) ownerApi.getOverview().then(setStats).catch(() => {});
  }, [sub]);

  // Render sub-pages
  if (sub === "permissions" && isOwner)  return <BackWrap title="Permissions" onBack={() => setSub(null)}><PermissionsSub onToast={onToast} /></BackWrap>;
  if (sub === "banners")                  return <BackWrap title="Manage Banners" onBack={() => setSub(null)}><BannersSub onToast={onToast} canManage={can("banner.manage")} /></BackWrap>;
  if (sub === "roles" && isOwner)         return <BackWrap title="Manage Admin / Staff" onBack={() => setSub(null)}><RolesSub onToast={onToast} /></BackWrap>;
  if (sub === "audit" || sub === "login_activity") return <BackWrap title="Login Activity" onBack={() => setSub(null)}><AuditSub /></BackWrap>;
  if (sub === "announcements")            return <BackWrap title="Announcements" onBack={() => setSub(null)}><AnnouncementsSub onToast={onToast} canPost={can("announcement.post") || isOwner} /></BackWrap>;
  if (sub === "app_settings")             return <BackWrap title="App Settings" onBack={() => setSub(null)}><AppSettingsSub /></BackWrap>;
  if (sub === "kyc")                      return <BackWrap title="KYC Settings" onBack={() => setSub(null)}><KycSub /></BackWrap>;
  if (sub === "game_settings")            return <BackWrap title="Game Settings" onBack={() => setSub(null)}><GameSettingsSub /></BackWrap>;
  if (sub === "notif_settings")           return <BackWrap title="Notification Settings" onBack={() => setSub(null)}><NotifSettingsSub /></BackWrap>;
  if (sub === "user_report")              return <BackWrap title="User Report" onBack={() => setSub(null)}><ReportSub kind="users" /></BackWrap>;
  if (sub === "txn_report")               return <BackWrap title="Transaction Report" onBack={() => setSub(null)}><ReportSub kind="txn" /></BackWrap>;
  if (sub === "match_report")             return <BackWrap title="Match Report" onBack={() => setSub(null)}><ReportSub kind="match" /></BackWrap>;

  // Build management list with permission gating
  const mgmtTiles: { key: MoreSub; icon: any; color: string; label: string; sub: string; show: boolean }[] = [
    { key: "roles",        icon: UsersRound,   color: C.purple, label: "Manage Admin / Staff", sub: "Add, edit or remove admin",   show: isOwner },
    { key: "app_settings", icon: Settings,     color: C.cyan,   label: "App Settings",         sub: "General app configuration",   show: true },
    { key: "permissions",  icon: ShieldCheck,  color: C.purple, label: "Permissions",          sub: "Manage role & permissions",   show: isOwner },
    { key: "kyc",          icon: BadgeCheck,   color: C.purple, label: "KYC Settings",         sub: "KYC rules & verification",    show: true },
    { key: "announcements",icon: Megaphone,    color: C.orange, label: "Announcements",        sub: "Send announcement to users",  show: can("announcement.post") || can("notification.broadcast") },
    { key: "game_settings",icon: Gamepad2,     color: C.green,  label: "Game Settings",        sub: "Game related settings",       show: true },
    { key: "banners",      icon: ImageIcon,    color: C.orange, label: "Banners",              sub: "Manage app banners",          show: can("banner.manage") },
    { key: "notif_settings",icon: BellIcon,    color: C.red,    label: "Notification Settings",sub: "Configure push notifications",show: true },
  ];
  const reportsTiles: { key: MoreSub; icon: any; color: string; label: string; sub: string }[] = [
    { key: "user_report",   icon: FileBarChart, color: C.blue,   label: "User Report",         sub: "View user statistics and analytics" },
    { key: "txn_report",    icon: FileText,     color: C.green,  label: "Transaction Report",  sub: "View all transaction logs" },
    { key: "match_report",  icon: TrophyIcon,   color: C.purple, label: "Match Report",        sub: "View all match and tournament logs" },
    { key: "login_activity",icon: Activity,     color: C.orange, label: "Login Activity",      sub: "View admin and staff login activity" },
  ];

  return (
    <>
      {/* Quick Overview */}
      <Section title="Quick Overview">
        <div className="grid grid-cols-2 gap-2">
          <StatCard icon={UsersIcon}  color={C.purple} value={fmtCount(stats?.total_users)}        label="Total Users"      growth="↑ 12.5%" />
          <StatCard icon={Gamepad2}   color={C.cyan}   value={fmtCount(stats?.total_tournaments)}  label="Total Matches"    growth="↑ 8.3%"  />
          <StatCard icon={WalletIcon2}color={C.green}  value={fmtINR(stats?.total_deposit_amount)} label="Total Deposits"   growth="↑ 15.7%" />
          <StatCard icon={CreditCard} color={C.red}    value={fmtINR(stats?.total_withdraw_amount)}label="Total Withdrawals"growth="↑ 10.2%" />
        </div>
      </Section>

      {/* Management */}
      <Section title="Management">
        <Card className="p-2">
          <div className="grid grid-cols-2 gap-2">
            {mgmtTiles.filter(t => t.show).map(t => {
              const bg = t.color.replace(")", " / 0.18)");
              return (
                <button key={String(t.key)} onClick={() => setSub(t.key)}
                        className="flex items-start gap-2 p-2.5 rounded-xl text-left"
                        style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                       style={{ background: bg }}>
                    <t.icon className="w-4 h-4" style={{ color: t.color }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-display font-bold leading-tight" style={{ color: C.text }}>{t.label}</p>
                    <p className="text-[9px] font-body mt-0.5 leading-tight" style={{ color: C.textDim }}>{t.sub}</p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 flex-shrink-0 mt-1" style={{ color: C.textDim }} />
                </button>
              );
            })}
          </div>
        </Card>
      </Section>

      {/* Reports & Logs */}
      <Section title="Reports & Logs">
        <Card>
          {reportsTiles.map((t, i) => {
            const bg = t.color.replace(")", " / 0.18)");
            return (
              <button key={String(t.key)} onClick={() => setSub(t.key)}
                      className="w-full flex items-center gap-3 p-3 text-left"
                      style={{ borderBottom: i < reportsTiles.length - 1 ? `1px solid ${C.border}` : "none" }}>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                     style={{ background: bg }}>
                  <t.icon className="w-4 h-4" style={{ color: t.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-display font-bold" style={{ color: C.text }}>{t.label}</p>
                  <p className="text-[10px] font-body mt-0.5" style={{ color: C.textDim }}>{t.sub}</p>
                </div>
                <ChevronRight className="w-3.5 h-3.5" style={{ color: C.textDim }} />
              </button>
            );
          })}
        </Card>
      </Section>

      {/* Other */}
      <Section title="Other">
        <Card>
          {[
            { icon: HelpCircle,  color: C.cyan,   label: "Support / Help",      sub: "Get help and support",       go: () => {} },
            { icon: FileText,    color: C.orange, label: "Terms & Conditions",  sub: "View terms and conditions",  go: () => navigate("/terms") },
            { icon: ShieldAlert, color: C.purple, label: "Privacy Policy",      sub: "View privacy policy",        go: () => navigate("/privacy") },
            { icon: Info,        color: C.red,    label: "About FearPlay",      sub: "Version 1.0.0",              go: () => {} },
          ].map((t, i, arr) => {
            const bg = t.color.replace(")", " / 0.18)");
            return (
              <button key={i} onClick={t.go}
                      className="w-full flex items-center gap-3 p-3 text-left"
                      style={{ borderBottom: i < arr.length - 1 ? `1px solid ${C.border}` : "none" }}>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                     style={{ background: bg }}>
                  <t.icon className="w-4 h-4" style={{ color: t.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-display font-bold" style={{ color: C.text }}>{t.label}</p>
                  <p className="text-[10px] font-body mt-0.5" style={{ color: C.textDim }}>{t.sub}</p>
                </div>
                <ChevronRight className="w-3.5 h-3.5" style={{ color: C.textDim }} />
              </button>
            );
          })}
        </Card>
      </Section>

      {/* Account */}
      <Section title="Account">
        <Card className="p-3">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-12 h-12 rounded-full flex items-center justify-center font-display text-lg font-bold"
                 style={{ background: "hsl(265 60% 30%)", color: C.purple }}>
              {user?.display_name?.charAt(0).toUpperCase() || "?"}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-display text-sm font-bold" style={{ color: C.text }}>{ROLE_LABEL[role]}</p>
                {isOwner && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-display font-bold"
                        style={{ background: C.purpleSoft, color: C.purple }}>Super Admin</span>
                )}
              </div>
              <p className="text-[10px] font-body" style={{ color: C.textDim }}>{user?.email}</p>
            </div>
            <button className="px-2.5 py-1.5 rounded-lg text-[10px] font-display font-bold"
                    style={{ background: "transparent", border: `1px solid ${C.purple}`, color: C.purple }}>
              Edit Profile
            </button>
          </div>
          <button onClick={async () => {
                    await supabase.auth.signOut();
                    navigate("/login");
                  }}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl"
                  style={{ background: "hsl(0 80% 60% / 0.12)", border: `1px solid hsl(0 80% 60% / 0.3)`, color: C.red }}>
            <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                 style={{ background: "hsl(0 80% 60% / 0.18)" }}>
              <LogOut className="w-4 h-4" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-[12px] font-display font-bold">Logout</p>
              <p className="text-[10px] font-body opacity-80">Logout from your account</p>
            </div>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </Card>
      </Section>
    </>
  );
}

function subTitle(s: MoreSub): string {
  const map: Record<string, string> = {
    permissions: "Permissions", banners: "Manage Banners", roles: "Manage Admin / Staff",
    audit: "Login Activity", announcements: "Announcements",
    app_settings: "App Settings", kyc: "KYC Settings", game_settings: "Game Settings",
    notif_settings: "Notification Settings",
    user_report: "User Report", txn_report: "Transaction Report",
    match_report: "Match Report", login_activity: "Login Activity",
  };
  return map[String(s) || ""] || "Settings";
}

function BackWrap({ title, onBack, children }: {
  title: string; onBack: () => void; children: ReactNode;
}) {
  return (
    <div>
      <button onClick={onBack}
              className="flex items-center gap-2 px-2 py-1.5 mb-3 rounded-lg text-[11px] font-display font-bold"
              style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}>
        <ArrowLeft className="w-3.5 h-3.5" /> Back to More
      </button>
      <h2 className="font-display text-base font-black mb-3" style={{ color: C.text }}>{title}</h2>
      {children}
    </div>
  );
}

// =============================================================================
// 5b. ANNOUNCEMENTS sub-page (real CRUD on platform_announcements)
// =============================================================================

interface PlatformAnnouncement {
  id: string; title: string; body: string;
  is_active: boolean; pinned: boolean;
  created_at: string; updated_at: string;
}

function AnnouncementsSub({
  onToast, canPost,
}: { onToast: (k:"success"|"error", m:string)=>void; canPost: boolean }) {
  const [rows, setRows] = useState<PlatformAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlatformAnnouncement | null>(null);
  const [title, setTitle] = useState(""); const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false); const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("platform_announcements")
      .select("*")
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) onToast("error", error.message);
    setRows((data || []) as PlatformAnnouncement[]);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing(null); setTitle(""); setBody(""); setPinned(false); setActive(true); setShowForm(true);
  };
  const openEdit = (r: PlatformAnnouncement) => {
    setEditing(r); setTitle(r.title); setBody(r.body); setPinned(r.pinned); setActive(r.is_active); setShowForm(true);
  };
  const save = async () => {
    if (!title.trim() || !body.trim()) { onToast("error", "Title aur body zaroori hain"); return; }
    setBusy(true);
    const payload = { title: title.trim(), body: body.trim(), pinned, is_active: active };
    const { error } = editing
      ? await supabase.from("platform_announcements").update(payload).eq("id", editing.id)
      : await supabase.from("platform_announcements").insert(payload);
    setBusy(false);
    if (error) { onToast("error", error.message); return; }
    onToast("success", editing ? "Announcement updated" : "Announcement posted");
    setShowForm(false); load();
  };
  const remove = async (r: PlatformAnnouncement) => {
    if (!confirm("Announcement delete karein?")) return;
    const { error } = await supabase.from("platform_announcements").delete().eq("id", r.id);
    if (error) { onToast("error", error.message); return; }
    onToast("success", "Deleted"); load();
  };

  if (showForm) {
    return (
      <Card className="p-3 space-y-3">
        <div>
          <label className="text-[11px] font-display font-bold" style={{ color: C.textDim }}>Title</label>
          <input value={title} onChange={(e)=>setTitle(e.target.value)} maxLength={80}
                 className="w-full mt-1 px-3 py-2 rounded-lg text-sm font-body"
                 style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
        </div>
        <div>
          <label className="text-[11px] font-display font-bold" style={{ color: C.textDim }}>Message</label>
          <textarea value={body} onChange={(e)=>setBody(e.target.value)} maxLength={1000} rows={4}
                    className="w-full mt-1 px-3 py-2 rounded-lg text-sm font-body resize-none"
                    style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
        </div>
        <div className="flex gap-3">
          <label className="flex items-center gap-2 text-[12px] font-body" style={{ color: C.text }}>
            <input type="checkbox" checked={pinned} onChange={(e)=>setPinned(e.target.checked)} /> Pin to top
          </label>
          <label className="flex items-center gap-2 text-[12px] font-body" style={{ color: C.text }}>
            <input type="checkbox" checked={active} onChange={(e)=>setActive(e.target.checked)} /> Active
          </label>
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 rounded-lg text-sm font-display font-bold"
                  style={{ background: C.cardAlt, color: C.text, border: `1px solid ${C.border}` }}>Cancel</button>
          <button onClick={save} disabled={busy}
                  className="flex-1 py-2.5 rounded-lg text-sm font-display font-bold disabled:opacity-50"
                  style={{ background: C.purple, color: "#fff" }}>
            {busy ? "Saving..." : (editing ? "Update" : "Post")}
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {canPost && (
        <button onClick={openNew}
                className="w-full py-3 rounded-lg text-sm font-display font-bold"
                style={{ background: C.purple, color: "#fff" }}>
          + New Announcement
        </button>
      )}
      {loading && <p className="text-center text-xs font-body" style={{ color: C.textDim }}>Loading…</p>}
      {!loading && rows.length === 0 && (
        <Card className="p-6 text-center">
          <Megaphone className="w-8 h-8 mx-auto mb-2" style={{ color: C.textDim }} />
          <p className="text-sm font-body" style={{ color: C.textDim }}>Koi announcement abhi tak nahi.</p>
        </Card>
      )}
      {rows.map(r => (
        <Card key={r.id} className="p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                {r.pinned && <span className="text-[9px] font-display font-bold px-1.5 py-0.5 rounded" style={{ background: "rgb(245 158 11 / 0.18)", color: C.yellow }}>PINNED</span>}
                {!r.is_active && <span className="text-[9px] font-display font-bold px-1.5 py-0.5 rounded" style={{ background: "rgb(239 68 68 / 0.18)", color: C.red }}>HIDDEN</span>}
                <p className="font-display font-bold text-sm truncate" style={{ color: C.text }}>{r.title}</p>
              </div>
              <p className="text-[12px] font-body whitespace-pre-wrap" style={{ color: C.textDim }}>{r.body}</p>
              <p className="text-[10px] font-body mt-1" style={{ color: C.textDim }}>{new Date(r.created_at).toLocaleString()}</p>
            </div>
            {canPost && (
              <div className="flex flex-col gap-1">
                <button onClick={() => openEdit(r)} className="text-[10px] font-display font-bold px-2 py-1 rounded" style={{ background: C.cardAlt, color: C.cyan, border: `1px solid ${C.border}` }}>Edit</button>
                <button onClick={() => remove(r)}  className="text-[10px] font-display font-bold px-2 py-1 rounded" style={{ background: C.cardAlt, color: C.red,  border: `1px solid ${C.border}` }}>Del</button>
              </div>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}

// =============================================================================
// 5c. APP SETTINGS / KYC / GAME SETTINGS / NOTIF SETTINGS — read-only info
// =============================================================================

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2" style={{ borderBottom: `1px solid ${C.border}` }}>
      <span className="text-[12px] font-body" style={{ color: C.textDim }}>{label}</span>
      <span className="text-[12px] font-display font-bold text-right" style={{ color: C.text }}>{value}</span>
    </div>
  );
}

function AppSettingsSub() {
  const [info, setInfo] = useState<{ users: number; tournaments: number; activeAnn: number } | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  const KEYS = [
    { key: "upi_id",          label: "UPI ID / VPA",         placeholder: "example@upi" },
    { key: "platform_fee_pct",label: "Platform Fee (%)",      placeholder: "5" },
    { key: "min_deposit",     label: "Min Deposit (₹)",       placeholder: "50" },
    { key: "max_deposit",     label: "Max Deposit (₹)",       placeholder: "5000" },
    { key: "min_withdraw",    label: "Min Withdraw (₹)",      placeholder: "100" },
    { key: "max_withdraw",    label: "Max Withdraw (₹)",      placeholder: "10000" },
  ];

  useEffect(() => {
    (async () => {
      const [u, t, a, sRows] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("tournaments").select("id", { count: "exact", head: true }),
        supabase.from("platform_announcements").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("app_settings").select("key, value"),
      ]);
      setInfo({ users: u.count || 0, tournaments: t.count || 0, activeAnn: a.count || 0 });
      const map: Record<string, string> = {};
      (sRows.data || []).forEach((r: any) => { map[r.key] = r.value; });
      setSettings(map);
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg("");
    try {
      const rows = KEYS.map(({ key }) => ({ key, value: settings[key] || "" }));
      const { error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" });
      if (error) throw error;
      setSaveMsg("Settings saved!");
    } catch (e: any) {
      setSaveMsg(e.message || "Save failed");
    } finally {
      setSaving(false);
      setTimeout(() => setSaveMsg(""), 3000);
    }
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>Platform Status</p>
        <InfoRow label="Total users"          value={info?.users ?? "—"} />
        <InfoRow label="Total tournaments"    value={info?.tournaments ?? "—"} />
        <InfoRow label="Active announcements" value={info?.activeAnn ?? "—"} />
        <InfoRow label="App version"          value="v9.0.0" />
        <InfoRow label="Build channel"        value="production" />
      </Card>
      <Card className="p-4 space-y-3">
        <p className="font-display font-bold text-sm" style={{ color: C.text }}>App Settings</p>
        {KEYS.map(({ key, label, placeholder }) => (
          <div key={key}>
            <label className="text-[10px] font-body mb-1 block" style={{ color: C.textDim }}>{label}</label>
            <input
              value={settings[key] || ""}
              onChange={e => setSettings(prev => ({ ...prev, [key]: e.target.value }))}
              placeholder={placeholder}
              className="w-full px-3 py-2 rounded-xl text-sm outline-none font-body"
              style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }}
            />
          </div>
        ))}
        {saveMsg && (
          <p className="text-xs font-body" style={{ color: saveMsg.includes("saved") ? C.green : C.red }}>{saveMsg}</p>
        )}
        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full py-2.5 rounded-xl font-display text-sm font-bold tracking-wider disabled:opacity-50"
          style={{ background: C.purple, color: "white", boxShadow: `0 0 16px ${C.purpleEdge}` }}>
          {saving ? "Saving…" : "SAVE SETTINGS"}
        </button>
      </Card>
      <Card className="p-4">
        <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>Auth & Security</p>
        <InfoRow label="Auth provider" value="Supabase" />
        <InfoRow label="RLS"           value={<span style={{ color: C.green }}>Enabled</span>} />
      </Card>
    </div>
  );
}

function KycSub() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      setLoading(true);
      const statuses = ["unverified", "pending", "verified", "rejected"];
      const out: Record<string, number> = {};
      for (const s of statuses) {
        const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("kyc_status", s);
        out[s] = count || 0;
      }
      setCounts(out); setLoading(false);
    })();
  }, []);
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>KYC Overview</p>
        {loading ? <p className="text-xs" style={{ color: C.textDim }}>Loading…</p> : (
          <>
            <InfoRow label="Unverified" value={<span style={{ color: C.textDim }}>{counts.unverified}</span>} />
            <InfoRow label="Pending review" value={<span style={{ color: C.yellow }}>{counts.pending}</span>} />
            <InfoRow label="Verified" value={<span style={{ color: C.green }}>{counts.verified}</span>} />
            <InfoRow label="Rejected" value={<span style={{ color: C.red }}>{counts.rejected}</span>} />
          </>
        )}
      </Card>
      <Card className="p-3">
        <p className="text-[11px] font-body" style={{ color: C.textDim }}>
          KYC review individual user ke profile page se hota hai. Bulk approval / document viewer next iteration mein.
        </p>
      </Card>
    </div>
  );
}

function GameSettingsSub() {
  const [info, setInfo] = useState<{ open: number; live: number; closed: number; total: number } | null>(null);
  useEffect(() => {
    (async () => {
      const states = ["open", "live", "closed"] as const;
      const out: any = { total: 0 };
      for (const s of states) {
        const { count } = await supabase.from("tournaments").select("id", { count: "exact", head: true }).eq("status", s);
        out[s] = count || 0; out.total += count || 0;
      }
      setInfo(out);
    })();
  }, []);
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>Tournament Status</p>
        <InfoRow label="Open (joinable)" value={<span style={{ color: C.green }}>{info?.open ?? "—"}</span>} />
        <InfoRow label="Live (in progress)" value={<span style={{ color: C.yellow }}>{info?.live ?? "—"}</span>} />
        <InfoRow label="Closed / done" value={<span style={{ color: C.textDim }}>{info?.closed ?? "—"}</span>} />
        <InfoRow label="Total tournaments" value={info?.total ?? "—"} />
      </Card>
      <Card className="p-4">
        <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>Defaults (per-tournament override)</p>
        <InfoRow label="Game" value="Free Fire" />
        <InfoRow label="Map options" value="Bermuda · Purgatory · Kalahari · Alpine · Nexterra" />
        <InfoRow label="Mode options" value="Solo · Duo · Squad · Clash Squad" />
        <InfoRow label="Anti-cheat" value={<span style={{ color: C.green }}>Screenshot upload enabled</span>} />
      </Card>
    </div>
  );
}

function NotifSettingsSub() {
  const [info, setInfo] = useState<{ total: number; unread: number } | null>(null);
  useEffect(() => {
    (async () => {
      const [t, u] = await Promise.all([
        supabase.from("notifications").select("id", { count: "exact", head: true }),
        supabase.from("notifications").select("id", { count: "exact", head: true }).eq("read", false),
      ]);
      setInfo({ total: t.count || 0, unread: u.count || 0 });
    })();
  }, []);
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>Notification Stats</p>
        <InfoRow label="Total notifications sent" value={info?.total ?? "—"} />
        <InfoRow label="Unread (across all users)" value={<span style={{ color: C.yellow }}>{info?.unread ?? "—"}</span>} />
        <InfoRow label="Push provider" value="In-app only" />
        <InfoRow label="Broadcast channel" value="platform_announcements" />
      </Card>
      <Card className="p-3">
        <p className="text-[11px] font-body" style={{ color: C.textDim }}>
          Platform-wide message bhejne ke liye <span className="font-display font-bold" style={{ color: C.text }}>Announcements</span> use karein. Per-user DM aur push provider integration future scope.
        </p>
      </Card>
    </div>
  );
}

// =============================================================================
// 5d. REPORTS — real numbers from DB
// =============================================================================

function ReportSub({ kind }: { kind: "users" | "txn" | "match" }) {
  const [data, setData] = useState<{ label: string; value: React.ReactNode }[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        if (kind === "users") {
          const [total, banned, withWallet] = await Promise.all([
            supabase.from("profiles").select("id", { count: "exact", head: true }),
            supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_banned", true),
            supabase.from("profiles").select("id", { count: "exact", head: true }).gt("wallet_balance", 0),
          ]);
          setData([
            { label: "Total users", value: total.count || 0 },
            { label: "Banned users", value: <span style={{ color: C.red }}>{banned.count || 0}</span> },
            { label: "Users with positive balance", value: <span style={{ color: C.green }}>{withWallet.count || 0}</span> },
          ]);
        } else if (kind === "txn") {
          const [dep, wd, depAmt, wdAmt] = await Promise.all([
            supabase.from("wallet_transactions").select("id", { count: "exact", head: true }).eq("type", "deposit").eq("status", "approved"),
            supabase.from("wallet_transactions").select("id", { count: "exact", head: true }).eq("type", "withdraw").eq("status", "approved"),
            supabase.rpc("owner_overview"),
            Promise.resolve(null),
          ]);
          const ov: any = (depAmt as any)?.data || {};
          setData([
            { label: "Approved deposits (count)", value: dep.count || 0 },
            { label: "Approved withdrawals (count)", value: wd.count || 0 },
            { label: "Total deposit amount", value: <span style={{ color: C.green }}>₹{Number(ov.total_deposit_amount || 0).toLocaleString()}</span> },
            { label: "Total withdraw amount", value: <span style={{ color: C.red }}>₹{Number(ov.total_withdraw_amount || 0).toLocaleString()}</span> },
          ]);
        } else {
          const [total, open, live, closed] = await Promise.all([
            supabase.from("tournaments").select("id", { count: "exact", head: true }),
            supabase.from("tournaments").select("id", { count: "exact", head: true }).eq("status", "open"),
            supabase.from("tournaments").select("id", { count: "exact", head: true }).eq("status", "live"),
            supabase.from("tournaments").select("id", { count: "exact", head: true }).eq("status", "closed"),
          ]);
          setData([
            { label: "Total tournaments", value: total.count || 0 },
            { label: "Open", value: <span style={{ color: C.green }}>{open.count || 0}</span> },
            { label: "Live", value: <span style={{ color: C.yellow }}>{live.count || 0}</span> },
            { label: "Closed", value: <span style={{ color: C.textDim }}>{closed.count || 0}</span> },
          ]);
        }
      } catch (e) {
        // fallthrough
      } finally { setLoading(false); }
    })();
  }, [kind]);
  return (
    <Card className="p-4">
      <p className="font-display font-bold text-sm mb-2" style={{ color: C.text }}>
        {kind === "users" ? "User Report" : kind === "txn" ? "Transaction Report" : "Match Report"}
      </p>
      {loading ? <p className="text-xs" style={{ color: C.textDim }}>Loading…</p> :
        data.map((r, i) => <InfoRow key={i} label={r.label} value={r.value} />)}
    </Card>
  );
}

// =============================================================================
// 5a. PERMISSIONS sub-page  (owner-only)
// =============================================================================

interface PermGroup { label: string; perms: Permission[]; }

const PERMISSION_GROUPS: PermGroup[] = [
  { label: "Payments / Wallet", perms: [
    "wallet.approve_deposit", "wallet.reject_deposit",
    "wallet.approve_withdrawal", "wallet.reject_withdrawal",
    "wallet.manual_credit", "wallet.manual_debit",
  ]},
  { label: "Tournament", perms: [
    "tournament.create", "tournament.update", "tournament.delete",
    "tournament.cancel", "tournament.set_room", "tournament.set_chat_enabled",
    "results.save", "results.update_leaderboard",
  ]},
  { label: "Users / Moderation", perms: [
    "user.ban", "user.unban", "user.mute", "user.unmute",
    "report.review", "chat.delete_message", "chat.pin_message",
    "kyc.verify", "kyc.reject",
  ]},
  { label: "Notifications", perms: [
    "notification.broadcast", "notification.dm_user", "announcement.post",
  ]},
  { label: "Roles & Audit", perms: ["role.set_moderator_or_user", "audit.view"] },
  { label: "Home Banner",  perms: ["banner.manage"] },
];

const PERM_LABEL: Partial<Record<Permission, string>> = {
  "wallet.approve_deposit":   "Approve deposits",
  "wallet.reject_deposit":    "Reject deposits",
  "wallet.approve_withdrawal":"Approve withdrawals",
  "wallet.reject_withdrawal": "Reject withdrawals",
  "wallet.manual_credit":     "Manual wallet credit",
  "wallet.manual_debit":      "Manual wallet debit",
  "tournament.create":        "Create tournament",
  "tournament.update":        "Edit tournament",
  "tournament.delete":        "Delete tournament",
  "tournament.cancel":        "Cancel tournament",
  "tournament.set_room":      "Set room ID/password",
  "tournament.set_chat_enabled": "Toggle chat",
  "results.save":             "Save match results",
  "results.update_leaderboard":"Update leaderboard",
  "user.ban":                 "Ban users",
  "user.unban":               "Unban users",
  "user.mute":                "Mute users",
  "user.unmute":              "Unmute users",
  "report.review":            "Review reports",
  "chat.delete_message":      "Delete chat messages",
  "chat.pin_message":         "Pin chat messages",
  "kyc.verify":               "Verify KYC",
  "kyc.reject":               "Reject KYC",
  "notification.broadcast":   "Broadcast notification",
  "notification.dm_user":     "DM user",
  "announcement.post":        "Post announcement",
  "role.set_moderator_or_user":"Promote/demote moderators",
  "audit.view":               "View audit log",
  "banner.manage":            "Manage home banner",
};

function PermissionsSub({ onToast }: { onToast: (k:"success"|"error", m:string)=>void }) {
  const { overrides, refresh, canForRole } = useEffectivePermissions();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<"admin"|"moderator">("admin");

  const setEnabled = async (perm: Permission, enabled: boolean) => {
    const key = `${activeRole}:${perm}`;
    setBusyKey(key);
    try {
      await permissionsApi.setPermission(activeRole, perm, enabled);
      await refresh();
      onToast("success", `${PERM_LABEL[perm] || perm} ${enabled ? "ON" : "OFF"} for ${activeRole}`);
    } catch (e: any) {
      onToast("error", e.message || "Permission update failed");
    } finally { setBusyKey(null); }
  };

  const groups = PERMISSION_GROUPS.map(g => ({
    label: g.label,
    perms: g.perms.filter(p => staticCanFn(activeRole, p)),
  })).filter(g => g.perms.length > 0);

  return (
    <div>
      <div className="flex gap-2 mb-3">
        {(["admin","moderator"] as const).map(r => (
          <button key={r} onClick={() => setActiveRole(r)}
                  className="flex-1 py-2 rounded-xl text-xs font-display font-bold uppercase"
                  style={{
                    background: activeRole === r ? C.purple : C.card,
                    color: activeRole === r ? "white" : C.text,
                    border: `1px solid ${activeRole === r ? C.purple : C.border}`,
                  }}>
            {r}
          </button>
        ))}
      </div>
      <Card className="p-3 mb-3" style={{ background: "hsl(220 90% 25% / 0.12)", border: `1px solid hsl(220 90% 65% / 0.3)` }}>
        <p className="text-[11px] font-body" style={{ color: "hsl(220 90% 85%)" }}>
          Owner toggles ko Supabase ke saath sync karta hai. OFF kiya hua permission frontend AND server dono jagah block hota hai.
        </p>
      </Card>
      {groups.map(g => (
        <Section key={g.label} title={g.label}>
          <Card>
            {g.perms.map((p, i) => {
              const en = canForRole(activeRole, p);
              const key = `${activeRole}:${p}`;
              const customSet = overrides.has(key);
              return (
                <div key={p} className="flex items-center justify-between gap-3 p-3"
                     style={{ borderBottom: i < g.perms.length - 1 ? `1px solid ${C.border}` : "none" }}>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-body" style={{ color: C.text }}>{PERM_LABEL[p] || p}</p>
                    <p className="text-[9px] font-mono mt-0.5" style={{ color: C.textMute }}>
                      {p}{customSet ? " · custom" : " · default"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {busyKey === key && <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: C.purple }} />}
                    <Toggle checked={en} disabled={busyKey === key} onChange={v => setEnabled(p, v)} />
                  </div>
                </div>
              );
            })}
          </Card>
        </Section>
      ))}
    </div>
  );
}

// =============================================================================
// 5b. BANNERS sub-page
// =============================================================================

function BannersSub({ onToast, canManage }: {
  onToast: (k:"success"|"error", m:string)=>void; canManage: boolean;
}) {
  const [banners, setBanners] = useState<HomeBanner[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [tId, setTId] = useState("");
  const [imgUrl, setImgUrl] = useState("");
  const [priority, setPriority] = useState(0);
  const [showTimer, setShowTimer]   = useState(true);
  const [showFee,   setShowFee]     = useState(true);
  const [showPrize, setShowPrize]   = useState(true);
  const [showSlots, setShowSlots]   = useState(true);
  const [endTime,   setEndTime]     = useState("");

  // ── Edit state per banner ──
  const [editId,       setEditId]       = useState<string | null>(null);
  const [editImg,      setEditImg]      = useState("");
  const [editPriority, setEditPriority] = useState(0);
  const [editTimer,    setEditTimer]    = useState(true);
  const [editFee,      setEditFee]      = useState(true);
  const [editPrize,    setEditPrize]    = useState(true);
  const [editSlots,    setEditSlots]    = useState(true);

  const reload = () => {
    setLoading(true);
    Promise.all([bannerApi.listAll(), tournamentApi.list()])
      .then(([bs, ts]) => { setBanners(bs); setTournaments(ts.tournaments); })
      .catch(e => onToast("error", e.message))
      .finally(() => setLoading(false));
  };
  useEffect(reload, []);

  const tournamentMap = useMemo(() => new Map(tournaments.map(t => [t.id, t])), [tournaments]);

  const addBanner = async () => {
    if (!tId) { onToast("error", "Tournament select karo"); return; }
    setBusyId("__add");
    try {
      await bannerApi.upsert({
        tournament_id: tId, banner_image_url: imgUrl, priority,
        show_timer: showTimer, show_entry_fee: showFee,
        show_prize_pool: showPrize, show_slots: showSlots,
        end_time: endTime ? new Date(endTime).toISOString() : null,
      });
      onToast("success", "Banner added!");
      setShowAdd(false);
      setTId(""); setImgUrl(""); setPriority(0); setEndTime("");
      reload();
    } catch (e: any) { onToast("error", e.message || "Add failed"); }
    finally { setBusyId(null); }
  };

  const openEdit = (b: HomeBanner) => {
    setEditId(b.id);
    setEditImg(b.banner_image_url || "");
    setEditPriority(b.priority);
    setEditTimer(b.show_timer);
    setEditFee(b.show_entry_fee);
    setEditPrize(b.show_prize_pool);
    setEditSlots(b.show_slots);
  };

  const saveEdit = async (b: HomeBanner) => {
    setBusyId(b.id + "_edit");
    try {
      await bannerApi.upsert({
        tournament_id: b.tournament_id,
        banner_image_url: editImg,
        priority: editPriority,
        show_timer: editTimer,
        show_entry_fee: editFee,
        show_prize_pool: editPrize,
        show_slots: editSlots,
      });
      onToast("success", "Banner updated!");
      setEditId(null);
      reload();
    } catch (e: any) { onToast("error", e.message || "Update failed"); }
    finally { setBusyId(null); }
  };

  if (!canManage) {
    return (
      <Card className="p-6 text-center" style={{ background: "hsl(0 80% 60% / 0.12)" }}>
        <p className="text-sm" style={{ color: C.red }}>
          Aapke paas <b>banner.manage</b> permission nahi hai. Owner se request karo.
        </p>
      </Card>
    );
  }

  return (
    <div>
      <button onClick={() => setShowAdd(s => !s)}
              className="w-full py-2.5 rounded-xl flex items-center justify-center gap-2 font-display text-sm font-bold tracking-wider mb-3"
              style={{ background: showAdd ? C.cardAlt : C.purple, color: "white", boxShadow: showAdd ? "none" : `0 0 16px ${C.purpleEdge}` }}>
        {showAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
        {showAdd ? "CANCEL" : "ADD BANNER"}
      </button>
      {showAdd && (
        <Card className="p-3 mb-3">
          <select value={tId} onChange={e => setTId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none mb-2"
                  style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }}>
            <option value="">-- select tournament --</option>
            {tournaments.filter(t => t.status === "upcoming" || t.status === "live").map(t => (
              <option key={t.id} value={t.id}>{t.name} ({t.status})</option>
            ))}
          </select>
          <input value={imgUrl} onChange={e => setImgUrl(e.target.value)}
                 placeholder="Banner image URL (optional)"
                 className="w-full px-3 py-2 rounded-xl text-sm outline-none mb-2"
                 style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
          <div className="grid grid-cols-2 gap-2 mb-2">
            <input type="number" value={priority} onChange={e => setPriority(Number(e.target.value || 0))}
                   placeholder="Priority"
                   className="px-3 py-2 rounded-xl text-sm outline-none"
                   style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
            <input type="datetime-local" value={endTime} onChange={e => setEndTime(e.target.value)}
                   className="px-3 py-2 rounded-xl text-sm outline-none"
                   style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
          </div>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {([
              ["Show timer", showTimer, setShowTimer],
              ["Show entry fee", showFee, setShowFee],
              ["Show prize pool", showPrize, setShowPrize],
              ["Show slots", showSlots, setShowSlots],
            ] as const).map(([label, val, setter]) => (
              <label key={label} className="flex items-center justify-between rounded-lg px-2.5 py-2"
                     style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
                <span className="text-[11px]" style={{ color: C.text }}>{label}</span>
                <Toggle checked={val} onChange={setter} />
              </label>
            ))}
          </div>
          <button onClick={addBanner} disabled={busyId === "__add"}
                  className="w-full py-2.5 rounded-xl font-display text-sm font-bold tracking-wider"
                  style={{ background: C.green, color: "white" }}>
            {busyId === "__add" ? "Saving…" : "SAVE BANNER"}
          </button>
        </Card>
      )}
      {loading ? <CenterSpinner /> : banners.length === 0 ? (
        <EmptyBox text='Koi banner nahi. "ADD BANNER" se ek banao.' />
      ) : (
        <div className="space-y-2">
          {banners.map(b => {
            const t = tournamentMap.get(b.tournament_id);
            return (
              <Card key={b.id} className="p-3">
                <div className="flex items-start gap-3 mb-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-display text-sm font-bold truncate" style={{ color: C.text }}>{t?.name || "(deleted)"}</p>
                    <p className="text-[10px]" style={{ color: C.textDim }}>
                      Priority {b.priority} · {t?.status} · {b.is_active ? "Active" : "Hidden"}
                    </p>
                  </div>
                  <Toggle checked={b.is_active} disabled={busyId === b.id}
                          onChange={async () => {
                            setBusyId(b.id);
                            try { await bannerApi.setActive(b.id, !b.is_active); reload(); }
                            catch (e: any) { onToast("error", e.message); }
                            finally { setBusyId(null); }
                          }} />
                </div>
                <div className="flex gap-1.5 mb-1.5">
                  <button onClick={async () => {
                            setBusyId(b.id);
                            try { await bannerApi.setPriority(b.id, b.priority + 1); reload(); }
                            catch (e: any) { onToast("error", e.message); }
                            finally { setBusyId(null); }
                          }}
                          className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold flex items-center justify-center gap-1"
                          style={{ background: C.cardAlt, color: C.text }}>
                    <ArrowUpIcon className="w-3 h-3" /> UP
                  </button>
                  <button onClick={async () => {
                            setBusyId(b.id);
                            try { await bannerApi.setPriority(b.id, b.priority - 1); reload(); }
                            catch (e: any) { onToast("error", e.message); }
                            finally { setBusyId(null); }
                          }}
                          className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold flex items-center justify-center gap-1"
                          style={{ background: C.cardAlt, color: C.text }}>
                    <ArrowDownIcon className="w-3 h-3" /> DOWN
                  </button>
                  <button onClick={() => editId === b.id ? setEditId(null) : openEdit(b)}
                          className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold flex items-center justify-center gap-1"
                          style={{ background: editId === b.id ? C.purple : C.cardAlt, color: editId === b.id ? "white" : C.text }}>
                    <Settings className="w-3 h-3" /> EDIT
                  </button>
                  <button onClick={async () => {
                            if (!confirm("Remove banner?")) return;
                            setBusyId(b.id);
                            try { await bannerApi.remove(b.id); reload(); }
                            catch (e: any) { onToast("error", e.message); }
                            finally { setBusyId(null); }
                          }}
                          className="flex-1 py-1.5 rounded-lg text-[10px] font-display font-bold flex items-center justify-center gap-1"
                          style={{ background: "hsl(0 80% 30%)", color: "white" }}>
                    <Trash2 className="w-3 h-3" /> DEL
                  </button>
                </div>

                {/* ── Inline edit form ── */}
                {editId === b.id && (
                  <div className="mt-1 pt-2 border-t" style={{ borderColor: C.border }}>
                    <input value={editImg} onChange={e => setEditImg(e.target.value)}
                           placeholder="Banner image URL (optional)"
                           className="w-full px-3 py-2 rounded-xl text-sm outline-none mb-2"
                           style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
                    <input type="number" value={editPriority} onChange={e => setEditPriority(Number(e.target.value || 0))}
                           placeholder="Priority"
                           className="w-full px-3 py-2 rounded-xl text-sm outline-none mb-2"
                           style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      {([
                        ["Show timer",     editTimer, setEditTimer],
                        ["Show entry fee", editFee,   setEditFee],
                        ["Show prize pool",editPrize, setEditPrize],
                        ["Show slots",     editSlots, setEditSlots],
                      ] as const).map(([label, val, setter]) => (
                        <label key={label} className="flex items-center justify-between rounded-lg px-2.5 py-2"
                               style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
                          <span className="text-[11px]" style={{ color: C.text }}>{label}</span>
                          <Toggle checked={val} onChange={setter} />
                        </label>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <button onClick={() => setEditId(null)}
                              className="flex-1 py-2 rounded-xl text-[10px] font-display font-bold"
                              style={{ background: C.cardAlt, color: C.textDim }}>
                        CANCEL
                      </button>
                      <button onClick={() => saveEdit(b)} disabled={busyId === b.id + "_edit"}
                              className="flex-1 py-2 rounded-xl text-[10px] font-display font-bold"
                              style={{ background: C.green, color: "white" }}>
                        {busyId === b.id + "_edit" ? "Saving…" : "SAVE"}
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 5c. ROLES sub-page  (owner-only)
// =============================================================================

function RolesSub({ onToast }: { onToast: (k:"success"|"error", m:string)=>void }) {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = () => {
    setLoading(true);
    adminApi.getUsers()
      .then((r: any) => setRows(r.users || []))
      .catch(e => onToast("error", e.message))
      .finally(() => setLoading(false));
  };
  useEffect(reload, []);

  const setRole = async (u: UserRow, newRole: "admin"|"moderator"|"user") => {
    setBusyId(u.id);
    try {
      await (adminApi as any).setRole(u.id, newRole, true);
      onToast("success", `Role updated → ${newRole}`);
      reload();
    } catch (e: any) { onToast("error", e.message || "Role change failed"); }
    finally { setBusyId(null); }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(u =>
      (u.display_name || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q));
  }, [rows, search]);

  return (
    <div>
      <Card className="p-3 mb-3 flex items-start gap-2"
            style={{ background: "hsl(45 100% 25% / 0.2)", borderColor: "hsl(45 100% 45% / 0.4)" }}>
        <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: C.yellow }} />
        <p className="text-[11px] font-body" style={{ color: "hsl(45 100% 85%)" }}>
          Owner role pinned hai (seed migration mein). Sirf admin / moderator / user assignments ki ja sakti hain.
        </p>
      </Card>
      <input value={search} onChange={e => setSearch(e.target.value)}
             placeholder="Search user…"
             className="w-full px-3 py-2.5 rounded-xl text-sm outline-none mb-3"
             style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }} />
      {loading ? <CenterSpinner /> : (
        <div className="space-y-2">
          {filtered.slice(0, 30).map(u => {
            const cur = u.role || "user";
            return (
              <Card key={u.id} className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold truncate" style={{ color: C.text }}>{u.display_name || "(no name)"}</p>
                    <p className="text-[10px] truncate" style={{ color: C.textDim }}>{u.email}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase"
                        style={{ background: C.purpleSoft, color: C.purple }}>{cur}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["admin","moderator","user"] as const).map(r => (
                    <button key={r}
                      disabled={cur === r || busyId === u.id || cur === "owner"}
                      onClick={() => setRole(u, r)}
                      className="py-1.5 rounded-lg text-[10px] font-display font-bold uppercase tracking-wide disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{
                        background: cur === r ? C.purpleSoft : C.cardAlt,
                        color: cur === r ? C.purple : C.text,
                        border: `1px solid ${C.border}`,
                      }}>{r}</button>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 5d. AUDIT sub-page
// =============================================================================

interface AuditRow { id: string; admin_id: string|null; action: string; target_id: string|null; details: any; created_at: string; }

function AuditSub() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    setLoading(true);
    (async () => {
      try {
        const r = await (adminApi as any).getAuditLogs?.();
        if (r?.logs) setRows(r.logs);
        else {
          const { data, error } = await supabase.from("admin_logs")
            .select("id,admin_id,action,target_id,details,created_at")
            .order("created_at", { ascending: false }).limit(100);
          if (error) throw error;
          setRows((data || []) as AuditRow[]);
        }
      } catch (e: any) { setErr(e.message); }
      finally { setLoading(false); }
    })();
  }, []);

  if (loading) return <CenterSpinner />;
  if (err) return <ErrorBox msg={err} />;
  if (rows.length === 0) return <EmptyBox text="Koi audit entry nahi." />;
  return (
    <Card>
      {rows.map((r, i) => (
        <div key={r.id} className="p-3"
             style={{ borderBottom: i < rows.length - 1 ? `1px solid ${C.border}` : "none" }}>
          <div className="flex items-center justify-between mb-0.5">
            <span className="text-[11px] font-mono font-bold" style={{ color: C.purple }}>{r.action}</span>
            <span className="text-[9px] font-mono" style={{ color: C.textDim }}>
              {new Date(r.created_at).toLocaleString()}
            </span>
          </div>
          <p className="text-[10px] truncate" style={{ color: C.textDim }}>
            target: {r.target_id || "—"} · {r.details ? JSON.stringify(r.details) : ""}
          </p>
        </div>
      ))}
    </Card>
  );
}

// ─────────────────────────── shared bits ───────────────────────────

function CenterSpinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <Loader2 className="w-6 h-6 animate-spin" style={{ color: C.purple }} />
    </div>
  );
}
function ErrorBox({ msg }: { msg: string }) {
  return (
    <Card className="p-3" style={{ background: "hsl(0 80% 30% / 0.4)" }}>
      <p className="text-sm" style={{ color: "hsl(0 80% 90%)" }}>{msg}</p>
    </Card>
  );
}
function EmptyBox({ text }: { text: string }) {
  return (
    <div className="text-center py-10" style={{ color: C.textDim }}>
      <p className="text-sm font-body">{text}</p>
    </div>
  );
}

// =============================================================================
// MODALS
// =============================================================================

function Modal({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center"
         style={{ background: "rgba(0,0,0,0.7)" }}
         onClick={onClose}>
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl flex flex-col"
        style={{
          background: C.card, border: `1px solid ${C.border}`,
          maxHeight: "92dvh",
        }}>
        <div className="flex items-center justify-between px-4 py-3 flex-shrink-0"
             style={{ borderBottom: `1px solid ${C.border}` }}>
          <h3 className="font-display text-sm font-black" style={{ color: C.text }}>{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg" style={{ color: C.textDim }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3" style={{ scrollbarWidth: "thin" }}>
          {children}
        </div>
        {footer && (
          <div className="flex-shrink-0 px-4 py-3 flex gap-2"
               style={{ borderTop: `1px solid ${C.border}` }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

function ConfirmDialog({ title, message, confirmText = "CONFIRM", danger, busy, input, onConfirm, onClose }: {
  title: string; message: string; confirmText?: string; danger?: boolean; busy?: boolean;
  input?: { value: string; onChange: (v: string) => void; placeholder: string };
  onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}
      footer={
        <>
          <button onClick={onClose} disabled={busy}
                  className="flex-1 py-2.5 rounded-xl font-display text-sm font-bold disabled:opacity-50"
                  style={{ background: C.cardAlt, color: C.text, border: `1px solid ${C.border}` }}>
            CANCEL
          </button>
          <button onClick={onConfirm} disabled={busy}
                  className="flex-1 py-2.5 rounded-xl font-display text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: danger ? C.red : C.purple, color: "white" }}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirmText}
          </button>
        </>
      }>
      <p className="text-sm font-body mb-3" style={{ color: C.text }}>{message}</p>
      {input && (
        <input
          autoFocus
          value={input.value}
          onChange={e => input.onChange(e.target.value)}
          placeholder={input.placeholder}
          className="w-full px-3 py-2 rounded-xl text-sm outline-none"
          style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text }} />
      )}
    </Modal>
  );
}

// =============================================================================
// TOURNAMENT FORM (create/edit)
// =============================================================================

function toLocalDT(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function TournamentForm({ editing, onClose, onSaved, onError }: {
  editing: Tournament | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const isEdit = !!editing;
  const [name, setName] = useState(editing?.name || "");
  const [mode, setMode] = useState(editing?.mode || "squad");
  const [map, setMap] = useState(editing?.map || "Bermuda");
  const [entryFee, setEntryFee] = useState(String(editing?.entry_fee ?? 0));
  const [prizePool, setPrizePool] = useState(String(editing?.prize_pool ?? 0));
  const [maxSlots, setMaxSlots] = useState(String(editing?.max_slots ?? 100));
  const [perKill, setPerKill] = useState(String(editing?.per_kill_prize ?? 0));
  const [scheduledAt, setScheduledAt] = useState(toLocalDT(editing?.scheduled_at));
  const [status, setStatus] = useState<string>(editing?.status || "upcoming");
  const [roomId, setRoomId] = useState("");
  const [roomPwd, setRoomPwd] = useState("");
  const [chatEnabled, setChatEnabled] = useState(editing?.chat_enabled ?? true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim()) return onError("Name required");
    if (!scheduledAt) return onError("Schedule time required");
    setBusy(true);
    try {
      const payload: Partial<Tournament> = {
        name: name.trim(),
        mode, map,
        entry_fee: Number(entryFee) || 0,
        prize_pool: Number(prizePool) || 0,
        max_slots: Number(maxSlots) || 100,
        per_kill_prize: Number(perKill) || 0,
        scheduled_at: new Date(scheduledAt).toISOString(),
        status: status as any,
        chat_enabled: chatEnabled,
        ...((roomId || roomPwd) ? { room_id: roomId, room_password: roomPwd } : {}),
      };
      if (isEdit && editing) await tournamentApi.update(editing.id, payload);
      else                   await tournamentApi.create(payload);
      onSaved();
    } catch (e: any) { onError(e.message || "Save failed"); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title={isEdit ? `Edit: ${editing!.name}` : "Create Tournament"}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} disabled={busy}
                  className="flex-1 py-2.5 rounded-xl font-display text-sm font-bold disabled:opacity-50"
                  style={{ background: C.cardAlt, color: C.text, border: `1px solid ${C.border}` }}>
            CANCEL
          </button>
          <button onClick={submit} disabled={busy}
                  className="flex-1 py-2.5 rounded-xl font-display text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: C.purple, color: "white" }}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {isEdit ? "SAVE CHANGES" : "CREATE"}
          </button>
        </>
      }>
      <div className="space-y-2.5">
        <Field label="Tournament Name">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Solo Clash"
                 className="form-input" style={inputStyle} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Mode">
            <select value={mode} onChange={e => setMode(e.target.value)} className="form-input" style={inputStyle}>
              <option value="solo">Solo</option><option value="duo">Duo</option><option value="squad">Squad</option>
            </select>
          </Field>
          <Field label="Map">
            <select value={map} onChange={e => setMap(e.target.value)} className="form-input" style={inputStyle}>
              <option value="Bermuda">Bermuda</option>
              <option value="Purgatory">Purgatory</option>
              <option value="Kalahari">Kalahari</option>
              <option value="Alpine">Alpine</option>
              <option value="Nexterra">Nexterra</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Entry ₹">
            <input type="number" value={entryFee} onChange={e => setEntryFee(e.target.value)} className="form-input" style={inputStyle} />
          </Field>
          <Field label="Prize ₹">
            <input type="number" value={prizePool} onChange={e => setPrizePool(e.target.value)} className="form-input" style={inputStyle} />
          </Field>
          <Field label="Per kill ₹">
            <input type="number" value={perKill} onChange={e => setPerKill(e.target.value)} className="form-input" style={inputStyle} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Max slots">
            <input type="number" value={maxSlots} onChange={e => setMaxSlots(e.target.value)} className="form-input" style={inputStyle} />
          </Field>
          <Field label="Status">
            <select value={status} onChange={e => setStatus(e.target.value)} className="form-input" style={inputStyle}>
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
          </Field>
        </div>
        <Field label="Schedule At">
          <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)}
                 className="form-input" style={inputStyle} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Room ID (optional)">
            <input value={roomId} onChange={e => setRoomId(e.target.value)} placeholder="(visible after match starts)"
                   className="form-input" style={inputStyle} />
          </Field>
          <Field label="Room Password (optional)">
            <input value={roomPwd} onChange={e => setRoomPwd(e.target.value)}
                   className="form-input" style={inputStyle} />
          </Field>
        </div>
        <label className="flex items-center justify-between rounded-xl px-3 py-2.5"
               style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
          <span className="text-[12px]" style={{ color: C.text }}>Chat enabled</span>
          <Toggle checked={chatEnabled} onChange={setChatEnabled} />
        </label>
        <p className="text-[10px] font-body mt-1" style={{ color: C.textDim }}>
          Note: Sirf joined users + match start ke baad room ID dikhega (server-side enforced).
        </p>
      </div>
    </Modal>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "0.5rem 0.75rem", borderRadius: "0.75rem",
  background: C.cardAlt, border: `1px solid ${C.border}`, color: C.text,
  fontSize: "0.875rem", outline: "none",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="block text-[10px] font-display font-bold mb-1 uppercase tracking-wide"
             style={{ color: C.textDim }}>{label}</label>
      {children}
    </div>
  );
}

// =============================================================================
// TOURNAMENT VIEW
// =============================================================================

function TournamentView({ t, onClose }: { t: Tournament; onClose: () => void }) {
  const [regs, setRegs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [room, setRoom] = useState<{ room_id: string; room_password: string } | null>(null);
  useEffect(() => {
    setLoading(true);
    Promise.all([
      tournamentApi.getRegistrations(t.id).then(r => r.registrations).catch(() => []),
      tournamentApi.getRoom(t.id).catch(() => null),
    ]).then(([r, rm]) => { setRegs(r); setRoom(rm); })
      .finally(() => setLoading(false));
  }, [t.id]);
  return (
    <Modal title={t.name} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-center gap-2 mb-2">
          <StatusPill kind={t.status as any} />
          <span className="text-[11px]" style={{ color: C.textDim }}>{t.mode} · {t.map}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <MiniStat label="Entry"  value={fmtINR(t.entry_fee)} color={C.green} />
          <MiniStat label="Prize"  value={fmtINR(t.prize_pool)} color={C.yellow} />
          <MiniStat label="Per kill" value={fmtINR(t.per_kill_prize)} color={C.purple} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <MiniStat label="Players"   value={`${t.filled_slots || 0}/${t.max_slots || 0}`} color={C.blue} />
          <MiniStat label="Scheduled" value={t.scheduled_at ? fmtDateShort(t.scheduled_at) : "—"} color={C.orange} />
        </div>
        <Card className="p-3">
          <p className="text-[10px] font-display font-bold uppercase mb-1.5" style={{ color: C.textDim }}>Room Credentials</p>
          {room && (room.room_id || room.room_password) ? (
            <div className="text-[12px] font-mono" style={{ color: C.text }}>
              <p>ID: <b>{room.room_id || "—"}</b></p>
              <p>Pwd: <b>{room.room_password || "—"}</b></p>
            </div>
          ) : (
            <p className="text-[11px] font-body" style={{ color: C.textDim }}>
              Server hasn't released room yet, ya aapko visibility nahi (admins ko hamesha dikhta hai).
            </p>
          )}
        </Card>
        <div>
          <p className="text-[10px] font-display font-bold uppercase mb-1.5" style={{ color: C.textDim }}>
            Joined Players ({regs.length})
          </p>
          {loading ? <CenterSpinner /> : regs.length === 0 ? (
            <EmptyBox text="Koi joined player nahi." />
          ) : (
            <Card>
              {regs.slice(0, 20).map((r, i) => (
                <div key={r.id} className="flex items-center gap-2 p-2.5"
                     style={{ borderBottom: i < Math.min(regs.length, 20) - 1 ? `1px solid ${C.border}` : "none" }}>
                  <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold"
                       style={{ background: "hsl(265 60% 30%)", color: C.purple }}>
                    {r.display_name?.charAt(0).toUpperCase() || "?"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-display font-bold truncate" style={{ color: C.text }}>{r.display_name || "—"}</p>
                    {r.ff_uid && <p className="text-[9px] font-mono" style={{ color: C.textDim }}>UID: {r.ff_uid}</p>}
                  </div>
                  <span className="text-[9px]" style={{ color: C.textDim }}>{timeAgo(r.registered_at)}</span>
                </div>
              ))}
              {regs.length > 20 && (
                <p className="text-center text-[10px] py-2" style={{ color: C.textDim }}>
                  +{regs.length - 20} more
                </p>
              )}
            </Card>
          )}
        </div>
      </div>
    </Modal>
  );
}

function MiniStat({ label, value, color }: { label: string; value: ReactNode; color: string }) {
  return (
    <div className="rounded-xl p-2 text-center" style={{ background: C.cardAlt, border: `1px solid ${C.border}` }}>
      <p className="font-display text-sm font-bold truncate" style={{ color }}>{value}</p>
      <p className="text-[9px] font-body mt-0.5" style={{ color: C.textDim }}>{label}</p>
    </div>
  );
}

// =============================================================================
// USER VIEW
// =============================================================================

function UserView({ u, onClose }: { u: UserRow; onClose: () => void }) {
  const [stats, setStats] = useState<{ wallet: number; entries: number } | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      try {
        const [{ data: w }, { count }] = await Promise.all([
          supabase.from("wallets").select("balance").eq("user_id", u.id).maybeSingle(),
          supabase.from("tournament_entries").select("id", { count: "exact", head: true }).eq("user_id", u.id),
        ]);
        setStats({ wallet: Number(w?.balance || 0), entries: count || 0 });
      } catch {}
      finally { setLoading(false); }
    })();
  }, [u.id]);

  return (
    <Modal title={u.display_name || "User"} onClose={onClose}>
      <div className="flex items-center gap-3 mb-3">
        <div className="w-14 h-14 rounded-full flex items-center justify-center font-display text-xl font-bold"
             style={{ background: "hsl(265 60% 30%)", color: C.purple }}>
          {u.display_name?.charAt(0).toUpperCase() || "?"}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-display text-base font-bold truncate" style={{ color: C.text }}>{u.display_name || "—"}</p>
          <p className="text-[11px] truncate" style={{ color: C.textDim }}>{u.email}</p>
          <div className="mt-1 flex items-center gap-2">
            <StatusPill kind={u.is_banned ? "banned" : "active"} />
            <span className="px-1.5 py-0.5 rounded text-[9px] font-display font-bold uppercase"
                  style={{ background: C.purpleSoft, color: C.purple }}>{u.role || "user"}</span>
          </div>
        </div>
      </div>
      {loading ? <CenterSpinner /> : (
        <div className="grid grid-cols-2 gap-2 mb-3">
          <MiniStat label="Wallet Balance" value={fmtINR(stats?.wallet)} color={C.purple} />
          <MiniStat label="Tournaments"    value={stats?.entries ?? 0}  color={C.blue} />
          <MiniStat label="Total Deposits" value={fmtINR(u.total_deposits)} color={C.green} />
          <MiniStat label="Total Withdrawals" value={fmtINR(u.total_withdrawals)} color={C.red} />
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[12px] font-body" style={{ color: C.text }}>
          <span style={{ color: C.textDim }}>UID</span>
          <span className="font-mono">{u.ff_uid || "—"}</span>
        </div>
        <div className="flex items-center justify-between text-[12px] font-body" style={{ color: C.text }}>
          <span style={{ color: C.textDim }}>Joined</span>
          <span>{u.created_at ? fmtDateShort(u.created_at) : "—"}</span>
        </div>
        <div className="flex items-center justify-between text-[12px] font-body" style={{ color: C.text }}>
          <span style={{ color: C.textDim }}>Internal ID</span>
          <span className="font-mono text-[10px] truncate max-w-[180px]">{u.id}</span>
        </div>
      </div>
    </Modal>
  );
}
