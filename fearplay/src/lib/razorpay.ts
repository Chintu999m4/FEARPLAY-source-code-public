/**
   * Razorpay Web Checkout integration.
   *
   * Flow:
   *   1. Frontend calls `razorpay-create-order` Edge Function (server-side, has key secret)
   *   2. Edge Function creates an Order in Razorpay, returns order_id + amount + currency
   *   3. Frontend opens Razorpay Checkout with order_id
   *   4. Razorpay redirects/handles UPI / card / netbanking
   *   5. Razorpay webhook hits `razorpay-webhook` Edge Function → credits wallet
   *
   * Required env (set in Vercel/Netlify and in Supabase Edge Function secrets):
   *   VITE_RAZORPAY_KEY_ID         — public key (frontend)
   *   RAZORPAY_KEY_SECRET          — server-only (Edge Function)
   *   RAZORPAY_WEBHOOK_SECRET      — server-only (webhook signature verify)
   */

  import { supabase } from "./supabase";

  const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

  let scriptLoaded: Promise<boolean> | null = null;

  function loadScript(): Promise<boolean> {
    if (scriptLoaded) return scriptLoaded;
    scriptLoaded = new Promise(resolve => {
      if ((window as any).Razorpay) return resolve(true);
      const s = document.createElement("script");
      s.src = SCRIPT_URL;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });
    return scriptLoaded;
  }

  export interface OpenCheckoutArgs {
    amount: number;          // rupees
    userId: string;
    userName: string;
    userEmail?: string;
    userPhone?: string;
    onSuccess?: (paymentId: string, orderId: string) => void;
    onFailure?: (err: string) => void;
  }

  export async function openRazorpayCheckout(args: OpenCheckoutArgs): Promise<void> {
    const keyId = (import.meta as any).env?.VITE_RAZORPAY_KEY_ID as string | undefined;
    if (!keyId) {
      args.onFailure?.("Razorpay key missing — set VITE_RAZORPAY_KEY_ID in env");
      return;
    }

    const ok = await loadScript();
    if (!ok) {
      args.onFailure?.("Razorpay SDK load failed (no internet?)");
      return;
    }

    // Ask backend Edge Function to create an Order.
    const { data, error } = await supabase.functions.invoke("razorpay-create-order", {
      body: { amount: Math.round(args.amount * 100), receipt: `fp_${args.userId}_${Date.now()}` },
    });
    if (error || !data?.order_id) {
      args.onFailure?.(error?.message || "Order create fail");
      return;
    }

    const rzp = new (window as any).Razorpay({
      key: keyId,
      amount: data.amount,
      currency: data.currency || "INR",
      name: "Fear Play",
      description: `Wallet deposit ₹${args.amount}`,
      order_id: data.order_id,
      prefill: {
        name: args.userName,
        email: args.userEmail || "",
        contact: args.userPhone || "",
      },
      theme: { color: "#7d2bff" },
      handler: function (response: any) {
        args.onSuccess?.(response.razorpay_payment_id, response.razorpay_order_id);
      },
      modal: {
        ondismiss: function () {
          args.onFailure?.("Payment cancelled by user");
        },
      },
    });
    rzp.on("payment.failed", function (resp: any) {
      args.onFailure?.(resp?.error?.description || "Payment failed");
    });
    rzp.open();
  }
  