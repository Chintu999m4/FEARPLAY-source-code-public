import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { securityApi } from "@/lib/api";
import { initErrorReporting } from "./lib/sentry";

function getClientDeviceSignal(): string {
  const parts = [
    navigator.userAgent,
    navigator.language,
    String(screen.width),
    String(screen.height),
    String(screen.colorDepth),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ];
  return parts.join("|");
}

initErrorReporting();

window.addEventListener("load", () => {
  securityApi.recordDeviceSignal(getClientDeviceSignal()).catch(() => {});
});

createRoot(document.getElementById("root")!).render(<App />);
