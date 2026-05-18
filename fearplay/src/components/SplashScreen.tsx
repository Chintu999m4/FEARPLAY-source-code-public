import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { assetUrl } from "@/lib/assetUrl";

interface SplashScreenProps {
  onFinish: () => void;
}

const SplashScreen = ({ onFinish }: SplashScreenProps) => {
  const [progress, setProgress] = useState(0);
  const { loading: authLoading, user } = useAuth();

  useEffect(() => {
    // If user is already logged in (returning visit), skip the splash as soon
    // as auth has finished checking the session — usually <500ms. This avoids
    // making returning users stare at a 2-second progress bar every visit.
    if (!authLoading && user) {
      const t = setTimeout(onFinish, 200);
      return () => clearTimeout(t);
    }
    const interval = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) {
          clearInterval(interval);
          setTimeout(onFinish, 300);
          return 100;
        }
        return prev + 2;
      });
    }, 40);
    return () => clearInterval(interval);
  }, [onFinish, authLoading, user]);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Real FearPlay background image */}
      <img
        src={assetUrl("/fearplay-bg.png")}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
        style={{ objectPosition: "center top", filter: "brightness(1.35) contrast(1.05) saturate(1.15)" }}
        draggable={false}
      />

      {/* Light overlay for readability — much brighter than before */}
      <div
        className="absolute inset-0"
        style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.18) 60%, rgba(0,0,0,0.55) 100%)" }}
      />

      {/* Center title area — app icon removed per request, only the wordmark stays */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-center mb-2">
          <h1
            className="text-5xl font-black tracking-[0.15em]"
            style={{
              fontFamily: "'Orbitron', monospace",
              background: "linear-gradient(135deg, hsl(270 100% 88%), hsl(200 100% 82%))",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
              filter: "drop-shadow(0 0 24px hsl(270 100% 65% / 0.85))",
            }}
          >
            FEARPLAY
          </h1>
          <p
            className="text-sm tracking-[0.3em] mt-2"
            style={{ fontFamily: "'Orbitron', monospace", color: "hsl(270 100% 82%)" }}
          >
            FREE FIRE TOURNAMENT
          </p>
        </div>
      </div>

      {/* Bottom gradient — softer so background still shows through */}
      <div
        className="absolute inset-x-0 bottom-0"
        style={{
          height: "28%",
          background: "linear-gradient(to top, rgba(10,5,20,0.8) 0%, transparent 100%)",
        }}
      />

      {/* Loading bar */}
      <div className="absolute bottom-12 left-0 right-0 flex flex-col items-center px-10">
        <div className="flex items-center justify-between w-full max-w-xs mb-2">
          <span
            className="text-xs font-bold tracking-widest"
            style={{ fontFamily: "'Orbitron', monospace", color: "rgba(255,255,255,0.92)" }}
          >
            LOADING
          </span>
          <span
            className="text-xs font-bold"
            style={{ fontFamily: "'Orbitron', monospace", color: "hsl(270 100% 78%)" }}
          >
            {progress}%
          </span>
        </div>

        <div
          className="w-full max-w-xs rounded-full overflow-hidden"
          style={{ height: "8px", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(200,150,255,0.2)" }}
        >
          <div
            className="h-full rounded-full transition-all duration-75"
            style={{
              width: `${progress}%`,
              background: "linear-gradient(90deg, hsl(270 100% 55%), hsl(270 100% 78%), hsl(200 100% 65%))",
              boxShadow: "0 0 14px hsl(270 100% 72% / 0.9)",
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default SplashScreen;
