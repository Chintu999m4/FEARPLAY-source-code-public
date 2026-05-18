// =============================================================================
// FearPlay — Central Permission Configuration
// =============================================================================
// Single source of truth for the 4-level role hierarchy:
//
//   owner      — single super-user, pinned to fearplayadmin95566@gmail.com.
//                Full access. ONLY role that can promote/demote admins.
//   admin      — full app powers EXCEPT touching owner / promoting admins.
//                Can manage moderators, ban/mute, approve money flow.
//   moderator  — content moderation only: chat mute/unmute, ban abusive users,
//                resolve reports, view audit log. NEVER touches money.
//   user       — regular player. Default role.
//
// Every UI route AND every action handler imports from this file. The matching
// server-side enforcement lives in supabase/migrations/007_*.sql.
// =============================================================================

export const ROLES = ["owner", "admin", "moderator", "user"] as const;
export type Role = typeof ROLES[number];

/** Numeric rank — higher = more powerful. Use for "is at least X" checks. */
export const ROLE_RANK: Record<Role, number> = {
  owner: 100,
  admin: 80,
  moderator: 50,
  user: 10,
};

/** Pinned owner email. The DB also enforces this in migration 007. */
export const PINNED_OWNER_EMAIL = "fearplayadmin95566@gmail.com";

/** Human-readable Hindi+English label per role. */
export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner (Super Admin)",
  admin: "Admin",
  moderator: "Moderator",
  user: "Player",
};

/** Tailwind/HSL color tokens used by RoleBadge. */
export const ROLE_COLOR: Record<Role, { bg: string; fg: string; border: string }> = {
  owner:     { bg: "hsl(45 100% 55% / 0.18)",  fg: "hsl(45 100% 70%)",  border: "hsl(45 100% 55% / 0.4)" },
  admin:     { bg: "hsl(0 80% 55% / 0.15)",    fg: "hsl(0 80% 72%)",    border: "hsl(0 80% 55% / 0.35)" },
  moderator: { bg: "hsl(200 80% 55% / 0.15)",  fg: "hsl(200 80% 72%)",  border: "hsl(200 80% 55% / 0.35)" },
  user:      { bg: "hsl(255 12% 22%)",         fg: "hsl(0 0% 80%)",     border: "hsl(255 12% 32%)" },
};

// ─────────────────────────────────────────────────────────────────────────────
// PERMISSION CATALOG
//
// Add new actions here. Pages MUST call `can(perm)` instead of
// hard-coding `isAdmin`. The DB enforces the same checks for defence-in-depth.
// ─────────────────────────────────────────────────────────────────────────────

export const PERMISSIONS = [
  // Tournament management
  "tournament.create",
  "tournament.update",
  "tournament.delete",
  "tournament.cancel",
  "tournament.set_room",
  "tournament.set_chat_enabled",

  // Money flow (deposits / withdrawals / manual wallet)
  "wallet.approve_deposit",
  "wallet.reject_deposit",
  "wallet.approve_withdrawal",
  "wallet.reject_withdrawal",
  "wallet.manual_credit",
  "wallet.manual_debit",

  // Results & leaderboard
  "results.save",
  "results.update_leaderboard",

  // Moderation
  "user.ban",
  "user.unban",
  "user.mute",
  "user.unmute",
  "report.review",
  "chat.delete_message",
  "chat.pin_message",

  // Notifications
  "notification.broadcast",
  "notification.dm_user",
  "announcement.post",

  // KYC
  "kyc.verify",
  "kyc.reject",

  // Role management
  "role.set_moderator_or_user",   // admin OR owner
  "role.set_admin_or_owner",      // owner ONLY

  // Audit
  "audit.view",

  // Home banner / featured tournaments (managed via /owner banner manager)
  "banner.manage",

  // Owner-only system
  "settings.edit",
] as const;
export type Permission = typeof PERMISSIONS[number];

/**
 * Role → list of permissions. `owner` implicitly includes everything via
 * `can()` below; this map only declares what NON-owner roles get.
 */
const PERMISSION_MAP: Record<Role, ReadonlyArray<Permission>> = {
  owner: [], // computed: gets everything via can()
  admin: [
    "tournament.create", "tournament.update", "tournament.delete",
    "tournament.cancel", "tournament.set_room", "tournament.set_chat_enabled",
    "wallet.approve_deposit", "wallet.reject_deposit",
    "wallet.approve_withdrawal", "wallet.reject_withdrawal",
    "wallet.manual_credit", "wallet.manual_debit",
    "results.save", "results.update_leaderboard",
    "user.ban", "user.unban", "user.mute", "user.unmute",
    "report.review", "chat.delete_message", "chat.pin_message",
    "notification.broadcast", "notification.dm_user", "announcement.post",
    "kyc.verify", "kyc.reject",
    "role.set_moderator_or_user",
    "audit.view",
    "banner.manage",
  ],
  moderator: [
    // Moderators can edit tournaments (no create/delete/cancel/money changes)
    "tournament.update",
    "tournament.set_room",
    "tournament.set_chat_enabled",
    // Moderators can post match results and announcements
    "results.save",
    "announcement.post",
    // Moderation tools
    "user.ban",
    "user.unban",
    "user.mute",
    "user.unmute",
    "report.review",
    "chat.delete_message",
    "chat.pin_message",
    // KYC review — moderator can approve/reject KYC
    "kyc.verify",
    "kyc.reject",
    // Audit — moderators can view logs for accountability
    "audit.view",
  ],
  user: [],
};

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC API
// ─────────────────────────────────────────────────────────────────────────────

export function normalizeRole(input: unknown): Role {
  const s = String(input || "").trim().toLowerCase();
  return (ROLES as readonly string[]).includes(s) ? (s as Role) : "user";
}

export function hasRole(actual: Role | null | undefined, atLeast: Role): boolean {
  if (!actual) return false;
  return ROLE_RANK[actual] >= ROLE_RANK[atLeast];
}

export function can(role: Role | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  if (role === "owner") return true; // owner can do everything
  return PERMISSION_MAP[role].includes(perm);
}

export function isStaffRole(role: Role | null | undefined): boolean {
  return !!role && (role === "owner" || role === "admin" || role === "moderator");
}

/** Map old `is_admin: 0|1` to a role for backwards compatibility. */
export function legacyIsAdminToRole(isAdmin: number | boolean | undefined): Role {
  return isAdmin ? "admin" : "user";
}

// Route → permission mapping used by ProtectedRoute requirePermission shortcut.
export const ROUTE_PERMISSIONS: Record<string, Permission | "staff" | "owner" | "admin"> = {
  "/admin": "admin",
};
