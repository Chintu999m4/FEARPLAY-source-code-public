import { useEffect, useRef } from "react";

  /**
   * Cloudflare Turnstile widget — drop into Login/Signup.
   *
   * Get a free site key at https://www.cloudflare.com/products/turnstile/
   * Set VITE_TURNSTILE_SITE_KEY in env. If not set, the widget renders nothing
   * and onVerify is called immediately with a "skip" token (dev mode).
   *
   * Verify the token server-side in your Edge Function before trusting the user.
   */
  declare global {
    interface Window { turnstile?: any }
  }

  interface Props {
    onVerify: (token: string) => void;
    onExpired?: () => void;
    className?: string;
  }

  export default function CaptchaWidget({ onVerify, onExpired, className }: Props) {
    const ref = useRef<HTMLDivElement | null>(null);
    const widgetIdRef = useRef<string | null>(null);
    const siteKey = (import.meta as any).env?.VITE_TURNSTILE_SITE_KEY as string | undefined;

    useEffect(() => {
      if (!siteKey) {
        // Dev mode — skip captcha
        onVerify("dev-skip-token");
        return;
      }

      let cancelled = false;
      const ensureScript = () => new Promise<void>((resolve, reject) => {
        if (window.turnstile) return resolve();
        const existing = document.querySelector('script[data-fp="turnstile"]');
        if (existing) {
          existing.addEventListener("load", () => resolve());
          return;
        }
        const s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
        s.async = true;
        s.defer = true;
        s.dataset.fp = "turnstile";
        s.onload = () => resolve();
        s.onerror = () => reject(new Error("Turnstile load failed"));
        document.head.appendChild(s);
      });

      ensureScript().then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          callback: (tok: string) => onVerify(tok),
          "expired-callback": () => onExpired?.(),
        });
      }).catch(e => console.warn("[turnstile]", e));

      return () => {
        cancelled = true;
        if (widgetIdRef.current && window.turnstile) {
          try { window.turnstile.remove(widgetIdRef.current); } catch { /* noop */ }
        }
      };
    }, [siteKey, onVerify, onExpired]);

    if (!siteKey) return null;
    return <div ref={ref} className={className} />;
  }
  