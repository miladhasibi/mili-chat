import { onlineManager, QueryClient } from "@tanstack/react-query";
import { clearNotifications } from "./notification.ts";

onlineManager.setOnline(navigator.onLine);
export const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15000 } },
});
export async function api<T>(path: string, data?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(
    `/api/${path}`,
    data === undefined
      ? { signal }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  if (!response.ok) {
    if (response.status === 401 && path.startsWith("admin/")) {
      if (!path.startsWith("admin/auth/sign-in")) {
        client.removeQueries({ queryKey: ["admin"] });
        client.setQueryData(["admin-session"], null);
      }
    } else if (response.status === 401 && !path.startsWith("auth/")) {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
      client.setQueryData(["session"], null);
    }
    if (path === "admin/invitations" && response.status === 409)
      throw new Error("این ایمیل از قبل حساب چت دارد.");
    throw new Error(
      response.status === 429 ? "کمی صبر کنید و دوباره تلاش کنید." : "درخواست انجام نشد.",
    );
  }
  return response.json() as Promise<T>;
}
export async function logout() {
  await api("auth/sign-out", {});
  await clearNotifications();
  client.clear();
  window.location.replace("/");
}
