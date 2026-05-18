import { useEffect, useState } from "react";

  /**
   * When the service worker activates a new version, prompt the user to reload.
   * Mount once near the root.
   */
  export default function UpdatePrompt() {
    const [show, setShow] = useState(false);

    useEffect(() => {
      if (!("serviceWorker" in navigator)) return;
      navigator.serviceWorker.getRegistration().then(reg => {
        if (!reg) return;
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              setShow(true);
            }
          });
        });
      });
    }, []);

    if (!show) return null;
    return (
      <div className="fixed bottom-20 left-3 right-3 z-[100] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-2xl"
        style={{ background: "hsl(270 100% 65%)", color: "white" }}>
        <div className="font-display text-xs">
          Naya version aaya hai — refresh karo
        </div>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-1.5 rounded-xl font-display text-xs"
          style={{ background: "white", color: "hsl(270 100% 35%)" }}
        >
          REFRESH
        </button>
      </div>
    );
  }
  