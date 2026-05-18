import { useState } from "react";
  import { openRazorpayCheckout } from "@/lib/razorpay";
  import { useAuth } from "@/contexts/AuthContext";
  import { Loader2, Zap } from "lucide-react";

  interface Props {
    amount: number;
    onComplete?: () => void;
    className?: string;
  }

  /**
   * Drop-in instant deposit button. Replaces the manual UTR flow for
   * users who want fast confirmation.
   *
   * Backend webhook (`razorpay-webhook` Edge Function) actually credits the
   * wallet — this button just opens checkout.
   */
  export default function RazorpayDepositButton({ amount, onComplete, className }: Props) {
    const { user } = useAuth();
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const enabled = !!user && amount >= 10 && !loading;

    const onClick = async () => {
      if (!user) return;
      setErr(null);
      setLoading(true);
      await openRazorpayCheckout({
        amount,
        userId: user.id,
        userName: user.display_name || user.email,
        userEmail: user.email,
        onSuccess: () => {
          setLoading(false);
          onComplete?.();
        },
        onFailure: (e) => {
          setLoading(false);
          setErr(e);
        },
      });
    };

    return (
      <div className={className}>
        <button
          type="button"
          disabled={!enabled}
          onClick={onClick}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-display text-xs disabled:opacity-50"
          style={{ background: "linear-gradient(135deg, hsl(270 100% 65%), hsl(280 100% 55%))", color: "white" }}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
          {loading ? "OPENING..." : `INSTANT PAY ₹${amount}`}
        </button>
        {err && <p className="mt-2 text-xs" style={{ color: "hsl(0 80% 65%)" }}>{err}</p>}
      </div>
    );
  }
  