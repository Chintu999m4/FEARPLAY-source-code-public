import { supabase } from "./supabase";

let registered = false;

export async function registerFcmToken(userId: string): Promise<string | null> {
  if (registered) return null;
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window)) {
    return null;
  }

  const cfgRaw = (import.meta as any).env?.VITE_FIREBASE_CONFIG_JSON as string | undefined;
  const vapid = (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY as string | undefined;
  if (!cfgRaw || !vapid) return null;

  try {
    const firebasePkg = "firebase/app";
    const messagingPkg = "firebase/messaging";
    const app = await import(/* @vite-ignore */ firebasePkg).catch(() => null);
    const msg = await import(/* @vite-ignore */ messagingPkg).catch(() => null);
    if (!app || !msg) return null;

    const firebaseApp = (app as any).initializeApp(JSON.parse(cfgRaw));
    const { getMessaging, getToken, onMessage } = msg as any;

    const perm = await Notification.requestPermission();
    if (perm !== "granted") return null;

    let swReg: ServiceWorkerRegistration | undefined;
    try {
      swReg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    } catch { /* non-fatal */ }

    const messaging = getMessaging(firebaseApp);
    let token: string | null = null;
    try {
      token = await getToken(messaging, { vapidKey: vapid, serviceWorkerRegistration: swReg });
    } catch { return null; }
    if (!token) return null;

    onMessage(messaging, (payload: any) => {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(payload?.notification?.title || "FEARPLAY", {
          body: payload?.notification?.body || "",
          icon: "/fearplay-icon.png",
        });
      }
    });

    await supabase.from("device_tokens").upsert(
      { user_id: userId, token, platform: "web", last_seen: new Date().toISOString() },
      { onConflict: "token" }
    );

    registered = true;
    return token;
  } catch { return null; }
}
