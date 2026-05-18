import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { normalizeEmail, normalizeUsername } from "@/lib/utils";

export type ValidationStatus =
  | "idle"       // user hasn't typed enough yet
  | "checking"   // RPC in flight
  | "available"  // value is free to use
  | "taken"      // value is already taken by another account
  | "invalid"    // local validation failed (format error)
  | "error";     // network/RPC error or rate-limit

export interface ValidationState {
  status: ValidationStatus;
  message?: string;
  /**
   * Suggestions returned by suggest_display_names() when status === 'taken'.
   * These have already been verified available by the server.
   */
  suggestions?: string[];
}

/**
 * Debounced live availability check via Supabase RPC.
 *
 * @param value   current input value (raw from user)
 * @param kind    'email' | 'display_name'
 * @param enabled whether to run at all (e.g. only on the Register tab)
 * @param delay   debounce in ms (default 500 — balances UX and Supabase load)
 */
export function useDebouncedValidation(
  value: string,
  kind: "email" | "display_name",
  enabled: boolean,
  delay = 500,
): ValidationState {
  const [state, setState] = useState<ValidationState>({ status: "idle" });
  const counter = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle" });
      return;
    }

    // Normalize before any validation.
    const v = kind === "email" ? normalizeEmail(value) : normalizeUsername(value);

    // ── Local validation first — faster than hitting the network ──
    if (kind === "email") {
      if (v.length === 0) { setState({ status: "idle" }); return; }
      if (v.length < 3 || !v.includes("@")) {
        setState({ status: "invalid", message: "Valid email dalo (e.g. you@example.com)" });
        return;
      }
      // RFC-ish loose check
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        setState({ status: "invalid", message: "Email format galat hai" });
        return;
      }
    } else {
      if (v.length === 0) { setState({ status: "idle" }); return; }
      if (v.length < 2) {
        setState({ status: "invalid", message: "Naam kam se kam 2 character ka ho" });
        return;
      }
      if (v.length > 32) {
        setState({ status: "invalid", message: "Naam max 32 character ka ho" });
        return;
      }
      if (!/^[A-Za-z0-9 _.\-]+$/.test(v)) {
        setState({
          status: "invalid",
          message: "Naam mein sirf letters, numbers, space, _ . - allowed hain",
        });
        return;
      }
    }

    // Show "Checking..." immediately — user gets feedback before debounce fires.
    setState({ status: "checking", message: "Checking..." });
    const myId = ++counter.current;

    const t = setTimeout(async () => {
      // Stale check: if another keystroke happened, abort.
      if (myId !== counter.current) return;

      try {
        const TIMEOUT_MS = 7000;
        const withTimeout = <T>(p: Promise<T>): Promise<T> =>
          Promise.race([
            p,
            new Promise<T>((_, reject) =>
              setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)
            ),
          ]);

        if (kind === "email") {
          const { data, error } = await withTimeout(
            supabase.rpc("check_email_exists", { p_email: v }) as unknown as Promise<{ data: boolean | null; error: any }>
          );
          if (myId !== counter.current) return;
          if (error) throw error;
          setState(
            data
              ? { status: "taken",     message: "Email already exists" }
              : { status: "available", message: "Email available" },
          );
        } else {
          const { data, error } = await withTimeout(
            supabase.rpc("check_display_name_exists", { p_name: v }) as unknown as Promise<{ data: boolean | null; error: any }>
          );
          if (myId !== counter.current) return;
          if (error) throw error;

          if (!data) {
            setState({ status: "available", message: "Username available" });
          } else {
            const { data: sugg } = await withTimeout(
              supabase.rpc("suggest_display_names", { p_base: v, p_n: 8 }) as unknown as Promise<{ data: string[] | null }>
            ).catch(() => ({ data: [] as string[] }));
            if (myId !== counter.current) return;
            setState({
              status: "taken",
              message: "This username already exists",
              suggestions: Array.isArray(sugg) ? sugg : [],
            });
          }
        }
      } catch (e) {
        if (myId !== counter.current) return;
        const msg = (e as Error).message || "";
        // If the RPC doesn't exist or times out, silently allow the user to proceed.
        // Server-side validation will catch duplicates on submit anyway.
        if (
          msg === "timeout" ||
          msg.toLowerCase().includes("does not exist") ||
          msg.toLowerCase().includes("42883") ||
          msg.toLowerCase().includes("pgrst202")
        ) {
          setState({ status: "idle" });
        } else if (msg.includes("rate_limited")) {
          setState({ status: "error", message: "Bahut zyada checks — thodi der ruk ke try karo" });
        } else if (msg.toLowerCase().includes("network") || msg.toLowerCase().includes("fetch")) {
          setState({ status: "idle" });
        } else {
          setState({ status: "idle" });
        }
      }
    }, delay);

    return () => clearTimeout(t);
  }, [value, kind, enabled, delay]);

  return state;
}
