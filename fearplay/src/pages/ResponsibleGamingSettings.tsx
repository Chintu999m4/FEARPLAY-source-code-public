import { useEffect, useState } from "react";
  import { Link } from "react-router-dom";
  import { useAuth } from "@/contexts/AuthContext";
  import { getActiveSelfExclusion, getDepositLimits, selfExclude, setDepositLimits } from "@/lib/responsibleGaming";
  import TopBar from "@/components/TopBar";
  import { ChevronLeft, ShieldCheck, Clock, Save } from "lucide-react";
  import { toast } from "sonner";

  export default function ResponsibleGamingSettings() {
    const { user } = useAuth();
    const [daily, setDaily] = useState("");
    const [weekly, setWeekly] = useState("");
    const [monthly, setMonthly] = useState("");
    const [loading, setLoading] = useState(true);
    const [excludedUntil, setExcludedUntil] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
      if (!user) return;
      let cancel = false;
      (async () => {
        const [lim, excl] = await Promise.all([
          getDepositLimits(user.id),
          getActiveSelfExclusion(user.id),
        ]);
        if (cancel) return;
        if (lim) {
          setDaily(lim.daily_cap?.toString() || "");
          setWeekly(lim.weekly_cap?.toString() || "");
          setMonthly(lim.monthly_cap?.toString() || "");
        }
        setExcludedUntil(excl?.ends_at || null);
        setLoading(false);
      })();
      return () => { cancel = true; };
    }, [user]);

    const save = async () => {
      if (!user) return;
      setSaving(true);
      const { error } = await setDepositLimits(user.id, {
        daily_cap:   daily ? Number(daily) : null,
        weekly_cap:  weekly ? Number(weekly) : null,
        monthly_cap: monthly ? Number(monthly) : null,
      });
      setSaving(false);
      if (error) toast.error(error.message);
      else toast.success("Limits save ho gayi");
    };

    const exclude = async (days: number) => {
      if (!user) return;
      if (!confirm(`Pakka? Tum ${days} din ke liye app block ho jaaoge.`)) return;
      const { error } = await selfExclude(user.id, days, "user requested");
      if (error) toast.error(error.message);
      else {
        toast.success("Self-exclusion lagu ho gaya");
        setExcludedUntil(new Date(Date.now() + days * 24 * 3600 * 1000).toISOString());
      }
    };

    if (loading) return <div className="app-screen px-3 pt-6 text-xs" style={{ background: "hsl(250 25% 8%)", color: "hsl(0 0% 80%)" }}>Loading...</div>;

    return (
      <div className="app-screen pb-20" style={{ background: "hsl(250 25% 8%)" }}>
        <TopBar />
        <div className="px-3 pt-3">
          <Link to="/profile" className="inline-flex items-center gap-1 text-xs font-display"
            style={{ color: "hsl(250 10% 65%)" }}>
            <ChevronLeft className="w-4 h-4" /> Back
          </Link>
          <h1 className="font-display text-2xl mt-2 mb-1" style={{ color: "hsl(0 0% 95%)" }}>RESPONSIBLE GAMING</h1>
          <p className="text-xs font-body mb-4" style={{ color: "hsl(250 10% 55%)" }}>
            Apne kharche par control rakho. Limits server-side enforce hote hain.
          </p>

          {excludedUntil && (
            <div className="rounded-2xl p-3 mb-4 flex gap-2"
              style={{ background: "hsl(0 60% 14%)", border: "1px solid hsl(0 80% 40%)" }}>
              <Clock className="w-4 h-4 mt-0.5 shrink-0" style={{ color: "hsl(0 80% 75%)" }} />
              <div>
                <p className="font-display text-xs" style={{ color: "hsl(0 80% 85%)" }}>Self-exclusion active</p>
                <p className="text-[10px] mt-0.5 font-body" style={{ color: "hsl(0 60% 75%)" }}>
                  Ends: {new Date(excludedUntil).toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl p-4 mb-3" style={{ background: "hsl(250 25% 12%)" }}>
            <h3 className="font-display text-xs uppercase tracking-wider mb-3" style={{ color: "hsl(250 10% 55%)" }}>
              Deposit Limits (Coins)
            </h3>
            {[
              { label: "Daily", v: daily, set: setDaily },
              { label: "Weekly", v: weekly, set: setWeekly },
              { label: "Monthly", v: monthly, set: setMonthly },
            ].map(row => (
              <div key={row.label} className="flex items-center justify-between gap-3 mb-2">
                <label className="text-xs font-display" style={{ color: "hsl(0 0% 90%)" }}>{row.label}</label>
                <input
                  type="number"
                  min="0"
                  placeholder="No limit"
                  value={row.v}
                  onChange={e => row.set(e.target.value)}
                  className="w-28 px-3 py-2 rounded-lg text-xs text-right"
                  style={{ background: "hsl(250 25% 16%)", color: "hsl(0 0% 95%)", border: "1px solid hsl(250 25% 22%)" }}
                />
              </div>
            ))}
            <button disabled={saving} onClick={save}
              className="w-full mt-3 flex items-center justify-center gap-2 py-2.5 rounded-xl font-display text-xs disabled:opacity-50"
              style={{ background: "hsl(270 100% 65%)", color: "white" }}>
              <Save className="w-3.5 h-3.5" /> {saving ? "SAVING..." : "SAVE LIMITS"}
            </button>
          </div>

          <div className="rounded-2xl p-4" style={{ background: "hsl(250 25% 12%)" }}>
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-4 h-4" style={{ color: "hsl(0 80% 70%)" }} />
              <h3 className="font-display text-xs uppercase tracking-wider" style={{ color: "hsl(0 80% 70%)" }}>
                Self-Exclusion
              </h3>
            </div>
            <p className="text-xs font-body mb-3" style={{ color: "hsl(250 10% 65%)" }}>
              Khud ko app se temporarily block karo. Is duration me login bhi nahi hoga.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[7, 30, 180].map(d => (
                <button key={d} onClick={() => exclude(d)}
                  className="py-2.5 rounded-xl font-display text-xs"
                  style={{ background: "hsl(0 60% 18%)", color: "hsl(0 80% 85%)" }}>
                  {d}d
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
  