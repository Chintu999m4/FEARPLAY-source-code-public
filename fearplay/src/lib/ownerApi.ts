// =============================================================================
// FearPlay — Owner / banner / permissions API helpers
// -----------------------------------------------------------------------------
// All functions call Supabase RPCs / tables added in migration 009 and rely
// on RLS + SECURITY DEFINER for permission enforcement. The frontend is
// only a UI surface — server-side checks always run.
// =============================================================================

import { supabase } from "./supabase";

// ───────────────────────────── overview stats ─────────────────────────────

export interface OwnerOverviewStats {
  total_users: number;
  active_users_24h: number;
  total_tournaments: number;
  live_tournaments: number;
  upcoming_tournaments: number;
  pending_deposits: number;
  pending_withdrawals: number;
  open_reports: number;
  total_deposit_amount: number;
  total_withdraw_amount: number;
  banned_users: number;
  admin_count: number;
  moderator_count: number;
}

export const ownerApi = {
  async getOverview(): Promise<OwnerOverviewStats> {
    const { data, error } = await supabase.rpc("owner_overview_stats");
    if (error) throw new Error(error.message || "Stats load failed");
    return data as OwnerOverviewStats;
  },
};

// ───────────────────────────── permissions API ─────────────────────────────

export interface RolePermissionRow {
  role: "admin" | "moderator";
  permission_key: string;
  enabled: boolean;
  updated_at?: string;
}

export const permissionsApi = {
  async list(): Promise<RolePermissionRow[]> {
    const { data, error } = await supabase
      .from("role_permissions")
      .select("role,permission_key,enabled,updated_at");
    if (error) throw new Error(error.message);
    return (data || []) as RolePermissionRow[];
  },

  async setPermission(
    role: "admin" | "moderator",
    permission: string,
    enabled: boolean,
  ): Promise<void> {
    const { error } = await supabase.rpc("set_role_permission", {
      p_role: role, p_perm: permission, p_enabled: enabled,
    });
    if (error) {
      const msg = error.message || "Permission update failed";
      if (msg.includes("forbidden")) throw new Error("Sirf owner permissions change kar sakta hai");
      throw new Error(msg);
    }
  },
};

// ───────────────────────────── home banner API ─────────────────────────────

export interface HomeBanner {
  id: string;
  tournament_id: string;
  banner_image_url: string;
  priority: number;
  is_active: boolean;
  show_timer: boolean;
  show_entry_fee: boolean;
  show_prize_pool: boolean;
  show_slots: boolean;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  updated_at: string;
}

export interface HomeBannerActive {
  id: string;
  tournament_id: string;
  banner_image_url: string;
  priority: number;
  show_timer: boolean;
  show_entry_fee: boolean;
  show_prize_pool: boolean;
  show_slots: boolean;
  start_time: string | null;
  end_time: string | null;
  tournament_name: string;
  tournament_mode: string;
  tournament_map: string;
  tournament_entry_fee: number;
  tournament_prize_pool: number;
  tournament_max_slots: number;
  tournament_filled_slots: number;
  tournament_scheduled_at: string;
  tournament_status: "upcoming" | "live" | "completed" | "cancelled";
  tournament_per_kill_prize: number;
}

export const bannerApi = {
  /** All banners (admin/owner view — includes inactive/expired). */
  async listAll(): Promise<HomeBanner[]> {
    const { data, error } = await supabase
      .from("home_featured_tournaments")
      .select("*")
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as HomeBanner[];
  },

  /** Currently visible banners for the home screen.
   *  FIX: client-side filter removes completed/cancelled tournaments whose
   *  DB status may be stale. Also applies time-based computation so banners
   *  that have elapsed are hidden even if the DB status hasn't been updated. */
  async listActive(): Promise<HomeBannerActive[]> {
    const { data, error } = await supabase
      .from("home_featured_active")
      .select("*");
    if (error) {
      // Treat missing view as "no banners" so the home screen still renders.
      console.warn("[fearplay banners] listActive failed:", error.message);
      return [];
    }
    const rows = (data || []) as HomeBannerActive[];
    // Compute real status client-side (same logic as Index.tsx getTournamentStatus)
    const LIVE_DURATION_MS = 15 * 60 * 1000; // 15 min default live window
    const now = Date.now();
    return rows
      .map(b => {
        const start = new Date(b.tournament_scheduled_at).getTime();
        let computed: HomeBannerActive["tournament_status"] = b.tournament_status;
        if (b.tournament_status !== "cancelled" && b.tournament_status !== "completed" && Number.isFinite(start)) {
          if (b.tournament_status === "live") {
            computed = start + LIVE_DURATION_MS <= now ? "completed" : "live";
          } else {
            computed = start > now ? "upcoming" : start + LIVE_DURATION_MS <= now ? "completed" : "live";
          }
        }
        return { ...b, tournament_status: computed };
      })
      // Only show upcoming and live tournaments in the banner
      .filter(b => b.tournament_status === "upcoming" || b.tournament_status === "live");
  },

  async upsert(b: {
    tournament_id: string;
    banner_image_url?: string;
    priority?: number;
    show_timer?: boolean;
    show_entry_fee?: boolean;
    show_prize_pool?: boolean;
    show_slots?: boolean;
    start_time?: string | null;
    end_time?: string | null;
  }): Promise<string> {
    const { data, error } = await supabase.rpc("add_home_banner", {
      p_tournament_id:    b.tournament_id,
      p_banner_image_url: b.banner_image_url ?? "",
      p_priority:         b.priority ?? 0,
      p_show_timer:       b.show_timer ?? true,
      p_show_entry_fee:   b.show_entry_fee ?? true,
      p_show_prize_pool:  b.show_prize_pool ?? true,
      p_show_slots:       b.show_slots ?? true,
      p_start_time:       b.start_time ?? null,
      p_end_time:         b.end_time ?? null,
    });
    if (error) throw new Error(error.message || "Banner save failed");
    return data as string;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.rpc("remove_home_banner", { p_id: id });
    if (error) throw new Error(error.message);
  },

  async setActive(id: string, active: boolean): Promise<void> {
    const { error } = await supabase.rpc("toggle_home_banner",
      { p_id: id, p_active: active });
    if (error) throw new Error(error.message);
  },

  async setPriority(id: string, priority: number): Promise<void> {
    const { error } = await supabase.rpc("reorder_home_banner",
      { p_id: id, p_priority: priority });
    if (error) throw new Error(error.message);
  },
};

// ───────────────────────────── recent activity feed ─────────────────────────────

export interface ActivityItem {
  kind: "user_signup" | "deposit" | "withdraw" | "tournament_created" | "admin_action";
  title: string;
  subtitle: string;
  time: string;        // ISO
  status?: "pending" | "approved" | "rejected" | "completed";
  amount?: number;
}

export const activityApi = {
  async recent(limit = 8): Promise<ActivityItem[]> {
    const out: ActivityItem[] = [];
    try {
      const [users, deps, withs, ts] = await Promise.all([
        supabase.from("profiles").select("display_name,created_at").order("created_at", { ascending: false }).limit(3),
        supabase.from("deposit_requests").select("amount,status,created_at,profiles(display_name)").order("created_at", { ascending: false }).limit(3),
        supabase.from("withdrawal_requests").select("amount,status,created_at,profiles(display_name)").order("created_at", { ascending: false }).limit(3),
        supabase.from("tournaments").select("name,created_at").order("created_at", { ascending: false }).limit(2),
      ]);
      (users.data || []).forEach((u: any) => out.push({
        kind: "user_signup", title: "New user registered",
        subtitle: `User: ${u.display_name || "anonymous"}`,
        time: u.created_at,
      }));
      (deps.data || []).forEach((d: any) => out.push({
        kind: "deposit", title: "Deposit request",
        subtitle: `User: ${d.profiles?.display_name || "user"} • Amount: ₹${d.amount}`,
        time: d.created_at, status: d.status, amount: d.amount,
      }));
      (withs.data || []).forEach((w: any) => out.push({
        kind: "withdraw", title: "Withdraw request",
        subtitle: `User: ${w.profiles?.display_name || "user"} • Amount: ₹${w.amount}`,
        time: w.created_at, status: w.status, amount: w.amount,
      }));
      (ts.data || []).forEach((t: any) => out.push({
        kind: "tournament_created", title: "Tournament created",
        subtitle: t.name,
        time: t.created_at,
      }));
    } catch (e) { console.warn("[activity]", e); }
    return out
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, limit);
  },

  async todayMoney(): Promise<{ deposits: number; withdraws: number }> {
    const start = new Date(); start.setHours(0,0,0,0);
    const startISO = start.toISOString();
    const [d, w] = await Promise.all([
      supabase.from("deposit_requests").select("amount").eq("status", "approved").gte("created_at", startISO),
      supabase.from("withdrawal_requests").select("amount").eq("status", "approved").gte("created_at", startISO),
    ]);
    const sum = (rows: any[]) => (rows || []).reduce((s, r) => s + Number(r.amount || 0), 0);
    return { deposits: sum(d.data || []), withdraws: sum(w.data || []) };
  },
};

// ───────────────────────────── transactions feed ─────────────────────────────

export interface TxnRow {
  id: string;
  user_name: string;
  type: string;
  amount: number;
  status: "success" | "pending" | "rejected";
  txn_id?: string;
  payment_method?: string;
  created_at: string;
  direction: "in" | "out";
}

export const txnApi = {
  async list(filter: "all" | "deposits" | "withdrawals" = "all", limit = 30): Promise<TxnRow[]> {
    const rows: TxnRow[] = [];
    if (filter !== "withdrawals") {
      const { data } = await supabase
        .from("deposit_requests")
        .select("id,amount,status,utr,payment_method,created_at,profiles(display_name)")
        .order("created_at", { ascending: false }).limit(limit);
      (data || []).forEach((r: any) => rows.push({
        id: r.id,
        user_name: r.profiles?.display_name || "user",
        type: "Deposit",
        amount: r.amount,
        status: r.status === "approved" ? "success" : r.status === "rejected" ? "rejected" : "pending",
        txn_id: r.utr,
        payment_method: r.payment_method || "UPI",
        created_at: r.created_at,
        direction: "in",
      }));
    }
    if (filter !== "deposits") {
      const { data } = await supabase
        .from("withdrawal_requests")
        .select("id,amount,status,upi_id,created_at,profiles(display_name)")
        .order("created_at", { ascending: false }).limit(limit);
      (data || []).forEach((r: any) => rows.push({
        id: r.id,
        user_name: r.profiles?.display_name || "user",
        type: "Withdraw Request",
        amount: r.amount,
        status: r.status === "approved" || r.status === "paid" ? "success" : r.status === "rejected" ? "rejected" : "pending",
        txn_id: r.upi_id,
        payment_method: "UPI",
        created_at: r.created_at,
        direction: "out",
      }));
    }
    return rows.sort((a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    ).slice(0, limit);
  },
};
