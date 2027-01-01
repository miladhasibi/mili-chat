import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import { adminPageSize, type ManagedUser, type UserList, type UserAction } from "@mili/shared";
import { api, client } from "./api.ts";
import { Avatar, Search } from "./chat.tsx";
import { Icon } from "./icons.tsx";
import { format, size } from "./admin-format.ts";

const actions = {
  password: "تغییر رمز عبور",
  disconnect: "خروج از همهٔ دستگاه‌ها",
  ban: "مسدود کردن",
  unban: "رفع مسدودیت",
};
const description = {
  password: "با تغییر رمز، کاربر باید در همهٔ دستگاه‌ها دوباره وارد شود.",
  disconnect: "همهٔ نشست‌های کاربر بسته می‌شوند. ورود دوباره با رمز فعلی امکان‌پذیر است.",
  ban: "دسترسی کاربر قطع می‌شود و تا رفع مسدودیت نمی‌تواند وارد شود. پیام‌ها و فایل‌های قبلی باقی می‌مانند.",
  unban: "کاربر می‌تواند دوباره با رمز خودش وارد شود.",
};
function Manage({ user, close }: { user: ManagedUser; close: (notice?: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [action, setAction] = useState<UserAction["action"]>();
  const mutation = useMutation({
    gcTime: 0,
    mutationFn: async (form: FormData) => {
      if (!action) return;
      if (action === "password" && form.get("password") !== form.get("repeat"))
        throw new Error("رمزهای واردشده یکسان نیستند.");
      await api(
        `admin/users/${encodeURIComponent(user.id)}`,
        action === "password" ? { action, password: form.get("password") } : { action },
      );
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["admin", "users"] });
      if (action) close(`${actions[action]} برای ${user.name} انجام شد.`);
    },
  });
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const options = [user.banned ? "unban" : "ban", "password", "disconnect"] as const;
  return (
    <dialog
      ref={ref}
      className="admin-dialog"
      aria-label="مدیریت کاربر"
      onCancel={(event) => {
        event.preventDefault();
        if (!mutation.isPending) close();
      }}
    >
      <div className="admin-row">
        <Avatar name={user.name} />
        <div className="admin-person">
          <b dir="ltr">@{user.name}</b>
          <small dir="ltr">{user.email}</small>
        </div>
        <button
          className="icon"
          aria-label="بستن"
          type="button"
          disabled={mutation.isPending}
          onClick={() => close()}
        >
          <Icon name="close" />
        </button>
      </div>
      {action ? (
        <form
          className="admin-stack"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate(new FormData(event.currentTarget));
          }}
        >
          <h3>{actions[action]}</h3>
          <p>{description[action]}</p>
          {action === "password" && (
            <>
              <label>
                رمز جدید
                <input
                  name="password"
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
              <label>
                تکرار رمز جدید
                <input
                  name="repeat"
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
            </>
          )}
          {mutation.isError && <p role="alert">{mutation.error.message}</p>}
          <div className="admin-actions">
            <button
              type="submit"
              className={action === "ban" ? "danger" : "primary"}
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "در حال انجام…" : "تأیید"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={mutation.isPending}
              onClick={() => {
                mutation.reset();
                setAction(undefined);
              }}
            >
              بازگشت
            </button>
          </div>
        </form>
      ) : (
        <div className="admin-stack">
          <p>
            عضویت در {new Date(user.createdAt).toLocaleDateString("fa-IR")} ·{" "}
            {format(user.sessions)} نشست فعال · {size(user.bytes)}
          </p>
          {options.map((key) => (
            <button
              type="button"
              className={key === "ban" ? "secondary destructive" : "secondary"}
              key={key}
              onClick={() => setAction(key)}
            >
              {actions[key]}
            </button>
          ))}
        </div>
      )}
    </dialog>
  );
}

export function Users({ invite }: { invite: () => void }) {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ManagedUser>();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(input.trim());
      setOffset(0);
    }, 200);
    return () => clearTimeout(timer);
  }, [input]);
  const list = useQuery({
    queryKey: ["admin", "users", term, offset],
    staleTime: 0,
    queryFn: () => api<UserList>(`admin/users?q=${encodeURIComponent(term)}&offset=${offset}`),
  });
  const count = list.data?.count ?? 0;
  return (
    <div className="admin-card">
      <div className="admin-row">
        <h2>کاربران چت {list.data && <span className="admin-count">{format(count)}</span>}</h2>
        <button type="button" className="primary" onClick={invite}>
          <Icon name="mail" />
          دعوت کاربر
        </button>
      </div>
      <Search value={input} change={setInput} label="نام کاربری یا ایمیل" />
      {notice && <output>{notice}</output>}
      {list.isPending && <p className="notice">در حال بارگذاری…</p>}
      {list.isError && (
        <button className="secondary" type="button" onClick={() => void list.refetch()}>
          دریافت کاربران انجام نشد. تلاش دوباره
        </button>
      )}
      {list.data && !count && (
        <p className="notice">
          {term ? "کاربری پیدا نشد." : "هنوز کسی عضو نشده است. اولین دعوت‌نامه را بسازید."}
        </p>
      )}
      {list.data && count > 0 && (
        <div>
          <div className="admin-user headings" aria-hidden="true">
            <span>کاربر</span>
            <span>وضعیت</span>
            <span>فضای مصرفی</span>
            <span>نشست فعال</span>
          </div>
          {list.data.users.map((user) => (
            <article key={user.id} className="admin-user">
              <div className="admin-identity">
                <Avatar name={user.name} />
                <div className="admin-person">
                  <b dir="ltr">@{user.name}</b>
                  <small dir="ltr">{user.email}</small>
                </div>
              </div>
              <span className={user.banned ? "admin-status blocked" : "admin-status"}>
                {user.banned ? "مسدود" : "فعال"}
              </span>
              <span>{size(user.bytes)}</span>
              <span>
                {format(user.sessions)}
                <span className="mobile-only"> نشست</span>
              </span>
              <button
                type="button"
                className="secondary"
                aria-label={`مدیریت ${user.name}`}
                onClick={() => {
                  setNotice("");
                  setSelected(user);
                }}
              >
                مدیریت
              </button>
            </article>
          ))}
        </div>
      )}
      {count > adminPageSize && (
        <div className="admin-row">
          <button
            type="button"
            className="secondary"
            disabled={!offset}
            onClick={() => setOffset(offset - adminPageSize)}
          >
            قبلی
          </button>
          <span>
            صفحهٔ {format(1 + offset / adminPageSize)} از {format(Math.ceil(count / adminPageSize))}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={offset + adminPageSize >= count}
            onClick={() => setOffset(offset + adminPageSize)}
          >
            بعدی
          </button>
        </div>
      )}
      {selected && (
        <Manage
          user={selected}
          close={(message) => {
            setSelected(undefined);
            setNotice(message ?? "");
          }}
        />
      )}
    </div>
  );
}
