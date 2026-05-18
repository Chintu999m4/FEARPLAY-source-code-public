import { useState, useEffect, useMemo } from "react";
import { Trophy, IndianRupee, TrendingUp, Swords, Target, Shield } from "lucide-react";
import TopBar from "@/components/TopBar";
import { leaderboardApi, type LeaderboardEntry } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { CoinAmt } from "@/components/CoinIcon";

type Period = "today" | "weekly" | "monthly";
type TabMode = "tournament" | Period;
type SortField = "total_points" | "total_kills" | "total_wins" | "matches_played";

interface WalletRankEntry {
  id: string;
  display_name: string;
  photo_url: string;
  balance: number;
  period_earned: number;
}

const rankColors: Record<number, string> = { 1: "#fbbf24", 2: "#9ca3af", 3: "#d97706" };
const rankEmojis: Record<number, string> = { 1: "👑", 2: "⚡", 3: "🔥" };

const Avatar = ({ name, photo, size = "w-9 h-9", color }: { name: string; photo?: string; size?: string; color?: string }) => {
  if (photo) return <img src={photo} alt={name} className={`${size} rounded-full object-cover flex-shrink-0`} style={color ? { border: `2px solid ${color}` } : {}} />;
  return (
    <div
      className={`${size} rounded-full flex items-center justify-center font-display text-sm font-bold flex-shrink-0`}
      style={{ background: color ? `${color}22` : "hsl(255 15% 18%)", border: `2px solid ${color || "hsl(260 15% 22%)"}`, color: color || "hsl(0 0% 70%)" }}
    >
      {(name || "P")[0].toUpperCase()}
    </div>
  );
};

const Podium = ({ top3, getLabel, getValue }: {
  top3: Array<{ id: string; display_name: string; photo_url: string; [key: string]: any }>;
  getLabel: (e: any) => React.ReactNode;
  getValue: (e: any) => React.ReactNode;
}) => (
  <div className="px-4 pt-4 pb-2">
    <div className="flex items-end justify-center gap-3 h-32">
      {[top3[1], top3[0], top3[2]].map((entry, idx) => {
        if (!entry) return <div key={idx} className="flex-1" />;
        const rank = idx === 1 ? 1 : idx === 0 ? 2 : 3;
        const h = rank === 1 ? "h-full" : rank === 2 ? "h-4/5" : "h-3/5";
        return (
          <div key={entry.id} className={`flex-1 flex flex-col items-center justify-end ${h}`}>
            <span className="text-xl mb-1">{rankEmojis[rank]}</span>
            <Avatar name={entry.display_name || "P"} photo={entry.photo_url} size="w-9 h-9" color={rankColors[rank]} />
            <p className="text-[9px] font-display text-center truncate w-full px-1 mt-1" style={{ color: "hsl(0 0% 95%)" }}>{entry.display_name || "Player"}</p>
            <p className="text-[10px] font-display font-bold" style={{ color: rankColors[rank] }}>{getValue(entry)}</p>
            <div
              className="w-full rounded-t-lg mt-1 flex items-center justify-center font-display text-sm font-bold py-2"
              style={{ background: `${rankColors[rank]}22`, border: `1px solid ${rankColors[rank]}44`, color: rankColors[rank] }}
            >
              #{rank}
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

const sortOptions: Array<{ key: SortField; label: string; icon: typeof Swords }> = [
  { key: "total_points", label: "POINTS", icon: Trophy },
  { key: "total_kills",  label: "KILLS",  icon: Target },
  { key: "total_wins",   label: "WINS",   icon: Swords },
  { key: "matches_played", label: "MATCHES", icon: Shield },
];

const Leaderboard = () => {
  const { user, isAdmin, isOwner } = useAuth();
  const [tab, setTab] = useState<TabMode>("monthly");
  const [sortField, setSortField] = useState<SortField>("total_points");
  const [tournamentEntries, setTournamentEntries] = useState<LeaderboardEntry[]>([]);
  const [walletEntries, setWalletEntries] = useState<WalletRankEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    if (tab === "tournament") {
      leaderboardApi.list()
        .then(res => setTournamentEntries(res.leaderboard))
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      leaderboardApi.walletRanking(tab as Period)
        .then(res => setWalletEntries(res.ranking))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [tab]);

  const periodLabel: Record<Period, string> = {
    today: "Aaj ka",
    weekly: "Is hafte ka",
    monthly: "Is mahine ka",
  };

  const tabs: Array<{ key: TabMode; label: string }> = [
    { key: "monthly",    label: "MONTHLY" },
    { key: "weekly",     label: "WEEKLY" },
    { key: "today",      label: "TODAY" },
    { key: "tournament", label: "TOURNAMENT" },
  ];

  const isWalletMode = tab !== "tournament";

  // Client-side sort for tournament tab
  const sortedTournament = useMemo(() => {
    if (isWalletMode) return tournamentEntries;
    return [...tournamentEntries].sort((a, b) => {
      const diff = (b as any)[sortField] - (a as any)[sortField];
      if (diff !== 0) return diff;
      return b.total_points - a.total_points;
    });
  }, [tournamentEntries, sortField, isWalletMode]);

  const entries = isWalletMode ? walletEntries : sortedTournament;
  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  const getValue = (e: any): React.ReactNode => {
    if (isWalletMode) return <CoinAmt n={e.balance || 0} size={13} />;
    if (sortField === "total_kills") return `${e.total_kills} kills`;
    if (sortField === "total_wins") return `${e.total_wins} wins`;
    if (sortField === "matches_played") return `${e.matches_played} matches`;
    return `${e.total_points} pts`;
  };
  const getSub = (e: any): React.ReactNode => isWalletMode
    ? <span className="inline-flex items-center gap-0.5">Earned: <CoinAmt n={e.period_earned || 0} size={11} /></span>
    : `K:${e.total_kills} · W:${e.total_wins} · M:${e.matches_played}`;

  return (
    <div className="app-screen pb-24" style={{ background: "hsl(250 25% 8%)" }}>
      <TopBar title="LEADERBOARD" />

      {/* Period Tabs */}
      <div className="px-4 pt-3 pb-0 flex gap-2 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className="px-4 py-1.5 rounded-full font-display text-xs tracking-wider whitespace-nowrap flex-shrink-0 transition-all"
            style={tab === t.key
              ? { background: "hsl(270 100% 65%)", color: "white", boxShadow: "0 0 10px hsl(270 100% 65% / 0.4)" }
              : { background: "hsl(255 20% 13%)", color: "hsl(250 10% 55%)", border: "1px solid hsl(260 15% 18%)" }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sort control — only for TOURNAMENT tab */}
      {!isWalletMode && (
        <div className="px-4 pt-2 pb-0 flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
          <span className="text-[10px] font-display font-bold flex-shrink-0" style={{ color: "hsl(250 10% 45%)" }}>SORT BY</span>
          {sortOptions.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setSortField(key)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full font-display text-[10px] tracking-wider whitespace-nowrap flex-shrink-0 transition-all"
              style={sortField === key
                ? { background: "hsl(270 100% 65% / 0.2)", color: "hsl(270 100% 75%)", border: "1px solid hsl(270 100% 65% / 0.5)" }
                : { background: "hsl(255 20% 13%)", color: "hsl(250 10% 55%)", border: "1px solid hsl(260 15% 18%)" }
              }
            >
              <Icon className="w-3 h-3" /> {label}
            </button>
          ))}
        </div>
      )}

      {/* Subtitle */}
      {isWalletMode && (
        <div className="px-4 pt-2 pb-0 flex items-center gap-1.5">
          <TrendingUp className="w-3 h-3" style={{ color: "hsl(270 100% 65%)" }} />
          <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
            {periodLabel[tab as Period]} ranking — current wallet balance ke hisab se
          </p>
        </div>
      )}

      {/* Owner / Admin controls */}
      {(isOwner || isAdmin) && !isWalletMode && entries.length > 0 && (
        <div className="mx-4 mt-2 rounded-xl px-3 py-2 flex items-center gap-2" style={{ background: "hsl(270 100% 65% / 0.08)", border: "1px solid hsl(270 100% 65% / 0.25)" }}>
          <Shield className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "hsl(270 100% 65%)" }} />
          <p className="text-[10px] font-body flex-1" style={{ color: "hsl(270 100% 80%)" }}>
            {isOwner ? "Owner" : "Admin"} view — {entries.length} players ranked. Tournament results Owner Panel se manage karo.
          </p>
        </div>
      )}

      <div className="screen-content">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-2">
            <Trophy className="w-12 h-12" style={{ color: "hsl(250 10% 40%)" }} />
            <p className="font-display text-sm" style={{ color: "hsl(250 10% 55%)" }}>
              {isWalletMode ? "Abhi koi player nahi hai" : "No tournament entries yet"}
            </p>
          </div>
        ) : (
          <>
            <Podium top3={top3 as any} getLabel={getSub} getValue={getValue} />

            <div className="px-4 pt-2 pb-4 space-y-2">
              {rest.map((entry: any, i) => (
                <div key={entry.id} className="glass-card p-3 flex items-center gap-3">
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center font-display text-xs font-bold flex-shrink-0"
                    style={{ background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 65%)" }}
                  >
                    #{i + 4}
                  </div>
                  <Avatar name={entry.display_name || "P"} photo={entry.photo_url} size="w-8 h-8" />
                  <div className="flex-1 min-w-0">
                    <p className="font-display text-xs font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>{entry.display_name || "Player"}</p>
                    <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>{getSub(entry)}</p>
                  </div>
                  {isWalletMode ? (
                    <div className="flex items-center gap-0.5 flex-shrink-0">
                      <IndianRupee className="w-3 h-3" style={{ color: "hsl(270 100% 65%)" }} />
                      <p className="font-display text-sm font-bold" style={{ color: "hsl(270 100% 65%)" }}>
                        {(entry.balance || 0).toLocaleString("en-IN")}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-end flex-shrink-0">
                      <p className="font-display text-sm font-bold" style={{ color: "hsl(270 100% 65%)" }}>
                        {sortField === "total_kills" ? `${(entry as any).total_kills}K` :
                         sortField === "total_wins" ? `${(entry as any).total_wins}W` :
                         sortField === "matches_played" ? `${(entry as any).matches_played}M` :
                         `${entry.total_points}pt`}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Leaderboard;
