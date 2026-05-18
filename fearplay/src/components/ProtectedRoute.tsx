import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { hasRole, type Permission, type Role } from "@/lib/permissions";
import { RefreshCw } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Backwards-compat: same as `requireRole="admin"`. */
  requireAdmin?: boolean;
  /** Require a minimum role (uses ROLE_RANK). */
  requireRole?: Role;
  /** Require staff (owner/admin/moderator). */
  requireStaff?: boolean;
  /** Require owner ONLY. */
  requireOwner?: boolean;
  /** Require a specific permission from the central catalog. */
  requirePermission?: Permission;
  /** Where to redirect unauthorized authenticated users (default '/'). */
  redirectTo?: string;
}

/*
  ProtectedRoute — guards pages that require authentication AND optionally a
  role / permission level.

  Loading state:        spinner (auth loading OR profile loading)
  Not logged in:        → /login
  Logged in but missing role / permission: → redirectTo (default '/')
*/
const ProtectedRoute = ({
  children,
  requireAdmin = false,
  requireRole,
  requireStaff = false,
  requireOwner = false,
  requirePermission,
  redirectTo = "/",
}: ProtectedRouteProps) => {
  const { user, role, isAdmin, isOwner, isStaff, can, loading, profileLoading, profileError, retryProfile } = useAuth();

  // Show spinner while auth is initializing OR while profile is being fetched.
  // This prevents a flash-redirect to /login after successful login.
  if (loading || profileLoading) {
    return (
      <div
        className="flex items-center justify-center h-[100dvh]"
        style={{ background: "hsl(250 25% 8%)" }}
      >
        <div
          className="w-8 h-8 border-2 rounded-full animate-spin"
          style={{
            borderColor: "hsl(270 100% 65%)",
            borderTopColor: "transparent",
          }}
        />
      </div>
    );
  }

  // Profile fetch failed (user is authenticated but profile couldn't load).
  // Show a non-blocking error screen with retry — never infinite spinner.
  if (profileError && !user) {
    return (
      <div
        className="flex flex-col items-center justify-center h-[100dvh] gap-4 px-6 text-center"
        style={{ background: "hsl(250 25% 8%)" }}
      >
        <div className="w-12 h-12 rounded-full flex items-center justify-center mb-1"
          style={{ background: "hsl(0 80% 65% / 0.15)" }}>
          <span className="text-2xl">⚠️</span>
        </div>
        <p className="font-display text-sm font-bold" style={{ color: "hsl(0 0% 90%)" }}>
          Profile load nahi hua
        </p>
        <p className="text-[11px] font-body leading-relaxed" style={{ color: "hsl(250 10% 55%)" }}>
          {profileError}
        </p>
        <button
          onClick={retryProfile}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-display text-xs font-bold tracking-wider"
          style={{ background: "hsl(270 100% 65%)", color: "#fff" }}
        >
          <RefreshCw className="w-3.5 h-3.5" /> DOBARA TRY KARO
        </button>
        <button
          onClick={() => window.location.href = "/login"}
          className="text-[10px] font-body"
          style={{ color: "hsl(250 10% 45%)" }}
        >
          Login page par jao
        </button>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Apply guards. ANY failed guard → redirect.
  if (requireOwner && !isOwner)         return <Navigate to={redirectTo} replace />;
  if (requireStaff && !isStaff)         return <Navigate to={redirectTo} replace />;
  if (requireAdmin && !isAdmin)         return <Navigate to={redirectTo} replace />;
  if (requireRole && !hasRole(role, requireRole)) {
    return <Navigate to={redirectTo} replace />;
  }
  if (requirePermission && !can(requirePermission)) {
    return <Navigate to={redirectTo} replace />;
  }

  // NOTE: No soft redirect here. Admins and owners can freely visit any
  // user page (profile, wallet, tournaments) — they are players too.
  // Each privileged section has its own explicit requireAdmin/requireStaff guard.

  return <>{children}</>;
};

export default ProtectedRoute;
