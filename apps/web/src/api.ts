import { onlineManager, QueryClient } from "@tanstack/react-query";

onlineManager.setOnline(navigator.onLine);
export const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15000 } },
});
export async function api<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(
    `/api/${path}`,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("auth/")) {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
      client.setQueryData(["session"], null);
    }
    throw new Error(
      response.status === 429 ? "کمی صبر کنید و دوباره تلاش کنید." : "درخواست انجام نشد.",
    );
  }
  return response.json() as Promise<T>;
}
export async function logout() {
  await api("auth/sign-out", {});
  client.clear();
  window.location.replace("/");
}
