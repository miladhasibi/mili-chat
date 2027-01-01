import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Invitation, IssuedInvitation } from "@mili/shared";
import { api, client } from "./api.ts";
import { format } from "./admin-format.ts";

const key = ["admin", "invitations"];
const refresh = () => client.invalidateQueries({ queryKey: key });

function LinkActions({ invite }: { invite: IssuedInvitation }) {
  const [notice, setNotice] = useState("");
  const message = `برای عضویت در میلی چت با ایمیل ${invite.email} از این لینک یک‌بارمصرف استفاده کنید.\n${invite.link}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite.link);
      setNotice("لینک کپی شد.");
    } catch (_error) {
      setNotice("لینک را از کادر بالا انتخاب و کپی کنید.");
    }
  }
  async function share() {
    try {
      await navigator.share({ text: message });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setNotice("اشتراک‌گذاری انجام نشد. لینک را کپی کنید.");
    }
  }
  return (
    <div className="admin-stack admin-link">
      {invite.delivery === "failed" && (
        <p role="alert">ارسال ایمیل انجام نشد. لینک معتبر است و می‌توانید آن را دستی بفرستید.</p>
      )}
      <b>
        {invite.delivery === "sent" ? "دعوت‌نامه ارسال شد" : "لینک آماده است"} ·{" "}
        <bdi>{invite.email}</bdi>
      </b>
      <input
        dir="ltr"
        aria-label="لینک دعوت"
        value={invite.link}
        readOnly
        onFocus={(event) => event.currentTarget.select()}
      />
      <div className="admin-actions">
        <button type="button" className="primary" onClick={() => void copy()}>
          کپی لینک
        </button>
        {typeof navigator.share === "function" && (
          <button className="secondary" type="button" onClick={() => void share()}>
            اشتراک‌گذاری
          </button>
        )}
        <a
          className="secondary"
          href={`mailto:${encodeURIComponent(invite.email)}?subject=${encodeURIComponent("دعوت به میلی چت")}&body=${encodeURIComponent(message)}`}
        >
          باز کردن ایمیل
        </a>
      </div>
      {notice && <output>{notice}</output>}
    </div>
  );
}

export function Invitations({ mailEnabled }: { mailEnabled: boolean }) {
  const invitations = useQuery({
    queryKey: key,
    queryFn: () => api<Invitation[]>("admin/invitations"),
    refetchInterval: 60_000,
  });
  const issue = useMutation({
    mutationFn: (form: FormData) =>
      api<IssuedInvitation>("admin/invitations", {
        email: form.get("email"),
        send: form.has("send"),
      }),
    onSuccess: refresh,
    gcTime: 0,
  });
  const revoke = useMutation({
    mutationFn: (email: string) => api("admin/invitations/revoke", { email }),
    onSuccess: async (_, email) => {
      if (issue.data?.email === email) issue.reset();
      await refresh();
    },
  });
  const current = issue.data;
  const pending = invitations.data ?? [];
  return (
    <>
      <div className="admin-card">
        <h2>دعوت کاربر جدید</h2>
        <p>
          لینک برای همین ایمیل تا ۲۴ ساعت و فقط یک بار معتبر است. ساخت دوباره، لینک قبلی را باطل
          می‌کند.
        </p>
        <form
          className="admin-stack"
          onSubmit={(event) => {
            event.preventDefault();
            issue.mutate(new FormData(event.currentTarget));
          }}
        >
          <label>
            ایمیل گیرنده
            <input
              type="email"
              name="email"
              placeholder="name@example.com"
              dir="ltr"
              maxLength={254}
              required
              onChange={() => issue.reset()}
              disabled={issue.isPending}
            />
          </label>
          {mailEnabled ? (
            <label className="admin-check">
              <input name="send" type="checkbox" disabled={issue.isPending} />
              ارسال مستقیم به ایمیل گیرنده
            </label>
          ) : (
            <p>
              ارسال مستقیم ایمیل تنظیم نشده است. می‌توانید لینک را کپی کنید یا با برنامهٔ ایمیل خود
              بفرستید.
            </p>
          )}
          <div>
            <button type="submit" className="primary" disabled={issue.isPending}>
              {issue.isPending ? "در حال ساخت…" : "ساخت لینک دعوت"}
            </button>
          </div>
          {issue.isError && <p role="alert">{issue.error.message}</p>}
        </form>
        {current &&
          pending.some(
            (item) => item.email === current.email && item.expiresAt === current.expiresAt,
          ) && <LinkActions key={current.link} invite={current} />}
      </div>
      <div className="admin-card">
        <h2>
          دعوت‌نامه‌های فعال <span className="admin-count">{format(pending.length)}</span>
        </h2>
        {invitations.isPending && <p>در حال بارگذاری…</p>}
        {invitations.isError && <p role="alert">دریافت دعوت‌نامه‌ها انجام نشد.</p>}
        {invitations.data?.length === 0 && <p>دعوت‌نامهٔ فعالی وجود ندارد.</p>}
        {revoke.isError && <p role="alert">لغو دعوت انجام نشد.</p>}
        {pending.map((item) => (
          <div key={item.email} className="admin-row admin-invite">
            <div className="admin-person">
              <b dir="ltr">{item.email}</b>
              <small>
                اعتبار تا{" "}
                {new Date(item.expiresAt).toLocaleString("fa-IR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </small>
            </div>
            <button
              type="button"
              className="secondary destructive"
              disabled={revoke.isPending || issue.isPending}
              onClick={() => revoke.mutate(item.email)}
            >
              لغو دعوت
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
