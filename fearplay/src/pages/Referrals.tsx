import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import TopBar from "@/components/TopBar";
import { ChevronLeft, Copy, Check, Gift, Users } from "lucide-react";

interface Referred {
  id: string;
  display_name: string;
  created_at: string;
  rewarded: boolean;
}

export default function Referrals() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [referred, setReferred] = useState<Referred[]>([]);
  const [copied, setCopied] = useState(false);
  /* Bug #14: loading state while fetching referrals */
  const [loading, setLoading] = useState(true);

  const code = useMemo(() => (user?.id ? user.id.slice(0, 8).toUpperCase() : ""), [user]);
  const link = useMemo(() => `${window.location.origin}/login?ref=${code}`, [code]);

  /* Bug #12: auth guard — redirect unauthenticated users */
  useEffect(() => {
    if (!user) navigate("/login");
  }, [user, navigate]);

  useEffect(() => {
    if (!user) return;
    let cancel = false;
    setLoading(true);
    (async () => {
      const { data } = await supabase
        .from("referrals")
        .select("id, referred_user_id, rewarded, created_at, profiles:referred_user_id(display_name)")
        .eq("referrer_id", user.id)
        .order("created_at", { ascending: false });
      if (cancel) return;
      const flat: Referred[] = (data as any[] || []).map(r => ({
        id: r.id,
        display_name: r.profiles?.display_name || "Unknown",
        created_at: r.created_at,
        rewarded: !!r.rewarded,
      }));
      setReferred(flat);
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [user]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* noop */ }
  };

  const totalRewards = referred.filter(r => r.rewarded).length * 50;

  /* Bug #12 (safe return after all hooks) */
  if (!user) return null;

  return (
    <div className="app-screen pb-20" style={{ background: "hsl(250 25% 8%)" }}>
      <TopBar />
      <div className="px-3 pt-3">
        <Link to="/profile" className="inline-flex items-center gap-1 text-xs font-display"
          style={{ color: "hsl(250 10% 65%)" }}>
          <ChevronLeft className="w-4 h-4" /> Back
        </Link>
        <h1 className="font-display text-2xl mt-2 mb-4" style={{ color: "hsl(0 0% 95%)" }}>REFER & EARN</h1>

        <div className="rounded-2xl p-4 mb-3"
          style={{ background: "linear-gradient(135deg, hsl(270 50% 18%), hsl(290 50% 14%))" }}>
          <div className="flex items-center gap-2 mb-2">
            <Gift className="w-4 h-4" style={{ color: "hsl(280 100% 75%)" }} />
            <p className="font-display text-xs uppercase tracking-wider" style={{ color: "hsl(280 100% 75%)" }}>
              Reward
            </p>
          </div>
          <p className="font-display text-sm" style={{ color: "hsl(0 0% 95%)" }}>
            Har dost jo first deposit kare → tumhe C50 Coins milega
          </p>
        </div>

        <div className="rounded-2xl p-4 mb-3" style={{ background: "hsl(250 25% 12%)" }}>
          <p className="font-display text-[10px] uppercase tracking-wider mb-2" style={{ color: "hsl(250 10% 55%)" }}>
            Tumhara code
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 font-mono text-sm px-3 py-2 rounded-lg"
              style={{ background: "hsl(250 25% 16%)", color: "hsl(0 0% 95%)" }}>
              {code || "—"}
            </code>
            <button onClick={copy}
              className="px-3 py-2 rounded-lg font-display text-xs flex items-center gap-1"
              style={{ background: "hsl(270 100% 65%)", color: "white" }}>
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copied ? "COPIED" : "COPY"}
            </button>
          </div>
          <p className="text-[10px] mt-2 font-body break-all" style={{ color: "hsl(250 10% 55%)" }}>{link}</p>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="rounded-2xl p-3" style={{ background: "hsl(250 25% 12%)" }}>
            <Users className="w-4 h-4 mb-1" style={{ color: "hsl(280 100% 75%)" }} />
            <p className="font-display text-xl" style={{ color: "hsl(0 0% 95%)" }}>{referred.length}</p>
            <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>Joined</p>
          </div>
          <div className="rounded-2xl p-3" style={{ background: "hsl(250 25% 12%)" }}>
            <Gift className="w-4 h-4 mb-1" style={{ color: "hsl(140 70% 65%)" }} />
            <p className="font-display text-xl" style={{ color: "hsl(0 0% 95%)" }}>C{totalRewards}</p>
            <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>Earned</p>
          </div>
        </div>

        <h2 className="font-display text-xs uppercase tracking-wider mb-2" style={{ color: "hsl(250 10% 55%)" }}>
          Referrals
        </h2>

        {/* Bug #14: loading state */}
        {loading ? (
          <div className="flex justify-center py-8">
            <div className="w-5 h-5 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
          </div>
        ) : referred.length === 0 ? (
          <p className="text-xs font-body" style={{ color: "hsl(250 10% 55%)" }}>
            Abhi tak koi join nahi hua. Dosto ko link bhejo!
          </p>
        ) : (
          <div className="space-y-1">
            {referred.map(r => (
              <div key={r.id} className="rounded-xl px-3 py-2 flex items-center justify-between"
                style={{ background: "hsl(250 25% 12%)" }}>
                <div>
                  <p className="font-display text-xs" style={{ color: "hsl(0 0% 95%)" }}>{r.display_name}</p>
                  <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
                    {new Date(r.created_at).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <span className="text-[10px] font-display px-2 py-0.5 rounded"
                  style={{
                    background: r.rewarded ? "hsl(140 70% 25%)" : "hsl(45 80% 22%)",
                    color: r.rewarded ? "hsl(140 70% 80%)" : "hsl(45 90% 80%)",
                  }}>
                  {r.rewarded ? "✓ C50 COINS EARNED" : "PENDING DEPOSIT"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
