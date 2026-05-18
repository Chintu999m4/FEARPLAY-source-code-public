const NOTIF_KEY = "fp_scheduled_notifs";

export async function requestNotificationPermission(): Promise<boolean> {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const perm = await Notification.requestPermission();
  return perm === "granted";
}

export function scheduleTournamentNotification(tournamentId: string, name: string, scheduledAt: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const scheduled = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}");
    if (scheduled[tournamentId]) return;

    const diff = new Date(scheduledAt).getTime() - Date.now() - 15 * 60 * 1000;
    if (diff <= 0 || diff > 7 * 24 * 60 * 60 * 1000) return;

    const timeoutId = setTimeout(() => {
      try {
        new Notification("FEARPLAY - Tournament Starting!", {
          body: `${name} 15 minute mein shuru hone wala hai! Room ID aane wala hai.`,
          icon: "/fearplay-icon.png",
          tag: `fp-${tournamentId}`,
        });
        const stored = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}");
        delete stored[tournamentId];
        localStorage.setItem(NOTIF_KEY, JSON.stringify(stored));
      } catch {}
    }, diff);

    scheduled[tournamentId] = { name, scheduledAt, timeoutId: String(timeoutId) };
    localStorage.setItem(NOTIF_KEY, JSON.stringify(scheduled));
  } catch {}
}

export function showNotification(title: string, body: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, icon: "/fearplay-icon.png" });
  } catch {}
}
