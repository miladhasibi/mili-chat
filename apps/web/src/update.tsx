import { useEffect, useState } from "react";

export function Update() {
  const [pending, setPending] = useState<ServiceWorker>();
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
    const manager = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    function check() {
      const worker = registration?.installing;
      if (!worker) return;
      worker.onstatechange = () => {
        if (worker.state === "installed" && manager.controller) setPending(worker);
      };
    }
    void manager
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
        if (reg.waiting) setPending(reg.waiting);
        reg.onupdatefound = check;
        check();
      })
      .catch(() => console.warn("Offline support unavailable"));
    return () => {
      if (registration) registration.onupdatefound = null;
    };
  }, []);
  function apply() {
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
      once: true,
    });
    pending?.postMessage("update");
  }
  if (!pending) return null;
  return (
    <button className="primary fixed bottom-4 left-4 z-50" type="button" onClick={apply}>
      نسخهٔ جدید آماده است. به‌روزرسانی
    </button>
  );
}
