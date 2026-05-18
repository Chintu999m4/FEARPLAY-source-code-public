// =============================================================================
// FearPlay — useRolePermissions hook
// -----------------------------------------------------------------------------
// Loads owner-controlled permission overrides from the `role_permissions`
// table and merges them with the static PERMISSION_MAP from permissions.ts.
//
// Result is exposed via React context (`RolePermissionsProvider`) so every
// component can call `useEffectivePermissions().can(perm)` without re-reading.
//
// Server-side enforcement still happens via `user_has_permission()` RPC
// (migration 009). This hook is purely for UI gating — never trust it alone.
// =============================================================================

import {
  createContext, useContext, useEffect, useMemo, useState, useCallback,
  type ReactNode,
} from "react";
import { supabase } from "@/lib/supabase";
import {
  can as staticCan,
  type Permission,
  type Role,
} from "@/lib/permissions";
import { useAuth } from "@/contexts/AuthContext";

type RoleKey = "admin" | "moderator";

export interface RolePermissionRow {
  role: RoleKey;
  permission_key: string;
  enabled: boolean;
  updated_at?: string;
}

interface Ctx {
  /** Loaded overrides keyed as `${role}:${permission}` → enabled. */
  overrides: Map<string, boolean>;
  /** True while initial fetch is in flight. */
  loading: boolean;
  /** Manually re-fetch (after a toggle from the OwnerPanel). */
  refresh: () => Promise<void>;
  /** Effective permission check: owner ⇒ true, else static AND override. */
  can: (perm: Permission) => boolean;
  /** Effective check for an arbitrary role (used by Owner UI tables). */
  canForRole: (role: Role, perm: Permission) => boolean;
}

const C = createContext<Ctx | null>(null);

export function RolePermissionsProvider({ children }: { children: ReactNode }) {
  const { role } = useAuth();
  const [overrides, setOverrides] = useState<Map<string, boolean>>(new Map());
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("role_permissions")
        .select("role,permission_key,enabled");
      if (error) {
        console.warn("[fearplay perms] role_permissions load failed:", error.message);
        setOverrides(new Map());
      } else {
        const m = new Map<string, boolean>();
        for (const r of (data || []) as RolePermissionRow[]) {
          m.set(`${r.role}:${r.permission_key}`, !!r.enabled);
        }
        setOverrides(m);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // Re-fetch when role_permissions changes via realtime (best-effort).
  useEffect(() => {
    const ch = supabase
      .channel("role_permissions_changes")
      .on("postgres_changes",
        { event: "*", schema: "public", table: "role_permissions" },
        () => { void refresh(); }
      )
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [refresh]);

  const canForRole = useCallback((r: Role, perm: Permission) => {
    if (r === "owner") return true;
    if (r === "user") return false;
    if (!staticCan(r, perm)) return false;
    const ov = overrides.get(`${r}:${perm}`);
    return ov === undefined ? true : ov;
  }, [overrides]);

  const canFn = useCallback((perm: Permission) => canForRole(role, perm), [role, canForRole]);

  const value = useMemo<Ctx>(() => ({
    overrides, loading, refresh, can: canFn, canForRole,
  }), [overrides, loading, refresh, canFn, canForRole]);

  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useEffectivePermissions(): Ctx {
  const v = useContext(C);
  if (!v) {
    // Fallback to a no-op context if provider is missing — useful in tests.
    return {
      overrides: new Map(),
      loading: false,
      refresh: async () => {},
      can: () => false,
      canForRole: () => false,
    };
  }
  return v;
}
