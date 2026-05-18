import { Link } from "react-router-dom";
  import TopBar from "@/components/TopBar";
  import { ChevronLeft } from "lucide-react";

  interface Props { kind: "terms" | "privacy" | "refund" | "responsible" }

  const TITLES: Record<string, string> = {
    terms:       "Terms & Conditions",
    privacy:     "Privacy Policy",
    refund:      "Refund Policy",
    responsible: "Responsible Gaming",
  };

  export default function Legal({ kind }: Props) {
    return (
      <div className="app-screen pb-10" style={{ background: "hsl(250 25% 8%)" }}>
        <TopBar />
        <div className="px-3 pt-3">
          <Link to="/" className="inline-flex items-center gap-1 text-xs font-display"
            style={{ color: "hsl(250 10% 65%)" }}>
            <ChevronLeft className="w-4 h-4" /> Back
          </Link>
          <h1 className="font-display text-2xl mt-2" style={{ color: "hsl(0 0% 95%)" }}>
            {TITLES[kind]}
          </h1>

          <article className="prose prose-invert prose-sm max-w-none"
            style={{ color: "hsl(0 0% 90%)" }}>
            {kind === "terms" && <Terms />}
            {kind === "privacy" && <Privacy />}
            {kind === "refund" && <Refund />}
            {kind === "responsible" && <Responsible />}
          </article>

          <p className="text-[10px] mt-8 font-body" style={{ color: "hsl(250 10% 50%)" }}>
            Last updated: {new Date().toLocaleDateString("en-IN", { year: "numeric", month: "long", day: "numeric" })}
          </p>
        </div>
      </div>
    );
  }

  /* ───────────────────────────────────────────────────────────────────────────
     Below are PLACEHOLDER drafts written by a non-lawyer. They cover the
     structure expected by Indian gaming regulators (MeitY 2023 rules,
     MeitY 2024 amendments, GST Council Oct 2023, IT Rules 2021). They MUST
     be reviewed and rewritten by a licensed Indian gaming lawyer.
     ─────────────────────────────────────────────────────────────────────────── */

  function Terms() {
    return (
      <>
        <h2>1. Eligibility</h2>
        <p>You must be at least 18 years old. Residents of Andhra Pradesh, Telangana, Tamil Nadu, Assam, Sikkim, Nagaland and Odisha are not allowed to participate in real-money tournaments. By creating an account you confirm both.</p>
        <h2>2. Skill-based Game Declaration</h2>
        <p>Tournaments hosted on Fear Play are based on Garena Free Fire — a game of skill within the meaning of Indian law. We do not host any game of chance.</p>
        <h2>3. Account & Security</h2>
        <p>You are responsible for keeping your password confidential. Sharing accounts is a breach. We may suspend any account suspected of fraud, multi-accounting, collusion, or use of cheats / hacks / emulators with macros.</p>
        <h2>4. Wallet & Entry Fees</h2>
        <p>All entry fees are debited from your in-app wallet on tournament join. Wallet credit is non-transferable. Bonus credit cannot be withdrawn.</p>
        <h2>5. Prizes</h2>
        <p>Prize amounts shown are pre-tax. We deduct TDS at the rate prescribed under Section 194BA of the Income-tax Act, 1961, on net winnings at withdrawal.</p>
        <h2>6. GST</h2>
        <p>A 28% Goods & Services Tax is levied on entry-fee deposits, in line with the 50th GST Council meeting (Oct 2023).</p>
        <h2>7. Anti-cheat</h2>
        <p>Use of any third-party software, headshot mods, auto-aim, sensitivity hacks, or paid carry services is grounds for permanent ban and forfeiture of wallet balance.</p>
        <h2>8. Disputes</h2>
        <p>Disputes must be filed within 24 hours of result declaration via the in-app Reports flow. Admin decisions are final.</p>
        <h2>9. Limitation of Liability</h2>
        <p>Fear Play is not liable for game-server outages by Garena, internet failures on the user's side, or device-related issues.</p>
        <h2>10. Governing Law</h2>
        <p>These Terms are governed by the laws of India. Courts at Delhi have exclusive jurisdiction.</p>
      </>
    );
  }

  function Privacy() {
    return (
      <>
        <h2>1. Data we collect</h2>
        <ul>
          <li>Profile: email, display name, Free Fire UID, profile picture.</li>
          <li>KYC: PAN number, last 4 digits of Aadhaar, date of birth, state. Encrypted at rest.</li>
          <li>Transactions: deposit / withdrawal history, payment IDs.</li>
          <li>Device: device tokens for push notifications, IP address (for fraud detection).</li>
        </ul>
        <h2>2. Why we collect it</h2>
        <p>Account creation, KYC compliance under PMLA, fraud prevention, prize disbursement, regulatory reporting.</p>
        <h2>3. Sharing</h2>
        <p>We share data with: payment gateway (Razorpay), KYC vendor (Surepass / Digio), tax authorities (GST / TDS reporting), law enforcement on lawful request.</p>
        <h2>4. Retention</h2>
        <p>KYC data retained for 5 years post-account-closure as required by PMLA. Transaction records retained for 8 years per GST law.</p>
        <h2>5. Your rights</h2>
        <p>You may request export or deletion of your data by emailing the address below. Some data must be retained for regulatory reasons.</p>
        <h2>6. Cookies & tracking</h2>
        <p>We use only essential cookies for session management. No third-party advertising trackers.</p>
        <h2>7. Contact</h2>
        <p>Grievance Officer: FearPlay Support Team, support@fearplay.in, please contact via email. As required under IT Rules 2021.</p>
      </>
    );
  }

  function Refund() {
    return (
      <>
        <h2>1. Wallet deposits</h2>
        <p>Deposits are non-refundable once credited, except in case of duplicate / failed transactions where the gateway has charged you twice. In such cases, refund is initiated within 5–7 working days of verification.</p>
        <h2>2. Tournament entry fees</h2>
        <p>If a tournament is cancelled by Fear Play (e.g. server issue, insufficient participants), the full entry fee is automatically refunded to your wallet within 30 minutes.</p>
        <p>If you withdraw from a tournament before it starts, refund is at admin discretion. After the tournament starts, no refund.</p>
        <h2>3. Disputed results</h2>
        <p>If a dispute is upheld, prize allocation is corrected and any wrongly-debited entry fee is refunded.</p>
        <h2>4. How to claim a refund</h2>
        <p>Email support@fearplay.in with your transaction ID and a brief description.</p>
      </>
    );
  }

  function Responsible() {
    return (
      <>
        <h2>You are not alone</h2>
        <p>Online gaming should be entertainment, not a financial strategy. If you ever feel you are losing control, take a break.</p>
        <h2>Tools we provide</h2>
        <ul>
          <li><strong>Deposit limits</strong> — set daily / weekly / monthly caps from Profile → Responsible Gaming.</li>
          <li><strong>Self-exclusion</strong> — block your own account for 7, 30, or 180 days.</li>
          <li><strong>Reality checks</strong> — session time reminder every 60 minutes.</li>
        </ul>
        <h2>Warning signs</h2>
        <p>Borrowing money to deposit, hiding play time from family, chasing losses, irritability when not playing — these are early signs of problem gaming.</p>
        <h2>Helplines</h2>
        <ul>
          <li>iCall (Tata Institute of Social Sciences): 9152987821</li>
          <li>Vandrevala Foundation: 1860-2662-345 (24×7, free)</li>
          <li>NIMHANS Bengaluru: 080-46110007</li>
        </ul>
        <h2>If under 18</h2>
        <p>Real-money gaming is strictly for users 18+. If you are below 18, please leave the platform immediately.</p>
      </>
    );
  }
  