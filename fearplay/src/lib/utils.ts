import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// =============================================================================
// Centralized normalization utilities — same rules as Supabase migration 007.
// Use these everywhere: signup, availability check, comparison, suggestions.
// =============================================================================

/** Normalize email: trim + lowercase. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Normalize username/display name:
 * - trim leading/trailing whitespace
 * - collapse multiple spaces into one
 * Preserves original casing (for display).
 */
export function normalizeUsername(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/**
 * Compare-ready username normalization:
 * - normalizeUsername() + lowercase
 * Matches what Supabase stores in normalized_display_name.
 */
export function normalizeUsernameForCompare(name: string): string {
  return normalizeUsername(name).toLowerCase();
}

/**
 * Generate locally suggested usernames from a base name.
 * Used as a fallback when Supabase RPC is unavailable.
 * The server RPC (suggest_display_names) is authoritative;
 * these are only local hints.
 */
export function generateSimilarUsernamesLocally(base: string): string[] {
  const clean = normalizeUsername(base);
  if (clean.length < 2) return [];
  const noSpace = clean.replace(/\s+/g, '');
  const suffixes = ['FF', '99', 'Play', 'GG', 'Pro', 'Gaming', '01', '007'];
  const prefixes = ['Fear', 'Pro', 'GG'];
  const results: string[] = [];
  for (const s of suffixes) results.push(noSpace + s);
  for (const p of prefixes) results.push(p + noSpace);
  return [...new Set(results)].slice(0, 8);
}
