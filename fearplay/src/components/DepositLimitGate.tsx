import { useEffect, useState, type ReactNode } from "react";
  import { useAuth } from "@/contexts/AuthContext";
  import { getActiveSelfExclusion, getDepositLimits, getDepositTotalsToday } from "@/lib/responsibleGaming";
  import { ShieldAlert, Clock } from "lucide-react";

  interface Props {
    amount: number;
    children: (allowed: boolean) => ReactNode;
  }

  /**
   * Wrap deposit/join button. Disables it (and shows reason) if:
   *   - user is in self-exclusion period
   *   - amount + today's totals > daily cap
   */
  export default function DepositLimitGate({ amount, children }: Props) {
    const { user } = useAuth();
    const [block, setBlock] = useState<string | null>(null);
    const [checked, setChecked] = useState(false);

    useEffect(() => {
      let cancelled = false;
      if (!user) return;
      (async () => {
        try {
          const [excl, limits, todays] = await Promise.all([
            getActiveSelfExclusion(user.id),
            getDepositLimits(user.id),
            getDepositTotalsToday(user.id),
          ]);
          if (cancelled) return;
          if (excl) {
            setBlock(`Self-exclusion active until ${new Date(excl.ends_at).toLocaleDateString()}`);
            return;
          }
          if (limits?.daily_cap && todays + amount > limits.daily_cap) {
            setBlock(`Aaj ka deposit limit (C${limits.daily_cap} Coins) cross ho raha hai. Limit Profile → Responsible Gaming me badlein.`);
            return;
          }
          setBlock(null);
        } finally {
          if (!cancelled) setChecked(true);
        }
      })();
      return () => { cancelled = true; };
    }, [user, amount]);

    return (
      <>
        {checked && block && (
          <div className="rounded-xl p-3 text-xs font-body flex items-start gap-2 mb-3"
            style={{ background: "hsl(0 60% 12%)", border: "1px solid hsl(0 80% 35%)", color: "hsl(0 80% 85%)" }}>
            {block.includes("exclusion") ? <Clock className="w-4 h-4 mt-0.5 shrink-0" /> : <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{block}</span>
          </div>
        )}
        {children(checked && !block)}
      </>
    );
  }
  