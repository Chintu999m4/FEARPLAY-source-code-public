/**
 * Coin/Token display utility — FearPlay uses Coins as the in-app currency.
 * 1 Coin = ₹1 (INR). The numeric values are identical; only the display label
 * changes from ₹ to Coins throughout the UI.
 *
 * DB calculations remain stable — only UI formatting uses these helpers.
 */

/** The coin symbol prefix used across the UI (compact form). */
export const C = "C";

/** The full display name for the currency. */
export const COIN_LABEL = "Coins";

/**
 * Format a numeric amount as coins.
 * @example fmtC(500)  → "C500"
 * @example fmtC(1000) → "C1,000"
 */
export function fmtC(n: number | undefined | null): string {
  const val = n ?? 0;
  return `${C}${val.toLocaleString("en-IN")}`;
}

/**
 * Format with an explicit sign.
 * @example fmtCSigned(50, "+")  → "+C50"
 * @example fmtCSigned(50, "−")  → "−C50"
 */
export function fmtCSigned(n: number, sign: "+" | "−"): string {
  return `${sign}${fmtC(n)}`;
}

/**
 * Format with full "Coins" label (for longer text contexts).
 * @example fmtCFull(500) → "500 Coins"
 */
export function fmtCFull(n: number | undefined | null): string {
  const val = n ?? 0;
  return `${val.toLocaleString("en-IN")} Coins`;
}

/**
 * Parse a coin display string back to a number (strips "C" prefix).
 */
export function parseC(s: string): number {
  return Number(s.replace(/[^0-9.]/g, "")) || 0;
}
