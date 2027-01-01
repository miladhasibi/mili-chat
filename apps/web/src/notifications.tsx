import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { Icon } from "./icons.tsx";
import { clearNotifications, status, setMuted } from "./notification.ts";

async function subscribe(signal: AbortSignal) {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !("PushManager" in window))
    return false;
  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await api<{ publicKey: string }>("push/key", undefined, signal);
  const decoded = atob(publicKey.replaceAll("-", "+").replaceAll("_", "/"));
  let existing = await registration.pushManager.getSubscription();
  const key = existing?.options.applicationServerKey;
  // A restored installation can have a different signing key for the same origin.
  if (existing && key && String.fromCharCode(...new Uint8Array(key)) !== decoded) {
    await existing.unsubscribe();
    existing = null;
  }
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(decoded, (char) => char.charCodeAt(0)),
    }));
  if (signal.aborted) return false;
  await api("push/subscribe", subscription);
  return true;
}

const denied = "برای دریافت اعلان، در تنظیمات مرورگر به این سایت اجازهٔ اعلان بدهید.";
const localOnly = "اعلان‌ها فقط تا وقتی میلی چت باز است به شما می‌رسند.";

export function NotificationSettings({ user }: { user: string }) {
  const [state, setState] = useState(() => status(user));
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = state === "granted";
  useEffect(() => {
    function sync() {
      setState(status(user));
    }
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
    };
  }, [user]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void subscribe(controller.signal)
      .catch(() => false)
      .then((ok) => {
        if (!ok && !controller.signal.aborted) setHint(localOnly);
      });
    return () => controller.abort();
  }, [enabled, user]);

  function mute() {
    setMuted(user, true);
    setState("off");
    setHint("");
  }
  async function toggle() {
    setBusy(true);
    setHint("");
    try {
      if (enabled) {
        await api("push/unsubscribe", {});
        mute();
        void clearNotifications();
        return;
      }
      const permission =
        Notification.permission === "default"
          ? await Notification.requestPermission()
          : Notification.permission;
      if (permission === "granted") {
        setMuted(user, false);
        setState("granted");
      } else if (permission === "denied") {
        setState("denied");
        setHint(denied);
      } else mute();
    } catch (_error) {
      setHint("تغییر وضعیت اعلان‌ها انجام نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "unsupported") return null;
  const label = enabled
    ? "خاموش کردن اعلان‌ها"
    : state === "denied"
      ? "اعلان‌ها مسدودند"
      : "روشن کردن اعلان‌ها";
  return (
    <>
      {(state === "default" || hint) && (
        <div className="notification-prompt">
          {hint ? (
            <output>{hint}</output>
          ) : (
            <button type="button" disabled={busy} onClick={() => void toggle()}>
              فعال‌سازی اعلان پیام‌های جدید
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label="بستن پیشنهاد اعلان"
            disabled={busy}
            onClick={() => (hint ? setHint("") : mute())}
          >
            <Icon name="close" />
          </button>
        </div>
      )}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={enabled}
        className="icon notification-toggle"
        disabled={busy}
        onClick={() => void toggle()}
      >
        <Icon name={enabled ? "bell" : "bellOff"} />
      </button>
    </>
  );
}
