import type { AdminSession } from "@mili/shared";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, client } from "./api.ts";
import { Brand } from "./brand.tsx";
import { Icon } from "./icons.tsx";
import { Users } from "./admin-users.tsx";
import { Invitations } from "./admin-invitations.tsx";
import { StorageSettings, AdminPassword } from "./admin-settings.tsx";
import "./admin.css";

const sections = [
  ["users", "کاربران"],
  ["mail", "دعوت‌نامه‌ها"],
  ["storage", "فضای ذخیره‌سازی"],
  ["shield", "حساب مدیر"],
] as const;

export default function Panel({ session }: { session: AdminSession }) {
  const [section, setSection] = useState<(typeof sections)[number][0]>("users");
  const logout = useMutation({
    mutationFn: () => api("admin/auth/sign-out", {}),
    onSuccess() {
      client.clear();
      window.location.replace("/admin");
    },
  });
  return (
    <main className="management">
      <header className="admin-top">
        <div className="admin-width">
          <Brand />
          <div className="admin-login">
            <bdi dir="ltr">{session.email}</bdi>
            <button
              type="button"
              className="icon"
              title="خروج از مدیریت"
              aria-label="خروج از مدیریت"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              <Icon name="exit" />
            </button>
          </div>
        </div>
      </header>
      <div className="admin-width admin-layout">
        <aside>
          <h1>پنل مدیریت</h1>
          <nav aria-label="بخش‌های مدیریت">
            {sections.map(([key, title]) => (
              <button
                key={key}
                type="button"
                aria-current={section === key ? "page" : undefined}
                onClick={() => setSection(key)}
              >
                <Icon name={key} />
                {title}
              </button>
            ))}
          </nav>
          {logout.isError && <p role="alert">خروج انجام نشد. دوباره تلاش کنید.</p>}
        </aside>
        <section className="admin-content">
          {section === "users" && <Users invite={() => setSection("mail")} />}
          {section === "mail" && <Invitations mailEnabled={session.mailEnabled} />}
          {section === "storage" && <StorageSettings />}
          {section === "shield" && <AdminPassword email={session.email} />}
        </section>
      </div>
    </main>
  );
}
