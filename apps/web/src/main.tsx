import { Update } from "./update.tsx";
import { Inbox } from "./inbox.tsx";
import { Brand } from "./brand.tsx";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider, useQuery, useMutation } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  Outlet,
} from "@tanstack/react-router";
import { type AdminSession, type Profile, inviteSchema, credentialsSchema } from "@mili/shared";
import * as v from "valibot";
import { client, api } from "./api.ts";
import "./base.css";

export function Login({ token, management }: { token?: string; management?: boolean }) {
  const login = useMutation({
    mutationFn: async (form: FormData) => {
      const body = {
        email: form.get("email"),
        password: form.get("password"),
        name: form.get("name"),
        token,
      };
      if (token) {
        const invitation = v.safeParse(inviteSchema, body);
        if (!invitation.success) throw new Error("نام کاربری انگلیسی و رمز عبور را بررسی کنید.");
        await api("invitations/accept", invitation.output);
      }
      await api(
        management ? "admin/auth/sign-in/email" : "auth/sign-in/email",
        v.parse(credentialsSchema, body),
      );
      window.location.replace(token ? "/" : window.location.href);
    },
  });
  return (
    <main className="welcome">
      <form
        className="login"
        onSubmit={(event) => {
          event.preventDefault();
          login.mutate(new FormData(event.currentTarget));
        }}
      >
        <Brand />
        <h1>{management ? "ورود مدیر" : token ? "دعوت شده‌اید!" : "خوش برگشتید"}</h1>
        <p>
          {management
            ? "برای مدیریت کاربران و تنظیمات وارد شوید."
            : token
              ? "با ایمیلی که برای آن دعوت شده‌اید، حساب بسازید."
              : "برای ادامهٔ گفت‌وگو وارد حساب خود شوید."}
        </p>
        {token && (
          <label>
            نام کاربری
            <input
              dir="ltr"
              name="name"
              autoComplete="username"
              pattern="[a-zA-Z0-9_]{3,32}"
              placeholder="sara_98"
              required
            />
          </label>
        )}
        <label>
          ایمیل
          <input
            type="email"
            name="email"
            dir="ltr"
            autoComplete="email"
            placeholder="name@example.com"
            required
          />
        </label>
        <label>
          رمز عبور
          <input
            type="password"
            dir="ltr"
            name="password"
            minLength={8}
            maxLength={128}
            autoComplete={token ? "new-password" : "current-password"}
            placeholder="••••••••"
            required
          />
        </label>
        {login.isError && (
          <span role="alert">
            {token
              ? "اطلاعات حساب، نام کاربری یا لینک دعوت معتبر نیست."
              : "ورود انجام نشد. ایمیل و رمز عبور را بررسی کنید."}
          </span>
        )}
        <button type="submit" className="primary" disabled={login.isPending}>
          {login.isPending ? "لطفاً صبر کنید…" : token ? "ساخت حساب" : "ورود"}
        </button>
        <small>
          {management ? (
            "حساب مدیریت از حساب گفت‌وگو جداست."
          ) : token ? (
            <a href="/">ورود به حساب موجود</a>
          ) : (
            "ساخت حساب فقط با لینک دعوت امکان‌پذیر است."
          )}
        </small>
      </form>
    </main>
  );
}
export function Home() {
  const current = chatRoute.useParams({ shouldThrow: false })?.conversationId;
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => api<Profile | null>("auth/get-session"),
  });
  if (!session.data && (session.fetchStatus === "paused" || !navigator.onLine))
    return <main className="welcome">آفلاین هستید. پس از اتصال، پیام‌ها به‌روز می‌شوند.</main>;
  if (session.isPending) return <main className="welcome">در حال اتصال…</main>;
  if (session.isError && !session.data)
    return (
      <main className="welcome">
        <button type="button" onClick={() => void session.refetch()}>
          ارتباط برقرار نشد. تلاش دوباره
        </button>
      </main>
    );
  if (!session.data) return <Login />;
  return <Inbox me={session.data} current={current} />;
}
const Panel = lazy(() => import("./admin.tsx"));
export function AdminPage() {
  const session = useQuery({
    queryKey: ["admin-session"],
    queryFn: () => api<AdminSession | null>("admin/session"),
    refetchInterval: 60_000,
  });
  const loading = <main className="welcome">در حال اتصال…</main>;
  if (session.isError || session.fetchStatus === "paused")
    return (
      <main className="welcome">
        <button type="button" onClick={() => void session.refetch()}>
          ارتباط با پنل برقرار نشد. تلاش دوباره
        </button>
      </main>
    );
  if (session.isPending) return loading;
  if (!session.data) return <Login management />;
  return (
    <Suspense fallback={loading}>
      <Panel session={session.data} />
    </Suspense>
  );
}
const rootRoute = createRootRoute({ component: Outlet });
const inboxRoute = createRoute({ getParentRoute: () => rootRoute, id: "inbox", component: Home });
const chatRoute = createRoute({ getParentRoute: () => inboxRoute, path: "/chat/$conversationId" });
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite/$token",
  component: Invite,
});
export function Invite() {
  return <Login token={inviteRoute.useParams().token} />;
}
const router = createRouter({
  routeTree: rootRoute.addChildren([
    inboxRoute.addChildren([
      createRoute({ getParentRoute: () => inboxRoute, path: "/" }),
      chatRoute,
    ]),
    createRoute({ getParentRoute: () => rootRoute, path: "/admin", component: AdminPage }),
    inviteRoute,
  ]),
});
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
      <Update />
    </QueryClientProvider>,
  );
