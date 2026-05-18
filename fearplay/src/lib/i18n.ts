/**
   * Minimal i18n — Hindi + English toggle.
   * No external dependency. Use t("key") in components.
   */
  import { useEffect, useState } from "react";

  type Lang = "hi" | "en";
  const KEY = "fp_lang";
  const DEFAULT: Lang = "hi";

  const dict: Record<string, Record<Lang, string>> = {
    // Auth
    "auth.login":              { hi: "Login karein",         en: "Log in" },
    "auth.signup":             { hi: "Naya account banayein", en: "Create account" },
    "auth.email":              { hi: "Email",                en: "Email" },
    "auth.password":           { hi: "Password",             en: "Password" },
    "auth.forgot":             { hi: "Password bhool gaye?", en: "Forgot password?" },
    // Wallet
    "wallet.balance":          { hi: "Balance",              en: "Balance" },
    "wallet.deposit":          { hi: "Paisa daalo",          en: "Deposit" },
    "wallet.withdraw":         { hi: "Paisa nikaalo",        en: "Withdraw" },
    "wallet.transactions":     { hi: "Lenden ka itihaas",    en: "Transactions" },
    // Tournaments
    "tournaments.title":       { hi: "Tournaments",          en: "Tournaments" },
    "tournaments.join":        { hi: "Join karein",          en: "Join" },
    "tournaments.full":        { hi: "Bhar gaya",            en: "Full" },
    // Common
    "common.loading":          { hi: "Load ho raha hai...",  en: "Loading..." },
    "common.error":            { hi: "Kuch gadbad ho gayi",  en: "Something went wrong" },
    "common.retry":            { hi: "Phir try karein",      en: "Retry" },
    "common.cancel":           { hi: "Cancel",               en: "Cancel" },
    "common.confirm":          { hi: "Confirm",              en: "Confirm" },
    // Responsible gaming
    "rg.title":                { hi: "Zimmedaar Gaming",     en: "Responsible Gaming" },
    "rg.dailyLimit":           { hi: "Daily deposit limit",  en: "Daily deposit limit" },
    "rg.cooloff":              { hi: "Break le lo",          en: "Take a break" },
    "rg.selfExclude":          { hi: "Khud ko block karo",   en: "Self-exclude" },
  };

  function getLang(): Lang {
    try {
      const v = localStorage.getItem(KEY);
      if (v === "hi" || v === "en") return v;
    } catch { /* noop */ }
    return DEFAULT;
  }

  let current: Lang = getLang();
  const listeners = new Set<(l: Lang) => void>();

  export function setLang(l: Lang) {
    current = l;
    try { localStorage.setItem(KEY, l); } catch { /* noop */ }
    listeners.forEach(fn => fn(l));
  }

  export function getLangSync(): Lang { return current; }

  export function t(key: string, fallback?: string): string {
    const entry = dict[key];
    if (!entry) return fallback || key;
    return entry[current] || entry.en || key;
  }

  export function useLang(): [Lang, (l: Lang) => void] {
    const [l, setL] = useState<Lang>(current);
    useEffect(() => {
      const fn = (next: Lang) => setL(next);
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    }, []);
    return [l, setLang];
  }
  