import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, ArrowDownLeft, Clock, Coins, Trophy, Filter, ChevronDown, Gift, Zap, RotateCcw, Settings } from "lucide-react";
import { fmtC } from "@/lib/coins";
import { CoinAmt, CoinAmtSigned } from "@/components/CoinIcon";
import { useAuth } from "@/contexts/AuthContext";
import TopBar from "@/components/TopBar";
import { walletApi, type Transaction } from "@/lib/api";

type FilterKind = "all" | "deposit" | "withdraw" | "prize" | "refund" | "tournament" | "bonus";

const txIcon = (type: string) => {
  if (type === "deposit" || type === "credit") return <ArrowDownLeft className="w-4 h-4" style={{ color: "hsl(120 60% 60%)" }} />;
  if (type === "prize") return <Trophy className="w-4 h-4" style={{ color: "hsl(40 100% 65%)" }} />;
  if (type === "refund" || type === "withdrawal_refund") return <RotateCcw className="w-4 h-4" style={{ color: "hsl(40 100% 65%)" }} />;
  if (type.includes("withdraw") || type === "debit") return <ArrowUpRight className="w-4 h-4" style={{ color: "hsl(0 80% 70%)" }} />;
  if (type === "tournament_entry" || type === "join_fee") return <Trophy className="w-4 h-4" style={{ color: "hsl(270 100% 65%)" }} />;
  if (type === "signup_bonus" || type === "kyc_bonus" || type === "game_id_bonus") return <Gift className="w-4 h-4" style={{ color: "hsl(40 100% 65%)" }} />;
  if (type === "per_kill_reward") return <Zap className="w-4 h-4" style={{ color: "hsl(60 100% 65%)" }} />;
  if (type === "admin_adjustment") return <Settings className="w-4 h-4" style={{ color: "hsl(200 100% 65%)" }} />;
  return <Coins className="w-4 h-4" style={{ color: "hsl(250 10% 55%)" }} />;
};

const txColor = (type: string) => {
  if (type === "deposit" || type === "credit") return "hsl(120 60% 60%)";
  if (type === "prize" || type === "refund" || type === "withdrawal_refund") return "hsl(40 100% 65%)";
  if (type.includes("withdraw") || type === "debit") return "hsl(0 80% 70%)";
  if (type === "tournament_entry" || type === "join_fee") return "hsl(0 80% 70%)";
  if (type === "signup_bonus" || type === "kyc_bonus" || type === "game_id_bonus") return "hsl(40 100% 65%)";
  if (type === "per_kill_reward") return "hsl(60 100% 65%)";
  if (type === "admin_adjustment") return "hsl(200 100% 65%)";
  return "hsl(0 0% 90%)";
};

const txSign = (type: string) => {
  const credits = ["deposit", "credit", "prize", "refund", "withdrawal_refund",
    "signup_bonus", "kyc_bonus", "game_id_bonus", "per_kill_reward", "admin_adjustment"];
  return credits.includes(type) ? "+" : "−";
};

const txLabel = (type: string): string => {
  const labels: Record<string, string> = {
    deposit: "Deposit",
    withdrawal: "Withdrawal",
    withdrawal_pending: "Withdrawal (Pending)",
    tournament_entry: "Tournament Entry",
    prize: "Prize Won",
    refund: "Refund",
    withdrawal_refund: "Withdrawal Refund",
    signup_bonus: "Welcome Bonus",
    kyc_bonus: "KYC Verified Bonus",
    game_id_bonus: "Game ID Bonus",
    per_kill_reward: "Per Kill Reward",
    admin_adjustment: "Admin Adjustment",
    join_fee: "Tournament Entry",
    credit: "Credit",
    debit: "Debit",
  };
  return labels[type] || type;
};

const isDeposit    = (type: string) => type === "deposit" || type === "credit";
const isWithdraw   = (type: string) => type.includes("withdraw") || type === "debit";
const isTournament = (type: string) => type === "tournament_entry" || type === "join_fee";
const isRefund     = (type: string) => type === "refund" || type === "withdrawal_refund";
const isPrize      = (type: string) => type === "prize";
const isBonus      = (type: string) => ["signup_bonus", "kyc_bonus", "game_id_bonus", "per_kill_reward", "admin_adjustment"].includes(type);

const matchFilter = (type: string, f: FilterKind): boolean => {
  if (f === "all")        return true;
  if (f === "deposit")    return isDeposit(type);
  if (f === "withdraw")   return isWithdraw(type);
  if (f === "prize")      return isPrize(type);
  if (f === "refund")     return isRefund(type);
  if (f === "tournament") return isTournament(type);
  if (f === "bonus")      return isBonus(type);
  return true;
};

const PAGE_SIZE = 50;

const WalletHistory = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKind>("all");
  const [error, setError] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  /* Bug fix #1 & #2: Auth guard via useEffect — NOT an early return before hooks */
  useEffect(() => {
    if (!user) navigate("/login");
  }, [user, navigate]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    walletApi.get()
      .then(res => { if (!cancelled) { setTransactions(res.transactions || []); setError(""); } })
      .catch(e => { if (!cancelled) setError((e as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user]);

  /* Correct totals — split by category */
  const totals = useMemo(() => {
    let dep = 0, wd = 0, refund = 0, prize = 0, tour = 0, bonus = 0;
    for (const tx of transactions) {
      if (isDeposit(tx.type))      dep    += tx.amount;
      else if (isWithdraw(tx.type)) wd    += tx.amount;
      else if (isRefund(tx.type))   refund += tx.amount;
      else if (isPrize(tx.type))    prize  += tx.amount;
      else if (isTournament(tx.type)) tour += tx.amount;
      else if (isBonus(tx.type))    bonus  += tx.amount;
    }
    return { dep, wd, refund, prize, tour, bonus };
  }, [transactions]);

  const filtered = useMemo(
    () => transactions.filter(tx => matchFilter(tx.type, filter)),
    [transactions, filter]
  );

  /* Bug fix #4: Pagination — load more instead of dumping all */
  const visible = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  /* Safe early return — ALL hooks are above this */
  if (!user) return null;

  return (
    <div className="app-screen pb-24" style={{ background: "hsl(250 25% 8%)" }}>
      <TopBar />
      <div className="px-4 pt-3">
        <button
          onClick={() => navigate("/wallet")}
          className="flex items-center gap-1.5 text-xs font-display font-bold mb-3"
          style={{ color: "hsl(270 100% 75%)" }}
        >
          <ArrowLeft className="w-4 h-4" /> WALLET
        </button>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h1 className="font-display text-lg font-bold" style={{ color: "hsl(0 0% 95%)" }}>
              FULL HISTORY
            </h1>
            <p className="text-[11px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
              Saare transactions ({transactions.length})
            </p>
          </div>
          <Clock className="w-6 h-6" style={{ color: "hsl(270 100% 65%)" }} />
        </div>

        {/* Totals summary */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          <div className="glass-card p-2.5 text-center">
            <div className="flex justify-center" style={{ color: "hsl(120 60% 60%)" }}>
              <CoinAmt n={totals.dep} size={13} />
            </div>
            <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>DEPOSITS</p>
          </div>
          <div className="glass-card p-2.5 text-center">
            <div className="flex justify-center" style={{ color: "hsl(0 80% 70%)" }}>
              <CoinAmt n={totals.wd} size={13} />
            </div>
            <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>WITHDRAWALS</p>
          </div>
          <div className="glass-card p-2.5 text-center">
            <div className="flex justify-center" style={{ color: "hsl(40 100% 65%)" }}>
              <CoinAmt n={totals.prize} size={13} />
            </div>
            <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>PRIZES</p>
          </div>
          <div className="glass-card p-2.5 text-center">
            <div className="flex justify-center" style={{ color: "hsl(40 100% 65%)" }}>
              <CoinAmt n={totals.refund} size={13} />
            </div>
            <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>REFUNDS</p>
          </div>
          <div className="glass-card p-2.5 text-center">
            <div className="flex justify-center" style={{ color: "hsl(270 100% 70%)" }}>
              <CoinAmt n={totals.tour} size={13} />
            </div>
            <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>TOUR FEES</p>
          </div>
          <div className="glass-card p-2.5 text-center">
            <div className="flex justify-center" style={{ color: "hsl(40 100% 70%)" }}>
              <CoinAmt n={totals.bonus} size={13} />
            </div>
            <p className="text-[9px] font-body mt-0.5" style={{ color: "hsl(250 10% 55%)" }}>BONUSES</p>
          </div>
        </div>

        {/* Filters — horizontally scrollable, no overflow cut */}
        <div className="flex items-center gap-2 mb-3 pb-1" style={{ overflowX: "auto", WebkitOverflowScrolling: "touch", scrollbarWidth: "none" }}>
          <Filter className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "hsl(250 10% 55%)" }} />
          {([
            { key: "all",        label: "ALL" },
            { key: "deposit",    label: "DEPOSITS" },
            { key: "withdraw",   label: "WITHDRAWALS" },
            { key: "prize",      label: "PRIZES" },
            { key: "refund",     label: "REFUNDS" },
            { key: "tournament", label: "TOUR FEES" },
            { key: "bonus",      label: "BONUSES" },
          ] as const).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => { setFilter(key); setVisibleCount(PAGE_SIZE); }}
              className="px-3 py-1.5 rounded-full font-display text-[10px] tracking-wider whitespace-nowrap flex-shrink-0 transition-all"
              style={filter === key
                ? { background: "hsl(270 100% 65%)", color: "white" }
                : { background: "hsl(255 15% 14%)", color: "hsl(250 10% 70%)", border: "1px solid hsl(260 15% 20%)" }
              }
            >
              {label}
            </button>
          ))}
        </div>

        {/* List */}
        {loading ? (
          <div className="flex justify-center py-8">
            <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
          </div>
        ) : error ? (
          <div className="glass-card p-4 text-center">
            <p className="text-xs font-body" style={{ color: "hsl(0 80% 70%)" }}>{error}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass-card p-6 text-center">
            <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" style={{ color: "hsl(250 10% 55%)" }} />
            <p className="text-xs font-body" style={{ color: "hsl(250 10% 55%)" }}>
              Is filter ke liye koi transaction nahi
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visible.map(tx => (
              <div key={tx.id} className="glass-card p-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: "hsl(255 15% 14%)" }}>
                  {txIcon(tx.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-display font-bold truncate" style={{ color: "hsl(0 0% 95%)" }}>
                    {tx.description || txLabel(tx.type)}
                  </p>
                  <p className="text-[9px] font-body" style={{ color: "hsl(250 10% 55%)" }}>
                    {new Date(tx.created_at).toLocaleString("en-IN", {
                      day: "numeric", month: "short", year: "numeric",
                      hour: "2-digit", minute: "2-digit",
                    })}
                  </p>
                </div>
                <span className="font-display text-sm font-bold flex-shrink-0" style={{ color: txColor(tx.type) }}>
                  <CoinAmtSigned n={tx.amount} sign={txSign(tx.type) as "+" | "−"} />
                </span>
              </div>
            ))}

            {/* Bug fix #4: Load more button */}
            {hasMore && (
              <button
                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                className="w-full py-3 rounded-xl font-display text-[10px] tracking-wider flex items-center justify-center gap-2"
                style={{ background: "hsl(255 15% 14%)", color: "hsl(270 100% 75%)", border: "1px solid hsl(270 100% 65% / 0.25)" }}
              >
                <ChevronDown className="w-3.5 h-3.5" />
                LOAD MORE ({filtered.length - visibleCount} baki)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default WalletHistory;
