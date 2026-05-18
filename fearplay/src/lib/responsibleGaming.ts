/**
   * Responsible gaming guard rails — runs on the client AS WELL AS the DB.
   * The DB is the source of truth (migration 005 enforces caps). This module
   * is just for nicer UX: warn the user before they click deposit/withdraw.
   */
  import { supabase } from "./supabase";

  export interface DepositLimitsRow {
    user_id: string;
    daily_cap: number | null;
    weekly_cap: number | null;
    monthly_cap: number | null;
    created_at?: string;
  }

  export interface SelfExclusionRow {
    user_id: string;
    starts_at: string;
    ends_at: string;        // null in DB means permanent → server returns far-future
    reason: string | null;
  }

  export async function getDepositLimits(userId: string): Promise<DepositLimitsRow | null> {
    const { data } = await supabase.from("deposit_limits").select("*").eq("user_id", userId).maybeSingle();
    return (data as DepositLimitsRow) || null;
  }

  export async function setDepositLimits(userId: string, limits: Partial<DepositLimitsRow>) {
    return supabase.from("deposit_limits").upsert({ user_id: userId, ...limits }, { onConflict: "user_id" });
  }

  export async function getActiveSelfExclusion(userId: string): Promise<SelfExclusionRow | null> {
    const { data } = await supabase
      .from("self_exclusion")
      .select("*")
      .eq("user_id", userId)
      .gt("ends_at", new Date().toISOString())
      .order("ends_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as SelfExclusionRow) || null;
  }

  export async function selfExclude(userId: string, days: number, reason?: string) {
    const ends = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    return supabase.from("self_exclusion").insert({
      user_id: userId,
      starts_at: new Date().toISOString(),
      ends_at: ends,
      reason: reason || null,
    });
  }

  export async function getDepositTotalsToday(userId: string): Promise<number> {
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const { data } = await supabase
      .from("wallet_transactions")
      .select("amount, type")
      .eq("user_id", userId)
      .eq("type", "deposit")
      .gte("created_at", since.toISOString());
    return (data || []).reduce((s, r: any) => s + Number(r.amount || 0), 0);
  }
  