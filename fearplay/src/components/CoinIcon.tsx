/**
 * CoinIcon — golden FearPlay coin SVG (no gradient IDs, no DOM conflicts).
 * CoinAmt  — coin icon + formatted number for JSX displays.
 */

interface CoinIconProps {
  size?: number;
  className?: string;
}

export function CoinIcon({ size = 16, className = "" }: CoinIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`inline-block flex-shrink-0 align-middle ${className}`}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="11.5" fill="#B8860B" />
      <circle cx="12" cy="12" r="10.2" fill="#FFD700" />
      <circle cx="12" cy="12" r="9" fill="#FFC200" />
      <ellipse cx="9.5" cy="8.5" rx="3.5" ry="2" fill="#FFE57A" opacity="0.55" transform="rotate(-25 9.5 8.5)" />
      <text
        x="12"
        y="16.8"
        textAnchor="middle"
        fontFamily="Arial Black, Arial, sans-serif"
        fontWeight="900"
        fontSize="12"
        fill="#7B4F00"
        letterSpacing="-0.5"
      >
        F
      </text>
    </svg>
  );
}

interface CoinAmtProps {
  n: number | undefined | null;
  size?: number;
  className?: string;
  textClassName?: string;
}

/** Renders: [coin icon] 1,000 */
export function CoinAmt({ n, size = 15, className = "", textClassName = "" }: CoinAmtProps) {
  const val = n ?? 0;
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`}>
      <CoinIcon size={size} />
      <span className={textClassName}>{val.toLocaleString("en-IN")}</span>
    </span>
  );
}

interface CoinAmtSignedProps {
  n: number;
  sign: "+" | "−";
  size?: number;
  className?: string;
}

/** Renders: +[coin icon] 50  or  −[coin icon] 50 */
export function CoinAmtSigned({ n, sign, size = 14, className = "" }: CoinAmtSignedProps) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`}>
      <span>{sign}</span>
      <CoinIcon size={size} />
      <span>{n.toLocaleString("en-IN")}</span>
    </span>
  );
}
