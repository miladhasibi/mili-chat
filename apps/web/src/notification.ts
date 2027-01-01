export const title = "میلی چت";

export function messageOptions(conversationId: string): NotificationOptions {
  return {
    body: "پیام جدید دارید",
    dir: "rtl",
    lang: "fa",
    icon: "/icon-192.png",
    tag: `chat-${conversationId}`,
    data: conversationId,
  };
}

export function isConversation(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/u.test(value);
}

export async function clearNotifications(conversationId?: string) {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.getNotifications) return;
    const options = conversationId ? { tag: messageOptions(conversationId).tag } : {};
    for (const notification of await registration.getNotifications(options)) notification.close();
  } catch (_error) {
    // Permission may have been revoked since the alert was shown.
  }
}

const preference = (user: string) => `mili-notifications-${user}`;
const muted = new Set<string>();

export function setMuted(user: string, value: boolean) {
  if (value) muted.add(user);
  else muted.delete(user);
  try {
    if (value) localStorage.setItem(preference(user), "off");
    else localStorage.removeItem(preference(user));
  } catch (_error) {
    // Keep this tab usable when browser storage is disabled.
  }
}

export function status(user: string) {
  if (!window.isSecureContext || typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    if (localStorage.getItem(preference(user)) === "off") return "off";
  } catch (_error) {
    if (muted.has(user)) return "off";
  }
  return Notification.permission;
}

export async function notify(user: string, id: string, current?: string) {
  if (status(user) !== "granted") return false;
  if (id === current && !document.hidden && document.hasFocus()) return true;
  const options = messageOptions(id);
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
    if (registration?.active && registration.showNotification) {
      await registration.showNotification(title, options);
      return true;
    }
  }
  // Development builds and desktop browsers without an active service worker.
  const notice = new Notification(title, options);
  notice.onclick = () => {
    notice.close();
    window.focus();
    if (location.pathname !== `/chat/${id}`) location.assign(`/chat/${id}`);
  };
  return true;
}
