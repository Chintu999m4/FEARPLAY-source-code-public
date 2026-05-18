import type { ReactElement } from "react";
import { Crown, ShieldCheck, Shield, User as UserIcon } from "lucide-react";
import { ROLE_COLOR, ROLE_LABEL, type Role } from "@/lib/permissions";

interface RoleBadgeProps {
  role: Role;
  size?: "sm" | "md";
  showLabel?: boolean;
  className?: string;
}

const ICONS: Record<Role, ReactElement> = {
  owner:     <Crown className="w-3 h-3" />,
  admin:     <ShieldCheck className="w-3 h-3" />,
  moderator: <Shield className="w-3 h-3" />,
  user:      <UserIcon className="w-3 h-3" />,
};

const RoleBadge = ({ role, size = "sm", showLabel = true, className = "" }: RoleBadgeProps) => {
  const c = ROLE_COLOR[role];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-display ${
        size === "sm" ? "text-[9px] px-2 py-0.5" : "text-[11px] px-2.5 py-1"
      } ${className}`}
      style={{ background: c.bg, color: c.fg, border: `1px solid ${c.border}` }}
      title={ROLE_LABEL[role]}
    >
      {ICONS[role]}
      {showLabel ? <span className="tracking-wide">{ROLE_LABEL[role].toUpperCase()}</span> : null}
    </span>
  );
};

export default RoleBadge;
