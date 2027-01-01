import { Upload } from "./attachments.tsx";
import { EmojiButton } from "./emoji.tsx";
import type { Profile } from "@mili/shared";
import { useRef, useState, type ReactNode } from "react";
import { logout } from "./api.ts";
import { Icon } from "./icons.tsx";
import { Brand } from "./brand.tsx";
import { NotificationSettings } from "./notifications.tsx";
import "./chat.css";

export function Avatar({ name }: { name: string }) {
  const hue = (name.charCodeAt(0) * 41 + name.length * 13) % 360;
  return (
    <span className="avatar" style={{ "--hue": hue } as React.CSSProperties}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
export function Empty() {
  return (
    <section className="empty">
      <div className="chat-art">
        <Icon name="chat" />
      </div>
      <h2>گفت‌وگو را شروع کنید</h2>
      <p>یک مکالمه انتخاب کنید یا نام کاربری دوستتان را جست‌وجو کنید.</p>
    </section>
  );
}
export function Layout({
  me,
  sidebar,
  badge,
  children,
  offline,
}: {
  me: Profile;
  sidebar: ReactNode;
  badge: ReactNode;
  children?: ReactNode;
  offline: boolean;
}) {
  return (
    <main className={`shell ${children ? "active" : ""}`}>
      {offline && (
        <output className="offline">اتصال برقرار نیست. پیام‌ها پس از اتصال به‌روز می‌شوند.</output>
      )}
      <aside>
        <header>
          <Brand>{badge}</Brand>
        </header>
        {sidebar}
        <footer>
          <Avatar name={me.name} />
          <b dir="ltr" className="truncate">
            @{me.name}
          </b>
          <NotificationSettings key={me.id} user={me.id} />
          <button
            type="button"
            className="icon"
            aria-label="خروج"
            title="خروج"
            onClick={() => void logout()}
          >
            <Icon name="exit" />
          </button>
        </footer>
      </aside>
      <section className="thread">{children ?? <Empty />}</section>
    </main>
  );
}
export function Search({
  value,
  change,
  label,
}: {
  value: string;
  change: (s: string) => void;
  label: string;
}) {
  return (
    <div className="search">
      <Icon name="search" />
      <input
        dir="auto"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(event) => change(event.target.value)}
        maxLength={100}
      />
      {value && (
        <button type="button" aria-label="پاک کردن" onClick={() => change("")}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
export function Composer({
  room,
  send,
  disabled,
}: {
  room: string;
  send: (text: string, attachmentId?: string) => void;
  disabled: boolean;
}) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  function submit() {
    if (!text.trim() || disabled) return;
    send(text.trim());
    setText("");
  }
  return (
    <div className="compose">
      <Upload room={room} disabled={disabled} send={send} />
      <EmojiButton
        insert={(emoji) => {
          const el = area.current;
          if (!el) return;
          const offset = el.selectionStart;
          const next = text.slice(0, offset) + emoji + text.slice(el.selectionEnd);
          if (next.length > 4000) return;
          setText(next);
          requestAnimationFrame(() =>
            el.setSelectionRange(offset + emoji.length, offset + emoji.length),
          );
        }}
      />
      <textarea
        ref={area}
        rows={1}
        placeholder="پیام بنویسید…"
        aria-label="پیام"
        dir="auto"
        maxLength={4000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing &&
            window.matchMedia("(pointer:fine)").matches
          ) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <button
        type="button"
        className="icon send"
        aria-label="ارسال"
        disabled={disabled || !text.trim()}
        onClick={submit}
      >
        <Icon name="send" />
      </button>
    </div>
  );
}
