import { useLocation, useNavigate } from "react-router-dom";
import { Home, Trophy, Wallet, BarChart2, User, ShieldCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

const BottomNav = () => {
  const navigate = useNavigate();
  const loc = useLocation();
  const { isAdmin, isStaff } = useAuth();

  const hiddenPaths = ["/login", "/admin", "/moderator", "/owner", "/terms", "/privacy", "/refund", "/responsible-gaming"];
  if (hiddenPaths.some((p) => loc.pathname.startsWith(p))) return null;

  const navItems: { path: string; icon: typeof Home; label: string; staffOnly?: boolean }[] = [
    { path: "/", icon: Home, label: "Home" },
    { path: "/tournaments", icon: Trophy, label: "Tournaments" },
    { path: "/wallet", icon: Wallet, label: "Wallet" },
    { path: "/leaderboard", icon: BarChart2, label: "Leaderboard" },
    { path: "/profile", icon: User, label: "Profile" },
  ];

  if (isStaff) {
    navItems.push({
      path: isAdmin ? "/admin" : "/moderator",
      icon: ShieldCheck,
      label: isAdmin ? "Admin" : "Mod",
      staffOnly: true,
    });
  }

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50"
      style={{
        background: "hsl(255 25% 8% / 0.96)",
        borderTop: "1px solid hsl(260 15% 18% / 0.6)",
        backdropFilter: "blur(20px)",
      }}
    >
      <div className="flex items-center justify-around h-16 max-w-md mx-auto px-1">
        {navItems.map((item) => {
          const isActive = loc.pathname === item.path;
          const isStaffItem = item.staffOnly;
          const activeColor = isStaffItem ? "hsl(0 80% 65%)" : "hsl(270 100% 65%)";

          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="flex flex-col items-center justify-center gap-0.5 flex-1 py-2 relative transition-all active:scale-90"
            >
              {/* Active top indicator */}
              {isActive && (
                <div
                  className="absolute top-0 w-8 h-0.5 rounded-full"
                  style={{ background: activeColor }}
                />
              )}

              {/* Icon with glow when active */}
              <div
                className="w-7 h-7 flex items-center justify-center rounded-xl transition-all"
                style={isActive ? { background: `${activeColor.replace(')', ' / 0.15)')}` } : {}}
              >
                <item.icon
                  className="w-[18px] h-[18px] transition-all"
                  style={{ color: isActive ? activeColor : "hsl(250 10% 45%)" }}
                />
              </div>

              <span
                className="text-[9px] font-display tracking-wide transition-all"
                style={{ color: isActive ? activeColor : "hsl(250 10% 40%)" }}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Safe area spacer for iOS */}
      <div className="h-safe-area-inset-bottom" />
    </nav>
  );
};

export default BottomNav;
