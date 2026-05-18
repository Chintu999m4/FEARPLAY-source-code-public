import { useEffect, useState } from "react";
import { Gift, X, Shield, Gamepad2, ChevronRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { CoinAmt } from "@/components/CoinIcon";

interface RewardPopupProps {
  amount: number;
  title: string;
  subtitle: string;
  onClose: () => void;
}

const RewardPopup = ({ amount, title, subtitle, onClose }: RewardPopupProps) => {
  const [visible, setVisible] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 80);
    return () => clearTimeout(t);
  }, []);

  const handleClose = () => {
    setVisible(false);
    setTimeout(onClose, 250);
  };

  const handleGoToProfile = () => {
    handleClose();
    setTimeout(() => navigate("/profile"), 300);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-5"
      style={{ background: "rgba(0,0,0,0.82)", backdropFilter: "blur(8px)" }}
      onClick={handleClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-xs rounded-3xl relative overflow-hidden transition-all duration-250"
        style={{
          background: "linear-gradient(160deg, hsl(270 100% 18% / 0.97), hsl(250 25% 10% / 0.99))",
          border: "1px solid hsl(270 100% 65% / 0.5)",
          boxShadow: "0 0 50px hsl(270 100% 65% / 0.25), 0 24px 64px rgba(0,0,0,0.6)",
          transform: visible ? "scale(1) translateY(0)" : "scale(0.88) translateY(24px)",
          opacity: visible ? 1 : 0,
        }}
      >
        {/* Glow header strip */}
        <div className="h-1 w-full" style={{ background: "linear-gradient(90deg, hsl(270 100% 65%), hsl(40 100% 65%), hsl(120 60% 55%))" }} />

        <div className="p-5 flex flex-col items-center text-center">
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 w-7 h-7 flex items-center justify-center rounded-full"
            style={{ background: "hsl(255 15% 20%)", color: "hsl(250 10% 60%)" }}
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {/* Bonus icon */}
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center mb-3 relative"
            style={{
              background: "linear-gradient(135deg, hsl(270 100% 65% / 0.25), hsl(40 100% 65% / 0.2))",
              border: "2px solid hsl(40 100% 65% / 0.7)",
              boxShadow: "0 0 30px hsl(40 100% 65% / 0.35)",
            }}
          >
            <Gift className="w-9 h-9" style={{ color: "hsl(40 100% 65%)" }} />
          </div>

          <p className="font-display text-xs tracking-widest font-bold mb-1" style={{ color: "hsl(40 100% 65%)" }}>
            🎉 WELCOME BONUS MILA!
          </p>

          <div className="flex items-baseline gap-1 mb-1">
            <span className="font-display text-5xl font-black" style={{ color: "hsl(0 0% 98%)" }}>
              +C{amount}
            </span>
          </div>

          <p className="font-display text-sm font-bold mb-0.5" style={{ color: "hsl(0 0% 92%)" }}>
            {title}
          </p>
          <p className="text-[11px] font-body mb-1" style={{ color: "hsl(250 10% 55%)" }}>
            {subtitle}
          </p>

          <div
            className="px-3 py-1.5 rounded-lg text-[9px] font-display tracking-wider mb-4"
            style={{ background: "hsl(270 100% 65% / 0.15)", color: "hsl(270 100% 75%)" }}
          >
            BONUS BALANCE MEIN ADD HO GAYA ✓
          </div>

          {/* Earn more section */}
          <div className="w-full rounded-2xl overflow-hidden mb-4" style={{ border: "1px solid hsl(260 15% 20%)", background: "hsl(255 20% 10%)" }}>
            <div className="px-4 py-2.5 border-b" style={{ borderColor: "hsl(260 15% 18%)", background: "hsl(255 20% 13%)" }}>
              <p className="font-display text-[11px] font-bold tracking-wider" style={{ color: "hsl(40 100% 65%)" }}>
                💰 AUR PAISA KAMAO — YE KARO:
              </p>
            </div>

            {/* KYC card */}
            <button
              onClick={handleGoToProfile}
              className="w-full flex items-center gap-3 px-4 py-3 text-left active:opacity-80 transition-opacity border-b"
              style={{ borderColor: "hsl(260 15% 18%)" }}
            >
              <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: "hsl(270 100% 65% / 0.15)", border: "1px solid hsl(270 100% 65% / 0.3)" }}>
                <Shield className="w-4.5 h-4.5" style={{ color: "hsl(270 100% 72%)" }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-display text-[11px] font-bold" style={{ color: "hsl(0 0% 95%)" }}>KYC Verify Karo</p>
                <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(250 10% 55%)" }}>
                  Apna naam, UPI ID dalo aur identity verify karo
                </p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <span className="font-display text-sm font-black flex items-center gap-0.5" style={{ color: "hsl(120 60% 60%)" }}>+<CoinAmt n={10} /></span>
                <ChevronRight className="w-3.5 h-3.5" style={{ color: "hsl(250 10% 45%)" }} />
              </div>
            </button>

            {/* Game ID card */}
            <button
              onClick={handleGoToProfile}
              className="w-full flex items-center gap-3 px-4 py-3 text-left active:opacity-80 transition-opacity"
            >
              <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: "hsl(120 60% 45% / 0.15)", border: "1px solid hsl(120 60% 45% / 0.3)" }}>
                <Gamepad2 className="w-4.5 h-4.5" style={{ color: "hsl(120 60% 60%)" }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-display text-[11px] font-bold" style={{ color: "hsl(0 0% 95%)" }}>Game ID Verify Karo</p>
                <p className="text-[10px] font-body leading-relaxed" style={{ color: "hsl(250 10% 55%)" }}>
                  Free Fire UID aur in-game naam dalo — tournaments unlock honge
                </p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <span className="font-display text-sm font-black flex items-center gap-0.5" style={{ color: "hsl(120 60% 60%)" }}>+<CoinAmt n={5} /></span>
                <ChevronRight className="w-3.5 h-3.5" style={{ color: "hsl(250 10% 45%)" }} />
              </div>
            </button>
          </div>

          {/* Total potential */}
          <div className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl mb-4"
            style={{ background: "linear-gradient(90deg, hsl(120 60% 30% / 0.2), hsl(40 100% 40% / 0.15))", border: "1px solid hsl(120 60% 45% / 0.3)" }}>
            <p className="text-[11px] font-body" style={{ color: "hsl(250 10% 65%)" }}>
              Sab karo — total bonus:
            </p>
            <p className="font-display text-base font-black flex items-center gap-1" style={{ color: "hsl(120 60% 60%)" }}>
              <CoinAmt n={amount + 15} /> Coins milenge!
            </p>
          </div>

          <button
            onClick={handleClose}
            className="w-full py-3 rounded-xl font-display text-xs tracking-widest"
            style={{ background: "hsl(270 100% 65%)", color: "white" }}
          >
            SHURU KARO! 🚀
          </button>
        </div>
      </div>
    </div>
  );
};

export default RewardPopup;
