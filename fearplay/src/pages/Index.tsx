import { useState, useEffect, type ComponentType } from "react";
import { CoinAmt } from "@/components/CoinIcon";
import { useNavigate } from "react-router-dom";
import {
  Trophy, Users, Zap, ChevronRight,
  LayoutGrid, MoreHorizontal, Swords,
  Gift, SlidersHorizontal, ChevronDown, Gamepad2, Crosshair
} from "lucide-react";
import TopBar from "@/components/TopBar";
import HomeBannerCarousel from "@/components/HomeBannerCarousel";
import RewardPopup from "@/components/RewardPopup";
import { statsApi, tournamentApi, gameModeApi, type PublicStats, type Tournament, type GameMode } from "@/lib/api";
import { scheduleTournamentNotification } from "@/lib/notifications";
import { useAuth } from "@/contexts/AuthContext";
import { assetUrl } from "@/lib/assetUrl";
import { supabase } from "@/lib/supabase";

export const mapImages: Record<string, string> = {
  Bermuda: assetUrl("/map-bermuda.png"),
  Kalahari: assetUrl("/map-kalahari.png"),
  Purgatory: assetUrl("/map-purgatory.png"),
};

const modeLabels: Record<string, string> = {
  solo: "Solo", duo: "Duo", squad: "Squad", clash_squad: "Clash Squad", lone_wolf: "Lone Wolf",
};

const statusOrder: Record<string, number> = { live: 0, upcoming: 1, completed: 2, cancelled: 3 };

const getTournamentStatus = (t: Tournament): Tournament["status"] => {
  const start = new Date(t.scheduled_at).getTime();
  if (!Number.isFinite(start)) return t.status;
  const now = Date.now();
  const durationMs = 15 * 60 * 1000; // completed = start_time + 15 min
  if (t.status === "completed") return "completed";
  if (t.status === "live") return start + durationMs <= now ? "completed" : "live";
  return start > now ? "upcoming" : start + durationMs <= now ? "completed" : "live";
};

// ── SVG Icons ──────────────────────────────────────────────────────────────

const ParachuteSvg = ({ color }: { color: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path d="M12 22V12" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <path d="M8 12L12 22L16 12" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3 12C3 7.03 7.03 3 12 3C16.97 3 21 7.03 21 12" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const WolfSvg = ({ color }: { color: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path d="M12 3L8 8H5L3 13H6C6 16.31 8.69 19 12 19C15.31 19 18 16.31 18 13H21L19 8H16L12 3Z"
      stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="9.5" cy="13" r="1" fill={color} />
    <circle cx="14.5" cy="13" r="1" fill={color} />
    <path d="M10 16C10.67 16.63 13.33 16.63 14 16" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const HeadshotSvg = ({ color }: { color: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="1.8" />
    <circle cx="12" cy="12" r="3" stroke={color} strokeWidth="1.5" />
    <path d="M12 3V5M12 19V21M3 12H5M19 12H21" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    <path d="M9 10C9 8.34 10.34 7 12 7C13.66 7 15 8.34 15 10C15 11.3 14.17 12.41 13 12.83V14H11V12.83C9.83 12.41 9 11.3 9 10Z"
      fill={color} opacity="0.9" />
    <path d="M11 15H13V16H11Z" fill={color} />
  </svg>
);

const SoloSvg = ({ color }: { color: string }) => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
    <circle cx="16" cy="10" r="5" fill={color} />
    <path d="M6 28C6 22.477 10.477 18 16 18C21.523 18 26 22.477 26 28" stroke={color} strokeWidth="2.5" strokeLinecap="round" fill={color} fillOpacity="0.5" />
  </svg>
);

const DuoSvg = ({ color }: { color: string }) => (
  <svg width="36" height="32" viewBox="0 0 36 32" fill="none">
    <circle cx="12" cy="10" r="4.5" fill={color} />
    <path d="M3 28C3 23.029 7.029 19 12 19C14.5 19 16.75 20.01 18.35 21.65" stroke={color} strokeWidth="2.2" strokeLinecap="round" fill="none" />
    <circle cx="24" cy="10" r="4.5" fill={color} />
    <path d="M33 28C33 23.029 28.971 19 24 19C21.5 19 19.25 20.01 17.65 21.65" stroke={color} strokeWidth="2.2" strokeLinecap="round" fill="none" />
  </svg>
);

const SquadSvg = ({ color }: { color: string }) => (
  <svg width="40" height="32" viewBox="0 0 40 32" fill="none">
    <circle cx="8" cy="9" r="4" fill={color} />
    <path d="M1 27C1 22.582 4.582 19 9 19C11.1 19 13 19.85 14.4 21.25" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <circle cx="17" cy="9" r="4" fill={color} />
    <path d="M10 27C10 22.582 13.582 19 18 19C20.1 19 22 19.85 23.4 21.25" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <circle cx="26" cy="9" r="4" fill={color} />
    <path d="M19 27C19 22.582 22.582 19 27 19C29.1 19 31 19.85 32.4 21.25" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <circle cx="35" cy="9" r="4" fill={color} />
    <path d="M28 27C28 22.582 31.582 19 36 19" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// ── Mode Filter ─────────────────────────────────────────────────────────────
type ModeFilter = {
  id: string; label: string; color: string; bg: string;
  Icon: ComponentType<{ className?: string; style?: object }> | null;
  SvgIcon?: ComponentType<{ color: string }>;
};

const MODE_FILTERS: ModeFilter[] = [
  { id: "all",       label: "ALL",       color: "#A855F7", bg: "rgba(168,85,247,0.12)", Icon: LayoutGrid },
  { id: "cs",        label: "CS",        color: "#00E5FF", bg: "rgba(0,229,255,0.10)",  Icon: Swords },
  { id: "br",        label: "BR",        color: "#60A5FA", bg: "rgba(96,165,250,0.10)", Icon: null, SvgIcon: ParachuteSvg },
  { id: "lone_wolf", label: "LONE WOLF", color: "#FB923C", bg: "rgba(251,146,60,0.10)", Icon: null, SvgIcon: WolfSvg },
  { id: "headshot",  label: "HEADSHOT",  color: "#4ADE80", bg: "rgba(74,222,128,0.10)", Icon: null, SvgIcon: HeadshotSvg },
  { id: "more",      label: "MORE",      color: "#64748B", bg: "rgba(30,27,50,0.8)",    Icon: MoreHorizontal },
];

// ── Tournament List Card ────────────────────────────────────────────────────
export function TournamentCard({ t, onClick, isJoined }: { t: Tournament; onClick: () => void; isJoined?: boolean }) {
  const mapImg = mapImages[t.map] || null;
  const fillPct = Math.min(100, (t.filled_slots / t.max_slots) * 100);
  const timeStr = new Date(t.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const per_kill = (t as any).per_kill_prize ?? 0;
  const status = t.status === "live"
    ? "live"
    : t.status === "completed"
    ? "completed"
    : "upcoming";
  const isLive = status === "live";
  const modeTag = t.mode === "solo" || t.mode === "lone_wolf" ? "SOLO"
    : t.mode === "duo" ? "DUO"
    : t.mode === "squad" || t.mode === "clash_squad" ? "SQUAD"
    : t.mode.toUpperCase();
  const handleJoinClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isJoined) {
      onClick();
      return;
    }
    onClick();
  };

  const vs = (t as any).visual_settings ?? null;

  return (
    <div
      onClick={onClick}
      className="cursor-pointer active:scale-[0.98] transition-transform rounded-[18px] overflow-hidden"
      style={{ background: "#0F0C1E", border: "1px solid rgba(55,45,80,0.8)", position: "relative" }}
    >
      {/* ── Right-side visual background ── */}
      {t.visual_url && (
        <div className="absolute inset-0 flex pointer-events-none" aria-hidden="true">
          {/* Blank cover for left 40% so map image is not obscured */}
          <div className="flex-shrink-0" style={{ width: "40%" }} />
          <div className="flex-1 relative overflow-hidden">
            <img
              src={t.visual_url}
              alt=""
              className="absolute inset-0 w-full h-full"
              loading="lazy"
              decoding="async"
              style={{
                objectFit: "cover",
                objectPosition: `${vs?.posX ?? 50}% ${vs?.posY ?? 50}%`,
                transform: `scale(${vs?.scale ?? 1})`,
                transformOrigin: `${vs?.posX ?? 50}% ${vs?.posY ?? 50}%`,
                filter: `brightness(${vs?.brightness ?? 0.8}) contrast(${vs?.contrast ?? 1})`,
              }}
            />
            {/* Dark overlay */}
            <div className="absolute inset-0" style={{ background: `rgba(10,8,22,${vs?.overlay ?? 0.5})` }} />
            {/* Left fade into card background */}
            <div className="absolute inset-0" style={{ background: "linear-gradient(to right, #0F0C1E 0%, rgba(15,12,30,0.4) 55%, transparent 100%)" }} />
            {/* Side fades */}
            {(vs?.sideFade ?? 0.4) > 0 && (
              <div className="absolute inset-0" style={{ background: `linear-gradient(to left, rgba(10,8,22,${vs?.sideFade ?? 0.4}) 0%, transparent 50%)` }} />
            )}
            {(vs?.centerFocus ?? 0) > 0 && (
              <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at center, transparent 30%, rgba(10,8,22,${vs?.centerFocus ?? 0}) 100%)` }} />
            )}
          </div>
        </div>
      )}
      <div className="flex p-3 gap-3" style={{ position: "relative", zIndex: 1 }}>
        {/* Left thumbnail */}
        <div className="relative flex-shrink-0 w-[88px] h-[88px] rounded-[14px] overflow-hidden">
          {mapImg
            ? <img
                src={mapImg}
                alt={t.map}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
                style={{ filter: "brightness(0.85)" }}
                onError={e => { (e.target as HTMLImageElement).src = assetUrl("/map-bermuda.png"); }}
              />
            : <div className="w-full h-full" style={{ background: "#1a1530" }} />
          }
          {/* LIVE/UPCOMING badge */}
          <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md flex items-center gap-1"
            style={{
              background: status === "live" ? "rgba(220,38,38,0.88)" : status === "completed" ? "rgba(107,114,128,0.88)" : "rgba(180,83,9,0.88)",
              backdropFilter: "blur(4px)"
            }}>
            {status === "live" && <span className="w-1.5 h-1.5 rounded-full bg-red-300 animate-pulse inline-block" />}
            <span className="font-display text-[8px] font-bold tracking-wider" style={{ color: status === "live" ? "#FCA5A5" : status === "completed" ? "#E5E7EB" : "#FCD34D" }}>
              {status === "live" ? "LIVE" : status === "completed" ? "COMPLETED" : "UPCOMING"}
            </span>
          </div>
          {/* Slot count */}
          <div className="absolute bottom-1.5 left-1.5 flex items-center gap-0.5 px-1.5 py-0.5 rounded-md"
            style={{ background: "rgba(10,8,22,0.88)", backdropFilter: "blur(4px)" }}>
            <Users className="w-2.5 h-2.5" style={{ color: "#64748B" }} />
            <span className="font-display text-[9px]" style={{ color: "#94A3B8" }}>{t.filled_slots}/{t.max_slots}</span>
          </div>
        </div>

        {/* Right info */}
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          {/* Title + mode tag + time */}
          <div className="flex items-start justify-between gap-1 mb-0.5">
            <div className="flex-1 min-w-0">
              <p className="font-display text-[13px] font-bold leading-tight" style={{ color: "#F1F5F9" }}>{t.name}</p>
              <span
                className="inline-block px-1.5 py-0.5 rounded-md text-[9px] font-display font-bold tracking-wider mt-0.5"
                style={{ background: "rgba(168,85,247,0.18)", color: "#C084FC", border: "1px solid rgba(168,85,247,0.4)" }}
              >
                {modeTag}
              </span>
            </div>
            <div className="flex-shrink-0 text-right ml-1">
              <p className="text-[8px] font-body tracking-wider" style={{ color: "#64748B" }}>
                {status === "completed" ? "ENDED AT" : "STARTS IN"}
              </p>
              <p className="font-display text-[12px] font-bold" style={{ color: isLive ? "#F87171" : status === "completed" ? "#6B7280" : "#E2E8F0" }}>
                {isLive ? "LIVE" : timeStr}
              </p>
            </div>
          </div>

          {/* Location */}
          <p className="text-[10px] font-body mb-1.5" style={{ color: "#64748B" }}>
            {t.map} • {modeLabels[t.mode] || t.mode}
          </p>

          {/* Prize/Entry/PerKill row */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex-shrink-0">
              <p className="text-[9px] font-body flex items-center gap-0.5 mb-0.5" style={{ color: "#D1D5DB" }}>
                <Trophy className="w-2 h-2" /> PRIZE
              </p>
              <p className="font-display text-[12px] font-bold flex items-center" style={{ color: "#FFFFFF" }}><CoinAmt n={t.prize_pool} size={12} /></p>
            </div>
            <div className="flex-shrink-0">
              <p className="text-[9px] font-body flex items-center gap-0.5 mb-0.5" style={{ color: "#D1D5DB" }}>
                <Crosshair className="w-2 h-2" /> ENTRY
              </p>
              <p className="font-display text-[12px] font-bold flex items-center" style={{ color: "#FFFFFF" }}>{t.entry_fee === 0 ? "FREE" : <CoinAmt n={t.entry_fee} size={12} />}</p>
            </div>
            {per_kill > 0 && (
              <div className="flex-shrink-0">
                <p className="text-[9px] font-body flex items-center gap-0.5 mb-0.5" style={{ color: "#D1D5DB" }}>
                  <Zap className="w-2 h-2" /> /KILL
                </p>
                <p className="font-display text-[12px] font-bold flex items-center" style={{ color: "#FFFFFF" }}><CoinAmt n={per_kill} size={12} /></p>
              </div>
            )}
            {/* JOIN / JOINED badge — only for non-completed, shown inline */}
            {status !== "completed" && (
              <div className="ml-auto flex-shrink-0">
                {isJoined ? (
                  <div
                    className="px-3 py-1.5 rounded-xl font-display text-[10px] font-bold tracking-wider flex items-center gap-1"
                    style={{ background: "rgba(74,222,128,0.16)", color: "#4ADE80", border: "1.5px solid rgba(74,222,128,0.55)" }}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
                      <path d="M5 12l5 5L20 7" stroke="#4ADE80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    JOINED
                  </div>
                ) : (
                  <button
                    onClick={handleJoinClick}
                    className="px-4 py-2 rounded-xl font-display text-[12px] font-bold tracking-wider active:scale-95 transition-transform"
                    style={{ background: "#7C3AED", color: "white", boxShadow: "0 0 12px rgba(124,58,237,0.45)" }}
                  >
                    JOIN
                  </button>
                )}
              </div>
            )}
          </div>

          {/* VIEW RESULT — full-width strip for completed tournaments */}
          {status === "completed" && (
            <div
              onClick={(e) => { e.stopPropagation(); onClick(); }}
              className="mt-2 w-full py-1.5 rounded-lg font-display text-[10px] font-bold tracking-wide flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition-transform"
              style={{ background: "rgba(234,179,8,0.14)", color: "#EAB308", border: "1.5px solid rgba(234,179,8,0.4)" }}
            >
              <Trophy className="w-3 h-3 flex-shrink-0" />
              VIEW RESULT
            </div>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="mx-3 mb-3 h-[3px] rounded-full overflow-hidden" style={{ background: "rgba(45,35,70,0.8)", position: "relative", zIndex: 1 }}>
        <div className="h-full rounded-full transition-all" style={{
          width: `${Math.min(100, Math.max(0, Math.round(fillPct))) }%`,
          background: fillPct > 75
            ? "linear-gradient(to right, #EF4444, #F97316)"
            : "linear-gradient(to right, #7C3AED, #00E5FF)"
        }} />
      </div>
    </div>
  );
}

// ── Main Page ───────────────────────────────────────────────────────────────
const Index = () => {
  const navigate = useNavigate();
  const { user, signupBonusAmount, clearSignupBonus } = useAuth();
  const [activeMode, setActiveMode] = useState("all");
  const [teamFilter, setTeamFilter] = useState<"all" | "solo" | "duo" | "squad">("all");
  const [mapFilter, setMapFilter] = useState("all");
  const [entryFilter, setEntryFilter] = useState("all");
  const [showMapDrop, setShowMapDrop] = useState(false);
  const [showEntryDrop, setShowEntryDrop] = useState(false);
  const [showMoreDrop, setShowMoreDrop] = useState(false);
  const [customModes, setCustomModes] = useState<GameMode[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [stats, setStats] = useState<PublicStats>({ total_players: 0, total_matches: 0, total_prize_pool: 0 });
  const [joinedIds, setJoinedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Fetch custom game modes (admin-managed)
  useEffect(() => {
    gameModeApi.listActive().then(setCustomModes).catch(() => setCustomModes([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    // Fetch tournaments + (if logged in) my registrations together so the
    // Home page knows which tournaments the current user has already joined.
    const tournamentsPromise = tournamentApi.list();
    const myRegsPromise = user
      ? tournamentApi.myRegistrations().catch(() => ({ registrations: [] as { tournament_id: string }[] }))
      : Promise.resolve({ registrations: [] as { tournament_id: string }[] });

    Promise.all([tournamentsPromise, myRegsPromise]).then(([res, regsRes]) => {
      if (cancelled) return;
      const withComputedStatus = [...res.tournaments].map(t => ({ ...t, status: getTournamentStatus(t) }));
      const sorted = withComputedStatus
        .sort((a, b) => {
          const sd = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
          if (sd !== 0) return sd;
          return new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
        })
        .slice(0, 10);
      setTournaments(sorted);
      setJoinedIds(new Set((regsRes.registrations || []).map(r => r.tournament_id)));
      sorted.forEach(t => {
        if (t.status === "upcoming") scheduleTournamentNotification(t.id, t.name, t.scheduled_at);
      });
    }).catch(e => {
      if (!cancelled) setLoadError((e as Error).message || "Tournaments load nahi ho paye");
    }).finally(() => { if (!cancelled) setLoading(false); });

    statsApi.public()
      .then(res => { if (!cancelled) setStats(res.stats); })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [reloadKey, user?.id]);

  useEffect(() => {
    const channel = supabase
      .channel("home-tournaments-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "tournaments" }, () => {
        setReloadKey(v => v + 1);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "tournament_entries" }, () => {
        setReloadKey(v => v + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const liveCount = tournaments.filter(t => t.status === "live").length;

  // BUG FIX #2: "more" no longer shows all tournaments — it shows nothing until user picks a custom mode
  const isCustomMode = (id: string) => customModes.some(m => m.name === id);

  const filtered = tournaments
    .filter(t => t.status !== "completed" && t.status !== "cancelled")
    .filter(t => {
      if (activeMode === "all") return true;
      if (activeMode === "cs") return t.mode === "clash_squad";
      if (activeMode === "br") return t.mode === "solo" || t.mode === "duo" || t.mode === "squad";
      if (activeMode === "lone_wolf") return t.mode === "lone_wolf";
      if (activeMode === "headshot") return t.name.toUpperCase().includes("HEADSHOT");
      // "more" selected — show tournaments matching ANY custom mode
      if (activeMode === "more") {
        if (customModes.length === 0) return false;
        return customModes.some(cm => t.mode === cm.name || t.name.toUpperCase().includes(cm.label.toUpperCase()));
      }
      // Custom mode directly selected from inline row or dropdown
      if (isCustomMode(activeMode)) {
        const cm = customModes.find(m => m.name === activeMode)!;
        return t.mode === cm.name || t.name.toUpperCase().includes(cm.label.toUpperCase()) || t.mode === "custom";
      }
      return true;
    })
    .filter(t => {
      if (teamFilter === "all") return true;
      if (teamFilter === "solo") return t.mode === "solo" || t.mode === "lone_wolf";
      if (teamFilter === "duo") return t.mode === "duo";
      if (teamFilter === "squad") return t.mode === "squad" || t.mode === "clash_squad";
      return true;
    })
    .filter(t => mapFilter === "all" ? true : t.map === mapFilter)
    .filter(t => {
      if (entryFilter === "all") return true;
      if (entryFilter === "free") return t.entry_fee === 0;
      if (entryFilter === "paid") return t.entry_fee > 0;
      return true;
    });

  // Stat cards exactly like screenshot
  const statCards = [
    {
      icon: Users,
      val: stats.total_players > 0 ? stats.total_players.toLocaleString("en-IN") : "0",
      label: "Players",
      iconColor: "#A855F7",
      iconBg: "rgba(168,85,247,0.15)",
    },
    {
      icon: Trophy,
      val: liveCount > 0 ? String(liveCount) : "0",
      label: "Live Matches",
      iconColor: "#EAB308",
      iconBg: "rgba(234,179,8,0.15)",
    },
    {
      icon: Gamepad2,
      val: tournaments.length > 0 ? String(tournaments.length) : "0",
      label: "Ongoing",
      iconColor: "#00E5FF",
      iconBg: "rgba(0,229,255,0.12)",
    },
    {
      icon: Zap,
      val: <CoinAmt n={stats.total_prize_pool} size={11} />,
      label: "Total Prize",
      iconColor: "#4ADE80",
      iconBg: "rgba(74,222,128,0.12)",
    },
  ];

  // Team filter options
  const teamOptions: { id: "solo" | "duo" | "squad"; label: string; Svg: ComponentType<{ color: string }>; activeColor: string; activeBorder: string }[] = [
    { id: "solo",  label: "SOLO",  Svg: SoloSvg,  activeColor: "#60A5FA", activeBorder: "rgba(96,165,250,0.7)" },
    { id: "duo",   label: "DUO",   Svg: DuoSvg,   activeColor: "#22D3EE", activeBorder: "rgba(34,211,238,0.7)" },
    { id: "squad", label: "SQUAD", Svg: SquadSvg, activeColor: "#A855F7", activeBorder: "rgba(168,85,247,0.7)" },
  ];

  return (
    <div className="app-screen">
      {/* ── Signup Bonus Popup — shows on home page after first login ── */}
      {signupBonusAmount !== null && (
        <RewardPopup
          amount={signupBonusAmount}
          title="Welcome to FearPlay!"
          subtitle="Naya account banane ke liye C2 Coins bonus mila — enjoy!"
          onClose={clearSignupBonus}
        />
      )}
      <TopBar showAdmin />
      <div className="screen-content">

        {/* ── Stats Bar (compact) ── */}
        <div className="px-3 pt-2 pb-1.5">
          <div className="flex gap-1.5">
            {statCards.map(s => (
              <div
                key={s.label}
                className="flex-1 min-w-0 rounded-[12px] py-1.5 px-1 flex items-center gap-1.5"
                style={{ background: "#0F0C1E", border: "1px solid rgba(55,45,80,0.8)" }}
              >
                <div className="w-6 h-6 rounded-[8px] flex items-center justify-center flex-shrink-0"
                  style={{ background: s.iconBg }}>
                  <s.icon className="w-3 h-3" style={{ color: s.iconColor }} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[11px] font-bold leading-tight truncate" style={{ color: "#F1F5F9" }}>
                    {s.val}
                  </p>
                  <p className="text-[8px] font-body leading-tight truncate" style={{ color: "#8899BB" }}>
                    {s.label}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Owner-controlled Banner Carousel (above featured) ── */}
        <HomeBannerCarousel />

        {/* ── Mode Filter Row ── */}
        <div className="px-3 pt-2 pb-1.5 relative">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5" style={{ paddingRight: "12px" }}>
            {MODE_FILTERS.map(({ id, label, color, bg, Icon, SvgIcon }) => {
              const isMoreActive = id === "more" && (activeMode === "more" || isCustomMode(activeMode));
              const isActive = id === "more" ? isMoreActive : activeMode === id;
              return (
                <button
                  key={id}
                  onClick={() => {
                    if (id === "more") {
                      setShowMoreDrop(p => !p);
                      setShowMapDrop(false);
                      setShowEntryDrop(false);
                    } else {
                      setActiveMode(id);
                      setShowMoreDrop(false);
                    }
                  }}
                  className="flex flex-col items-center justify-center gap-1 flex-shrink-0 rounded-[12px] active:scale-95 transition-all"
                  style={{
                    width: 50, paddingTop: 6, paddingBottom: 5,
                    background: isActive ? "rgba(124,58,237,0.22)" : bg,
                    border: isActive ? "1.5px solid rgba(168,85,247,0.75)" : "1px solid rgba(55,45,80,0.9)",
                    boxShadow: isActive ? "0 0 14px rgba(124,58,237,0.35)" : "none",
                  }}
                >
                  <div className="w-5 h-5 flex items-center justify-center" style={{ transform: "scale(0.85)", transformOrigin: "center" }}>
                    {SvgIcon
                      ? <SvgIcon color={isActive ? "#C084FC" : color} />
                      : Icon && <Icon className="w-4 h-4" style={{ color: isActive ? "#C084FC" : color }} />
                    }
                  </div>
                  <span
                    className="font-display font-bold tracking-wider text-center leading-tight"
                    style={{ fontSize: "7.5px", color: isActive ? "#C084FC" : "#94A3B8" }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}

            {/* ── Inline custom modes from admin — shown directly in row ── */}
            {customModes.map(cm => {
              const isActive = activeMode === cm.name;
              const activeColor = cm.color || "#A855F7";
              return (
                <button
                  key={cm.id}
                  onClick={() => { setActiveMode(cm.name); setShowMoreDrop(false); }}
                  className="flex flex-col items-center justify-center gap-1 flex-shrink-0 rounded-[12px] active:scale-95 transition-all"
                  style={{
                    width: 50, paddingTop: 6, paddingBottom: 5,
                    background: isActive ? `${activeColor}28` : "rgba(30,27,50,0.8)",
                    border: isActive ? `1.5px solid ${activeColor}cc` : "1px solid rgba(55,45,80,0.9)",
                    boxShadow: isActive ? `0 0 14px ${activeColor}55` : "none",
                  }}
                >
                  <span className="text-sm leading-none" style={{ filter: isActive ? "none" : "grayscale(0.4)" }}>
                    {cm.icon_emoji || "🎮"}
                  </span>
                  <span
                    className="font-display font-bold tracking-wider text-center leading-tight"
                    style={{ fontSize: "7.5px", color: isActive ? activeColor : "#94A3B8" }}
                  >
                    {cm.label.length > 6 ? cm.label.slice(0, 5) + "…" : cm.label.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>

          {/* ── MORE Dropdown — custom modes from admin ── */}
          {showMoreDrop && (
            <>
              {/* Backdrop */}
              <div className="fixed inset-0 z-20" onClick={() => setShowMoreDrop(false)} />
              <div className="absolute top-12 right-3 z-30 rounded-[16px] p-3 min-w-[160px] shadow-2xl"
                style={{ background: "#130F24", border: "1px solid rgba(55,45,80,0.9)" }}>
                <p className="font-display text-[9px] font-bold tracking-wider mb-2" style={{ color: "#64748B" }}>
                  MORE MODES
                </p>
                {customModes.length === 0 ? (
                  <p className="text-[11px] font-body py-2" style={{ color: "#475569" }}>
                    Admin ne koi custom mode add nahi kiya abhi.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {customModes.map(cm => {
                      const isActive = activeMode === cm.name;
                      return (
                        <button
                          key={cm.id}
                          onClick={() => { setActiveMode(cm.name); setShowMoreDrop(false); }}
                          className="flex items-center gap-2 px-3 py-2 rounded-[10px] w-full text-left transition-all active:scale-95"
                          style={{
                            background: isActive ? `${cm.color}22` : "rgba(15,12,30,0.8)",
                            border: isActive ? `1.5px solid ${cm.color}80` : "1px solid rgba(55,45,80,0.7)",
                          }}
                        >
                          <span className="text-base leading-none">{cm.icon_emoji || "🎮"}</span>
                          <span className="font-display text-[11px] font-bold tracking-wider"
                            style={{ color: isActive ? cm.color : "#94A3B8" }}>
                            {cm.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Team Filter Row (compact + horizontally scrollable) ── */}
        <div className="px-3 pb-1.5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            <span className="font-display text-[9px] font-bold flex-shrink-0" style={{ color: "#64748B" }}>
              TEAM
            </span>

            {/* SOLO / DUO / SQUAD compact pills (icon + text on one row) */}
            {teamOptions.map(({ id, label, Svg, activeColor, activeBorder }) => {
              const isActive = teamFilter === id;
              return (
                <button
                  key={id}
                  onClick={() => setTeamFilter(t => t === id ? "all" : id)}
                  className="flex items-center gap-1 rounded-full flex-shrink-0 active:scale-95 transition-all"
                  style={{
                    paddingLeft: 8, paddingRight: 10, height: 27,
                    background: isActive ? `${activeColor}18` : "#0F0C1E",
                    border: isActive ? `1.5px solid ${activeBorder}` : "1px solid rgba(55,45,80,0.9)",
                    boxShadow: isActive ? `0 0 10px ${activeColor}30` : "none",
                  }}
                >
                  <span style={{ display: "inline-flex", transform: "scale(0.58)", transformOrigin: "left center" }}>
                    <Svg color={isActive ? activeColor : "#94A3B8"} />
                  </span>
                  <span
                    className="font-display text-[9px] font-bold tracking-wider"
                    style={{ color: isActive ? activeColor : "#94A3B8" }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Map + Entry + Sliders Filter Row ── */}
        <div className="px-3 pb-2">
          <div className="flex items-center gap-2">
            {/* MAP dropdown */}
            <div className="relative flex-1 min-w-0">
              <button
                onClick={() => { setShowMapDrop(p => !p); setShowEntryDrop(false); }}
                className="flex items-center justify-between gap-1 w-full rounded-[12px] px-3 active:scale-[0.98] transition-all"
                style={{ background: "#0F0C1E", border: "1px solid rgba(55,45,80,0.9)", height: 30 }}
              >
                <div className="flex flex-col items-start min-w-0">
                  <span className="font-display text-[8px] font-bold leading-none" style={{ color: "#374151" }}>MAP</span>
                  <span className="font-display text-[10px] truncate leading-tight mt-0.5" style={{ color: "#94A3B8" }}>
                    {mapFilter === "all" ? "ALL MAPS" : mapFilter.toUpperCase()}
                  </span>
                </div>
                <ChevronDown className="w-3 h-3 flex-shrink-0" style={{ color: "#475569" }} />
              </button>
              {showMapDrop && (
                <div className="absolute top-10 left-0 z-30 rounded-xl overflow-hidden min-w-[110px]"
                  style={{ background: "#130F24", border: "1px solid rgba(55,45,80,0.9)" }}>
                  {["all", "Bermuda", "Kalahari", "Purgatory"].map(m => (
                    <button key={m} onClick={() => { setMapFilter(m); setShowMapDrop(false); }}
                      className="w-full px-3 py-2 text-left font-display text-[10px] tracking-wider transition-all"
                      style={{
                        color: mapFilter === m ? "#A855F7" : "#94A3B8",
                        background: mapFilter === m ? "rgba(168,85,247,0.1)" : "transparent"
                      }}>
                      {m === "all" ? "ALL MAPS" : m.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* ENTRY dropdown */}
            <div className="relative flex-1 min-w-0">
              <button
                onClick={() => { setShowEntryDrop(p => !p); setShowMapDrop(false); }}
                className="flex items-center justify-between gap-1 w-full rounded-[12px] px-3 active:scale-[0.98] transition-all"
                style={{ background: "#0F0C1E", border: "1px solid rgba(55,45,80,0.9)", height: 30 }}
              >
                <div className="flex flex-col items-start min-w-0">
                  <span className="font-display text-[8px] font-bold leading-none" style={{ color: "#374151" }}>ENTRY</span>
                  <span className="font-display text-[10px] truncate leading-tight mt-0.5" style={{ color: "#94A3B8" }}>
                    {entryFilter === "all" ? "ALL" : entryFilter === "free" ? "FREE" : "PAID"}
                  </span>
                </div>
                <ChevronDown className="w-3 h-3 flex-shrink-0" style={{ color: "#475569" }} />
              </button>
              {showEntryDrop && (
                <div className="absolute top-10 right-0 z-30 rounded-xl overflow-hidden min-w-[90px]"
                  style={{ background: "#130F24", border: "1px solid rgba(55,45,80,0.9)" }}>
                  {["all", "free", "paid"].map(e => (
                    <button key={e} onClick={() => { setEntryFilter(e); setShowEntryDrop(false); }}
                      className="w-full px-3 py-2 text-left font-display text-[10px] tracking-wider transition-all"
                      style={{
                        color: entryFilter === e ? "#A855F7" : "#94A3B8",
                        background: entryFilter === e ? "rgba(168,85,247,0.1)" : "transparent"
                      }}>
                      {e.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Sliders button */}
            <button
              className="rounded-[12px] flex items-center justify-center flex-shrink-0 active:scale-90 transition-all"
              style={{ background: "#0F0C1E", border: "1px solid rgba(55,45,80,0.9)", width: 30, height: 30 }}
            >
              <SlidersHorizontal className="w-4 h-4" style={{ color: "#475569" }} />
            </button>
          </div>
        </div>

        {/* ── LIVE & UPCOMING Header ── */}
        <div className="flex items-center justify-between px-3 mb-2">
          <h2 className="font-display text-[14px] font-black tracking-wider" style={{ color: "#F1F5F9" }}>
            LIVE & UPCOMING
          </h2>
          <button
            onClick={() => navigate("/tournaments")}
            className="flex items-center gap-0.5 font-display text-[10px] tracking-wider active:scale-95 transition-all"
            style={{ color: "#A855F7" }}
          >
            VIEW ALL <ChevronRight className="w-3 h-3" />
          </button>
        </div>

        {/* ── Tournament List ── */}
        <div className="px-3 space-y-2.5">
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="w-6 h-6 border-2 rounded-full animate-spin"
                style={{ borderColor: "#A855F7", borderTopColor: "transparent" }} />
            </div>
          ) : loadError ? (
            <div className="rounded-2xl p-6 text-center" style={{ background: "#0F0C1E", border: "1px solid rgba(127,29,29,0.5)" }}>
              <p className="text-2xl mb-2">⚠️</p>
              <p className="text-sm font-body mb-3" style={{ color: "#F87171" }}>{loadError}</p>
              <button onClick={() => setReloadKey(k => k + 1)}
                className="px-5 py-2 rounded-xl font-display text-xs"
                style={{ background: "#7C3AED", color: "white" }}>
                RETRY
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl p-8 text-center" style={{ background: "#0F0C1E", border: "1px solid rgba(55,45,80,0.8)" }}>
              <Trophy className="w-10 h-10 mx-auto mb-2" style={{ color: "#1E1B30" }} />
              <p className="text-sm font-body" style={{ color: "#374151" }}>Is filter mein koi tournament nahi</p>
            </div>
          ) : (
            filtered.map(t => (
              <TournamentCard
                key={t.id}
                t={t}
                isJoined={joinedIds.has(t.id)}
                onClick={() => navigate(`/tournament/${t.id}`)}
              />
            ))
          )}
        </div>

        {/* ── Invite Friends Card ── */}
        <div className="mx-3 mt-4 mb-2 rounded-[18px] overflow-hidden"
          style={{
            background: "linear-gradient(130deg, #1E0A3C 0%, #150A2E 50%, #0E082A 100%)",
            border: "1px solid rgba(124,58,237,0.4)"
          }}>
          <div className="flex items-center p-4 gap-3">
            <div className="w-11 h-11 rounded-[14px] flex items-center justify-center flex-shrink-0"
              style={{ background: "rgba(124,58,237,0.22)", border: "1px solid rgba(168,85,247,0.4)" }}>
              <Gift className="w-5 h-5" style={{ color: "#A855F7" }} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-display text-[13px] font-bold" style={{ color: "#F1F5F9" }}>
                Invite Friends & Earn
              </p>
              <p className="font-body text-[11px] mt-0.5" style={{ color: "#7C3AED" }}>
                Invite your friends and earn upto C100 Coins
              </p>
            </div>
            <button
              onClick={() => navigate("/referrals")}
              className="px-4 py-2.5 rounded-[14px] font-display text-[12px] font-bold tracking-wider flex-shrink-0 active:scale-95 transition-transform"
              style={{ background: "#7C3AED", color: "white", boxShadow: "0 0 16px rgba(124,58,237,0.55)" }}
            >
              INVITE NOW
            </button>
          </div>
        </div>

        {/* Bottom padding for nav */}
        <div className="h-24" />
      </div>
    </div>
  );
};

export default Index;
