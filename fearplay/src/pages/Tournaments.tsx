import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Trophy } from "lucide-react";
import { tournamentApi, type Tournament } from "@/lib/api";
import { TournamentCard } from "./Index";
import { useAuth } from "@/contexts/AuthContext";

const statusOrder: Record<string, number> = { live: 0, upcoming: 1, completed: 2, cancelled: 3 };

const getTournamentStatus = (t: Tournament): Tournament["status"] => {
  const start = new Date(t.scheduled_at).getTime();
  if (!Number.isFinite(start)) return t.status;
  const now = Date.now();
  const durationMs = 15 * 60 * 1000; // completed = start_time + 15 min
  if (t.status === "completed") return "completed";
  if (t.status === "cancelled") return "cancelled";
  if (t.status === "live") return start + durationMs <= now ? "completed" : "live";
  return start > now ? "upcoming" : start + durationMs <= now ? "completed" : "live";
};

const Tournaments = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [filter, setFilter] = useState<"all" | "free" | "upcoming" | "live" | "completed">("all");
  const [all, setAll] = useState<Tournament[]>([]);
  const [joinedIds, setJoinedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const tournamentsPromise = tournamentApi.list();
    const myRegsPromise = user
      ? tournamentApi.myRegistrations().catch(() => ({ registrations: [] as { tournament_id: string }[] }))
      : Promise.resolve({ registrations: [] as { tournament_id: string }[] });
    Promise.all([tournamentsPromise, myRegsPromise])
      .then(([res, regsRes]) => {
        if (cancelled) return;
        const withComputedStatus = (res.tournaments || []).map(t => ({ ...t, status: getTournamentStatus(t) }));
        setAll(withComputedStatus);
        setJoinedIds(new Set((regsRes.registrations || []).map(r => r.tournament_id)));
      })
      .catch(() => { /* silent — show empty list on error */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id]);

  const filtered = filter === "all"
    ? all.filter(t => t.status !== "completed" && t.status !== "cancelled")
    : filter === "free"
    ? all.filter(t => t.entry_fee === 0 && t.status !== "completed" && t.status !== "cancelled")
    : all.filter(t => t.status === filter);
  const sorted = [...filtered].sort((a, b) => {
    const statusDiff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
    if (statusDiff !== 0) return statusDiff;
    return new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
  });

  return (
    <div className="app-screen">
      <header
        className="flex items-center gap-3 px-4 py-3 glass border-b sticky top-0 z-40"
        style={{ borderColor: "hsl(260 15% 18% / 0.3)" }}
      >
        <button
          onClick={() => navigate(-1)}
          className="w-8 h-8 rounded-full flex items-center justify-center"
          style={{ background: "hsl(255 15% 15%)" }}
        >
          <ArrowLeft className="w-4 h-4" style={{ color: "hsl(0 0% 95%)" }} />
        </button>
        <h1 className="font-display text-sm font-bold tracking-wider" style={{ color: "hsl(0 0% 95%)" }}>
          ALL TOURNAMENTS
        </h1>
      </header>

      <div className="px-4 py-3 flex gap-2 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        {(["all", "free", "live", "upcoming", "completed"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className="px-4 py-1.5 rounded-full font-display text-xs tracking-wider whitespace-nowrap transition-all flex-shrink-0"
            style={filter === f
              ? f === "free"
                ? { background: "hsl(120 80% 38%)", color: "white", boxShadow: "0 0 10px hsl(120 80% 38% / 0.5)" }
                : { background: "hsl(270 100% 65%)", color: "white", boxShadow: "0 0 10px hsl(270 100% 65% / 0.4)" }
              : f === "free"
                ? { background: "hsl(120 80% 38% / 0.12)", color: "hsl(120 70% 55%)", border: "1px solid hsl(120 70% 40% / 0.4)" }
                : { background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }
            }
          >
            {f === "live" ? "🔴 LIVE" : f === "free" ? "🆓 FREE" : f.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="screen-content px-4 space-y-3 pb-4">
        {loading ? (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
          </div>
        ) : sorted.length === 0 ? (
          <div className="text-center py-20 space-y-2">
            <Trophy className="w-10 h-10 mx-auto" style={{ color: "hsl(250 10% 30%)" }} />
            <p className="font-display text-sm" style={{ color: "hsl(250 10% 55%)" }}>
              {filter === "live" ? "Abhi koi live tournament nahi" : filter === "completed" ? "Koi completed tournament nahi" : "Koi tournament nahi mila"}
            </p>
          </div>
        ) : (
          sorted.map(t => (
            <TournamentCard
              key={t.id}
              t={t}
              isJoined={joinedIds.has(t.id)}
              onClick={() => navigate(`/tournament/${t.id}`)}
            />
          ))
        )}
      </div>
    </div>
  );
};

export default Tournaments;
