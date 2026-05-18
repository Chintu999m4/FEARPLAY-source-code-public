import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "fp_install_dismissed_at";
const DISMISS_DAYS = 14;

export default function InstallPrompt() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Already installed (running as PWA)? Don't bug the user.
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      // @ts-expect-error iOS Safari
      window.navigator.standalone === true;
    if (standalone) return;

    // Recently dismissed? Respect that for 14 days.
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setShow(false));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const dismiss = () => {
    setShow(false);
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  };

  const install = async () => {
    if (!evt) return;
    try {
      await evt.prompt();
      const choice = await evt.userChoice;
      if (choice.outcome === "dismissed") dismiss();
      setShow(false);
    } catch {
      dismiss();
    }
  };

  if (!show) return null;

  return (
    <div
      className="fixed left-3 right-3 z-[90] rounded-2xl p-3 flex items-center gap-3 shadow-2xl"
      style={{
        bottom: "calc(env(safe-area-inset-bottom, 0px) + 76px)",
        background: "hsl(255 20% 12%)",
        border: "1px solid hsl(270 100% 65% / 0.4)",
        backdropFilter: "blur(12px)",
      }}
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
        style={{ background: "hsl(270 100% 65%)" }}
      >
        <Download className="w-5 h-5" style={{ color: "white" }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 95%)" }}>
          Fear Play install karo
        </p>
        <p className="text-[10px] font-body truncate" style={{ color: "hsl(250 10% 65%)" }}>
          Home screen pe add karo, fast access.
        </p>
      </div>
      <button
        onClick={install}
        className="px-3 py-2 rounded-xl font-display text-[10px] tracking-wider"
        style={{ background: "hsl(270 100% 65%)", color: "white" }}
      >
        INSTALL
      </button>
      <button
        onClick={dismiss}
        className="p-1.5 rounded-lg"
        style={{ color: "hsl(250 10% 55%)" }}
        aria-label="Dismiss"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
