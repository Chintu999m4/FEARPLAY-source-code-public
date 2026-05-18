import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, X, CheckCheck, Trash2, RefreshCw, Plus, Crown } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { walletApi, notificationApi, type Notification } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { CoinIcon } from "@/components/CoinIcon";

interface TopBarProps {
  title?: string;
  showAdmin?: boolean;
  onWalletRefresh?: number;
}

const TopBar = ({ title, showAdmin = false, onWalletRefresh }: TopBarProps) => {
  const navigate = useNavigate();
  const { isAdmin, user, role } = useAuth();
  const isStaff = role === "owner" || role === "admin" || role === "moderator";
  const isOwnerOnly = role === "owner";
  const [balance, setBalance] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const notifPanelRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchBalance = useCallback(async () => {
    if (!user) return;
    try { const res = await walletApi.get(); setBalance(res.wallet.balance); } catch {}
  }, [user]);

  const fetchNotifs = useCallback(async () => {
    if (!user || user.is_admin) return;
    try {
      const res = await notificationApi.getMyNotifications();
      setNotifications(res.notifications);
    } catch {}
  }, [user]);

  useEffect(() => { fetchBalance(); }, [fetchBalance, onWalletRefresh]);

  useEffect(() => {
    if (!user || user.is_admin) return;
    fetchNotifs();
    const ch = supabase
      .channel(`notif-${user.id}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => { fetchNotifs(); })
      .subscribe();
    pollRef.current = setInterval(fetchNotifs, 60000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      supabase.removeChannel(ch);
    };
  }, [user, fetchNotifs]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifPanelRef.current && !notifPanelRef.current.contains(e.target as Node)) setShowNotifs(false);
    };
    if (showNotifs) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showNotifs]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchBalance();
    setTimeout(() => setRefreshing(false), 600);
  };

  const handleBellClick = async () => {
    if (!showNotifs && notifications.some(n => !n.read)) {
      try { await notificationApi.markAllRead(); await fetchNotifs(); } catch {}
    }
    setShowNotifs(p => !p);
  };

  const handleClearAll = async () => {
    try { await notificationApi.clearAll(); setNotifications([]); setShowNotifs(false); } catch {}
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  const notifTypeIcon = (type: string) => {
    if (type.includes("deposit_approved")) return "✅";
    if (type.includes("deposit_rejected")) return "❌";
    if (type.includes("withdrawal_approved")) return "✅";
    if (type.includes("withdrawal_rejected")) return "🔄";
    if (type.includes("tournament_joined")) return "🏆";
    if (type.includes("tournament_alert")) return "⚡";
    if (type.includes("announcement")) return "📢";
    if (type.includes("result")) return "🎯";
    if (type.includes("kyc")) return "🪪";
    return "🔔";
  };

  return (
    <header
      className="flex items-center justify-between px-4 py-2.5 sticky top-0 z-40"
      style={{ background: "hsl(255 25% 8% / 0.95)", borderBottom: "1px solid hsl(260 15% 16% / 0.8)", backdropFilter: "blur(16px)" }}
    >
      {/* Logo + Title + Subtitle */}
      <div className="flex items-center gap-2.5">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 relative overflow-hidden"
          style={{ background: "linear-gradient(135deg, hsl(270 100% 55%) 0%, hsl(200 100% 40%) 100%)", boxShadow: "0 0 20px hsl(270 100% 55% / 0.7), 0 0 40px hsl(270 100% 55% / 0.25)" }}
        >
          <div className="absolute inset-0 rounded-xl" style={{ background: "linear-gradient(135deg, rgba(255,255,255,0.22) 0%, transparent 55%)" }} />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="relative z-10">
            <path d="M7 5h10L14 11h4L9 20l2-7H7L7 5Z" fill="white" style={{ filter: "drop-shadow(0 0 4px rgba(255,255,255,0.7))" }} />
          </svg>
        </div>
        <div>
          <p className="font-display text-sm font-black tracking-widest leading-tight" style={{ color: "white" }}>
            {title || "FEARPLAY"}
          </p>
          {!title && (
            <p className="font-body text-[8px] tracking-[0.2em] leading-tight" style={{ color: "hsl(270 60% 60%)" }}>
              PLAY • COMPETE • WIN
            </p>
          )}
        </div>
      </div>

      {/* Right Side */}
      <div className="flex items-center gap-2">

        {/* Owner/Staff quick-link */}
        {user && isOwnerOnly && showAdmin && (
          <button
            onClick={() => navigate("/owner")}
            className="w-8 h-8 rounded-full flex items-center justify-center transition-all"
            style={{ background: "hsl(45 100% 50% / 0.18)", border: "1px solid hsl(45 100% 60% / 0.5)" }}
            title="Owner Panel"
          >
            <Crown className="w-3.5 h-3.5" style={{ color: "hsl(45 100% 70%)" }} />
          </button>
        )}

        {/* Wallet Balance Badge */}
        {user && (
          <button
            onClick={() => navigate("/wallet")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-all active:scale-95"
            style={{ background: "hsl(270 100% 50% / 0.15)", border: "1px solid hsl(270 100% 60% / 0.5)" }}
          >
            <CoinIcon size={16} />
            <span className="font-display text-xs font-bold" style={{ color: "hsl(270 100% 75%)" }}>
              {balance !== null ? balance.toLocaleString("en-IN") : "..."}
            </span>
            <Plus className="w-3 h-3" style={{ color: "hsl(270 100% 70%)" }} />
          </button>
        )}

        {/* Notification Bell */}
        {user && !user.is_admin && (
          <div className="relative" ref={notifPanelRef}>
            <button
              onClick={handleBellClick}
              className="w-8 h-8 rounded-full flex items-center justify-center relative transition-all"
              style={{ background: showNotifs ? "hsl(270 100% 65% / 0.2)" : "hsl(255 20% 15%)", border: "1px solid hsl(260 15% 22%)" }}
            >
              <Bell className="w-3.5 h-3.5" style={{ color: unreadCount > 0 ? "hsl(270 100% 70%)" : "hsl(250 10% 55%)" }} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 rounded-full text-[9px] font-bold flex items-center justify-center"
                  style={{ background: "hsl(0 80% 55%)", color: "white" }}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {showNotifs && (
              <div className="absolute right-0 top-10 w-72 rounded-2xl shadow-2xl z-50 overflow-hidden"
                style={{ background: "hsl(255 20% 11%)", border: "1px solid hsl(260 15% 18%)" }}>
                <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid hsl(260 15% 15%)" }}>
                  <p className="font-display text-xs font-bold tracking-wider" style={{ color: "hsl(0 0% 95%)" }}>NOTIFICATIONS</p>
                  <div className="flex gap-2">
                    {notifications.length > 0 && (
                      <button onClick={handleClearAll} className="w-6 h-6 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
                        style={{ color: "hsl(0 80% 70%)" }} title="Clear all">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    <button onClick={() => setShowNotifs(false)} className="w-6 h-6 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
                      style={{ color: "hsl(250 10% 55%)" }}>
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="overflow-y-auto" style={{ maxHeight: "320px", scrollbarWidth: "none" }}>
                  {notifications.length === 0 ? (
                    <div className="py-8 text-center">
                      <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" style={{ color: "hsl(250 10% 55%)" }} />
                      <p className="text-xs font-body" style={{ color: "hsl(250 10% 45%)" }}>Koi notification nahi</p>
                    </div>
                  ) : notifications.slice(0, 15).map(n => (
                    <div key={n.id} className="px-4 py-3 transition-all"
                      style={{ background: !n.read ? "hsl(270 100% 65% / 0.05)" : "transparent", borderBottom: "1px solid hsl(260 15% 13%)" }}>
                      <div className="flex items-start gap-2">
                        <span className="text-sm flex-shrink-0 mt-0.5">{notifTypeIcon(n.type)}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-display font-bold leading-tight" style={{ color: !n.read ? "hsl(0 0% 95%)" : "hsl(0 0% 75%)" }}>{n.title}</p>
                          <p className="text-[10px] font-body mt-0.5 leading-tight" style={{ color: "hsl(250 10% 50%)" }}>{n.body}</p>
                          <p className="text-[9px] font-body mt-1" style={{ color: "hsl(250 10% 38%)" }}>
                            {new Date(n.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                          </p>
                        </div>
                        {!n.read && <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1.5" style={{ background: "hsl(270 100% 65%)" }} />}
                      </div>
                    </div>
                  ))}
                </div>
                {notifications.some(n => !n.read) && (
                  <div className="px-4 py-2 border-t" style={{ borderColor: "hsl(260 15% 15%)" }}>
                    <button onClick={async () => { try { await notificationApi.markAllRead(); await fetchNotifs(); } catch {} }}
                      className="w-full text-[10px] font-display flex items-center justify-center gap-1.5 py-1.5"
                      style={{ color: "hsl(270 100% 70%)" }}>
                      <CheckCheck className="w-3 h-3" /> MARK ALL READ
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Profile Avatar */}
        <button
          onClick={handleRefresh}
          className="w-8 h-8 rounded-full flex items-center justify-center transition-all overflow-hidden flex-shrink-0"
          style={{ background: "hsl(260 30% 18%)", border: "2px solid hsl(270 60% 40% / 0.6)" }}
        >
          {user ? (
            <span className="font-display text-xs font-black" style={{ color: "hsl(270 100% 75%)" }}>
              {user.display_name?.charAt(0).toUpperCase() || "?"}
            </span>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="8" r="4" fill="hsl(270 40% 55%)" />
              <path d="M4 20C4 16.134 7.582 13 12 13C16.418 13 20 16.134 20 20" stroke="hsl(270 40% 55%)" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
        </button>

        {!user && (
          <button onClick={() => navigate("/login")} className="px-3 py-1.5 font-display text-xs rounded-full transition-all"
            style={{ background: "hsl(270 100% 65%)", color: "white" }}>
            LOGIN
          </button>
        )}
      </div>
    </header>
  );
};

export default TopBar;
