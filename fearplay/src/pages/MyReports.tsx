import { useEffect, useState } from "react";
  import { Link } from "react-router-dom";
  import { useAuth } from "@/contexts/AuthContext";
  import { supabase } from "@/lib/supabase";
  import TopBar from "@/components/TopBar";
  import { ChevronLeft, AlertTriangle, CheckCircle2, Clock, XCircle, Image as ImageIcon } from "lucide-react";

  interface Report {
    id: string;
    tournament_id: string | null;
    reported_user_id: string | null;
    reason: string;
    description: string | null;
    status: "pending" | "reviewing" | "resolved" | "rejected";
    resolution_note: string | null;
    screenshot_url: string | null;
    created_at: string;
  }

  const STATUS_META: Record<string, { color: string; label: string; icon: any }> = {
    pending:   { color: "hsl(45 90% 55%)",  label: "Pending",   icon: Clock },
    reviewing: { color: "hsl(210 90% 60%)", label: "Reviewing", icon: AlertTriangle },
    resolved:  { color: "hsl(140 70% 50%)", label: "Resolved",  icon: CheckCircle2 },
    rejected:  { color: "hsl(0 80% 60%)",   label: "Rejected",  icon: XCircle },
  };

  export default function MyReports() {
    const { user } = useAuth();
    const [reports, setReports] = useState<Report[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
      if (!user) return;
      let cancel = false;
      (async () => {
        const { data } = await supabase
          .from("reports")
          .select("*")
          .eq("reporter_id", user.id)
          .order("created_at", { ascending: false });
        if (!cancel) {
          setReports((data as Report[]) || []);
          setLoading(false);
        }
      })();
      return () => { cancel = true; };
    }, [user]);

    return (
      <div className="app-screen pb-20" style={{ background: "hsl(250 25% 8%)" }}>
        <TopBar />
        <div className="px-3 pt-3">
          <Link to="/profile" className="inline-flex items-center gap-1 text-xs font-display"
            style={{ color: "hsl(250 10% 65%)" }}>
            <ChevronLeft className="w-4 h-4" /> Back
          </Link>
          <h1 className="font-display text-2xl mt-2 mb-4" style={{ color: "hsl(0 0% 95%)" }}>MY REPORTS</h1>

          {loading && <p className="text-xs" style={{ color: "hsl(250 10% 55%)" }}>Loading...</p>}

          {!loading && reports.length === 0 && (
            <div className="rounded-2xl p-6 text-center" style={{ background: "hsl(250 25% 12%)" }}>
              <AlertTriangle className="w-10 h-10 mx-auto mb-2" style={{ color: "hsl(250 10% 45%)" }} />
              <p className="font-display text-sm" style={{ color: "hsl(0 0% 95%)" }}>Koi report nahi</p>
              <p className="text-xs mt-1 font-body" style={{ color: "hsl(250 10% 55%)" }}>
                Cheating dikhe to tournament page se report karein
              </p>
            </div>
          )}

          <div className="space-y-2">
            {reports.map(r => {
              const meta = STATUS_META[r.status] || STATUS_META.pending;
              const Icon = meta.icon;
              return (
                <div key={r.id} className="rounded-2xl p-3" style={{ background: "hsl(250 25% 12%)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-display text-xs uppercase tracking-wider" style={{ color: "hsl(0 0% 95%)" }}>
                        {r.reason}
                      </p>
                      {r.description && (
                        <p className="text-xs mt-1 font-body" style={{ color: "hsl(250 10% 70%)" }}>
                          {r.description}
                        </p>
                      )}
                      <p className="text-[10px] mt-2 font-body" style={{ color: "hsl(250 10% 50%)" }}>
                        {new Date(r.created_at).toLocaleString("en-IN")}
                      </p>
                      {r.resolution_note && (
                        <div className="mt-2 rounded-lg px-2 py-1.5 text-xs"
                          style={{ background: "hsl(250 25% 16%)", color: "hsl(250 10% 80%)" }}>
                          <span className="font-display text-[10px]" style={{ color: meta.color }}>ADMIN: </span>
                          {r.resolution_note}
                        </div>
                      )}
                      {r.screenshot_url && (
                        <a href={r.screenshot_url} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-1 mt-2 text-xs font-display"
                          style={{ color: "hsl(270 100% 75%)" }}>
                          <ImageIcon className="w-3 h-3" /> View Screenshot
                        </a>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-display tracking-wider"
                      style={{ background: meta.color + "22", color: meta.color }}>
                      <Icon className="w-3 h-3" /> {meta.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }
  