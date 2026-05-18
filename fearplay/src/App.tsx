import { useState, useEffect, useCallback, Component, lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { RolePermissionsProvider } from "@/lib/useRolePermissions";
import ProtectedRoute from "@/components/ProtectedRoute";
import SplashScreen from "@/components/SplashScreen";
import BottomNav from "@/components/BottomNav";
import UpdatePrompt from "@/components/UpdatePrompt";

import Index from "@/pages/Index";
import Tournaments from "@/pages/Tournaments";
import TournamentDetail from "@/pages/TournamentDetail";
import Wallet from "@/pages/Wallet";
import WalletHistory from "@/pages/WalletHistory";
import Profile from "@/pages/Profile";
import Leaderboard from "@/pages/Leaderboard";
import Login from "@/pages/Login";
import Legal from "@/pages/Legal";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import InstallPrompt from "@/components/InstallPrompt";

const Admin = lazy(() => import("@/pages/Admin"));
const Moderator = lazy(() => import("@/pages/Moderator"));
const OwnerPanel = lazy(() => import("@/pages/OwnerPanel"));
const MyReports = lazy(() => import("@/pages/MyReports"));
const Referrals = lazy(() => import("@/pages/Referrals"));
const ResponsibleGamingSettings = lazy(() => import("@/pages/ResponsibleGamingSettings"));

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; msg: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, msg: "" };
  }
  static getDerivedStateFromError(err: Error) { return { hasError: true, msg: err.message }; }
  componentDidCatch(err: Error, info: { componentStack: string }) {
    console.error("[ErrorBoundary]", err, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="app-screen flex flex-col items-center justify-center gap-4 px-6 text-center"
          style={{ background: "hsl(250 25% 8%)" }}>
          <span className="text-4xl">⚠️</span>
          <p className="font-display text-sm" style={{ color: "hsl(0 0% 95%)" }}>Kuch gadbad ho gayi</p>
          <p className="text-xs font-body" style={{ color: "hsl(250 10% 55%)" }}>{this.state.msg || "Unknown error"}</p>
          <button
            onClick={() => { this.setState({ hasError: false, msg: "" }); window.location.reload(); }}
            className="px-6 py-2.5 rounded-xl font-display text-xs mt-2"
            style={{ background: "hsl(270 100% 65%)", color: "white" }}
          >
            RELOAD APP
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);
  if (!offline) return null;
  return (
    <div className="fixed top-0 left-0 right-0 z-[100] text-center py-1.5 text-xs font-display tracking-wider"
      style={{ background: "hsl(0 80% 55%)", color: "white" }}>
      NO INTERNET — Offline Mode
    </div>
  );
}

function PageFallback() {
  return (
    <div className="app-screen flex items-center justify-center text-xs font-display"
      style={{ background: "hsl(250 25% 8%)", color: "hsl(250 10% 55%)" }}>
      Loading...
    </div>
  );
}

function AppRoutes() {
  return (
    <>
      <OfflineBanner />
      <UpdatePrompt />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/refund" element={<Legal kind="refund" />} />
          <Route path="/responsible-gaming" element={<Legal kind="responsible" />} />

          <Route path="/" element={<ProtectedRoute><Index /></ProtectedRoute>} />
          <Route path="/tournaments" element={<ProtectedRoute><Tournaments /></ProtectedRoute>} />
          <Route path="/tournament/:id" element={<ProtectedRoute><TournamentDetail /></ProtectedRoute>} />
          <Route path="/wallet" element={<ProtectedRoute><Wallet /></ProtectedRoute>} />
          <Route path="/wallet/history" element={<ProtectedRoute><WalletHistory /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/profile/reports" element={<ProtectedRoute><MyReports /></ProtectedRoute>} />
          <Route path="/profile/referrals" element={<ProtectedRoute><Referrals /></ProtectedRoute>} />
          <Route path="/profile/responsible-gaming" element={<ProtectedRoute><ResponsibleGamingSettings /></ProtectedRoute>} />
          <Route path="/leaderboard" element={<ProtectedRoute><Leaderboard /></ProtectedRoute>} />

          <Route path="/owner" element={<ProtectedRoute requireOwner><OwnerPanel /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute requireAdmin><Admin /></ProtectedRoute>} />
          <Route path="/moderator" element={<ProtectedRoute requireStaff><Moderator /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <BottomNav />
      <InstallPrompt />
    </>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(e => console.warn("[sw register]", e));
    }
  }, []);

  const basename = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";

  const handleSplashFinish = useCallback(() => setShowSplash(false), []);

  return (
    <ErrorBoundary>
      <BrowserRouter basename={basename}>
        <AuthProvider>
          <RolePermissionsProvider>
            {showSplash ? (
              <SplashScreen onFinish={handleSplashFinish} />
            ) : (
              <AppRoutes />
            )}
          </RolePermissionsProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
