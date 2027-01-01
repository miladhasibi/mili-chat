import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { StorageOverview, MediaSettings } from "@mili/shared";
import { api, client } from "./api.ts";
import { size, format } from "./admin-format.ts";

const fields = [
  ["imageMB", "هر تصویر", "مگابایت"],
  ["videoMB", "هر ویدیو", "مگابایت"],
  ["voiceSeconds", "مدت هر ویس", "ثانیه"],
  ["userMB", "سهمیهٔ هر کاربر", "مگابایت"],
  ["totalMB", "سقف کل فایل‌ها", "مگابایت"],
] as const;
const key = ["admin", "settings"];

export function StorageSettings() {
  const [confirmReset, setConfirmReset] = useState(false);
  const info = useQuery({ queryKey: key, queryFn: () => api<StorageOverview>("admin/settings") });
  const save = useMutation({
    mutationFn: (values: MediaSettings | { reset: true }) =>
      api<MediaSettings>("admin/settings", values),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
    },
  });
  if (info.isPending) return <p className="notice">در حال بارگذاری…</p>;
  if (!info.data)
    return (
      <button type="button" className="secondary" onClick={() => void info.refetch()}>
        دریافت تنظیمات انجام نشد. تلاش دوباره
      </button>
    );
  const { usedBytes, settings, defaults } = info.data;
  const total = settings.totalMB * 1024 ** 2;
  return (
    <div className="admin-card">
      <div className="admin-row">
        <h2>فضای ذخیره‌سازی</h2>
        <b>{size(usedBytes)} مصرف شده</b>
      </div>
      {total > 0 && (
        <progress aria-label="فضای مصرف‌شده" value={Math.min(total, usedBytes)} max={total} />
      )}
      <p>
        سهمیه شامل فایل‌های بارگذاری‌شده است. صفر برای سهمیهٔ کاربر یا سقف کل یعنی بدون محدودیت. تغییر
        سقف‌ها فایل‌های قبلی را حذف نمی‌کند.
      </p>
      <form
        className="admin-stack"
        key={JSON.stringify(settings)}
        onChange={() => {
          setConfirmReset(false);
          if (save.isSuccess || save.isError) save.reset();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const values = { ...settings };
          for (const [name] of fields) values[name] = Number(data.get(name));
          setConfirmReset(false);
          save.mutate(values);
        }}
      >
        <div className="admin-fields">
          {fields.map(([name, label, unit]) => {
            const quota = name === "userMB" || name === "totalMB";
            return (
              <label key={name}>
                {label} ({unit})
                <input
                  type="number"
                  dir="ltr"
                  name={name}
                  defaultValue={settings[name]}
                  min={quota ? 0 : 1}
                  max={quota ? 1_000_000_000 : 10000}
                  required
                />
              </label>
            );
          })}
        </div>
        <div className="admin-actions">
          <button type="submit" className="primary" disabled={save.isPending}>
            ذخیرهٔ محدودیت‌ها
          </button>
          <button
            type="button"
            className="secondary"
            disabled={save.isPending}
            onClick={() => setConfirmReset(true)}
          >
            بازگشت به تنظیمات سرور
          </button>
        </div>
        {confirmReset && (
          <div className="admin-stack admin-link">
            <p>
              سقف تصویر به {format(defaults.imageMB)} مگابایت، ویدیو به {format(defaults.videoMB)}{" "}
              مگابایت و ویس به {format(defaults.voiceSeconds)} ثانیه برمی‌گردد. سهمیه‌های ذخیره‌سازی
              نامحدود می‌شوند.
            </p>
            <div className="admin-actions">
              <button
                type="button"
                className="primary"
                onClick={(event) => {
                  setConfirmReset(false);
                  event.currentTarget.form?.reset();
                  save.mutate({ reset: true });
                }}
              >
                تأیید بازگشت
              </button>
              <button type="button" className="secondary" onClick={() => setConfirmReset(false)}>
                انصراف
              </button>
            </div>
          </div>
        )}
      </form>
      {save.isError && <p role="alert">ذخیره نشد. مقدارها و اتصال را بررسی کنید.</p>}
      {save.isSuccess && <output>محدودیت‌ها ذخیره شدند.</output>}
    </div>
  );
}

export function AdminPassword({ email }: { email: string }) {
  const change = useMutation({
    gcTime: 0,
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form);
      if (data.get("newPassword") !== data.get("repeat"))
        throw new Error("رمزهای جدید یکسان نیستند.");
      await api("admin/auth/change-password", {
        currentPassword: data.get("currentPassword"),
        newPassword: data.get("newPassword"),
      }).catch(() => {
        throw new Error("تغییر رمز انجام نشد. رمز فعلی و اتصال را بررسی کنید.");
      });
      form.reset();
    },
  });
  return (
    <div className="admin-card">
      <h2>تغییر رمز مدیر</h2>
      <p>رمز جدید باید حداقل ۱۲ نویسه داشته باشد. سایر نشست‌های مدیریت بسته می‌شوند.</p>
      <form
        className="admin-stack"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate(event.currentTarget);
        }}
      >
        <label>
          ایمیل مدیر
          <input dir="ltr" type="email" autoComplete="username" value={email} readOnly />
        </label>
        <label>
          رمز فعلی
          <input
            dir="ltr"
            type="password"
            autoComplete="current-password"
            name="currentPassword"
            required
            maxLength={128}
          />
        </label>
        <label>
          رمز جدید مدیر
          <input
            dir="ltr"
            type="password"
            autoComplete="new-password"
            name="newPassword"
            required
            minLength={12}
            maxLength={128}
          />
        </label>
        <label>
          تکرار رمز جدید
          <input
            dir="ltr"
            type="password"
            autoComplete="new-password"
            name="repeat"
            required
            minLength={12}
            maxLength={128}
          />
        </label>
        <div>
          <button type="submit" className="primary" disabled={change.isPending}>
            تغییر رمز مدیر
          </button>
        </div>
        {change.isError && <p role="alert">{change.error.message}</p>}
        {change.isSuccess && <output>رمز مدیریت تغییر کرد.</output>}
      </form>
    </div>
  );
}
