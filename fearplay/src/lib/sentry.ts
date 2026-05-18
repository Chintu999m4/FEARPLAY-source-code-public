const RING_KEY = "fp_error_ring";
const RING_MAX = 50;

function pushRing(payload: unknown) {
  try {
    const raw = localStorage.getItem(RING_KEY);
    const arr: unknown[] = raw ? JSON.parse(raw) : [];
    arr.push({ at: new Date().toISOString(), payload });
    while (arr.length > RING_MAX) arr.shift();
    localStorage.setItem(RING_KEY, JSON.stringify(arr));
  } catch { /* localStorage may be full or disabled */ }
}

export function getErrorRing(): unknown[] {
  try {
    const raw = localStorage.getItem(RING_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function clearErrorRing() {
  try { localStorage.removeItem(RING_KEY); } catch { /* noop */ }
}

let sentryInited = false;

export async function initErrorReporting() {
  if (typeof window !== "undefined") {
    window.addEventListener("error", e => {
      const info = { msg: e.message, src: e.filename, line: e.lineno };
      pushRing({ kind: "error", ...info });
    });
    window.addEventListener("unhandledrejection", e => {
      const reason = e.reason instanceof Error ? e.reason.message : String(e.reason);
      pushRing({ kind: "rejection", reason });
    });
  }

  const dsn = (import.meta as any).env?.VITE_SENTRY_DSN as string | undefined;
  if (!dsn || sentryInited) return;

  try {
    // Use a runtime-variable import path so Vite won't attempt static analysis
    const pkg = "@sentry/react";
    const Sentry = await import(/* @vite-ignore */ pkg).catch(() => null);
    if (!Sentry) return;
    (Sentry as any).init({
      dsn,
      tracesSampleRate: 0.1,
      replaysSessionSampleRate: 0.0,
      replaysOnErrorSampleRate: 1.0,
      environment: (import.meta as any).env?.MODE || "production",
      release: (import.meta as any).env?.VITE_APP_VERSION || "dev",
    });
    sentryInited = true;
  } catch { /* sentry optional */ }
}

export function captureException(err: unknown, ctx?: Record<string, unknown>) {
  pushRing({ kind: "manual", err: err instanceof Error ? err.message : String(err), ctx });
}
