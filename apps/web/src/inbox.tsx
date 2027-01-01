import type { Conversation, Profile, Message } from "@mili/shared";
import { pageSize } from "@mili/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, client } from "./api.ts";
import { Avatar, Composer, Layout, Search } from "./chat.tsx";
import { Icon } from "./icons.tsx";
import { history, merge, sync, useLive, useSelection } from "./live.ts";

const clock = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });

export function Inbox({ me }: { me: Profile }) {
  const live = useLive();
  const { current, open } = useSelection();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 220);
    return () => clearTimeout(timer);
  }, [input]);
  const users = useQuery({
    queryKey: ["users", query],
    queryFn: () => api<Profile[]>(`users?q=${encodeURIComponent(query)}`),
    enabled: Boolean(query),
  });
  const chats = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api<Conversation[]>("conversations"),
  });
  const create = useMutation({
    mutationFn: (userId: string) => api<{ id: string }>("conversations", { userId }),
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: ["conversations"] });
      setInput("");
      open(id);
    },
  });
  const currentChat = chats.data?.find((row) => row.id === current);
  const sidebar = (
    <>
      <Search value={input} change={setInput} label="جست‌وجوی نام کاربری" />
      <div className="contacts">
        {chats.isError || users.isError || create.isError ? (
          <p className="notice" role="alert">
            دریافت اطلاعات انجام نشد.
          </p>
        ) : null}
        {query ? (
          <>
            {users.data?.map((user) => (
              <button
                type="button"
                className="contact"
                key={user.id}
                onClick={() => create.mutate(user.id)}
              >
                <Avatar name={user.name} />
                <b dir="ltr">@{user.name}</b>
              </button>
            ))}
            {users.data?.length === 0 && <p className="notice">کاربری پیدا نشد.</p>}
          </>
        ) : (
          <>
            {chats.isPending && <p className="notice">در حال بارگذاری…</p>}
            {chats.data?.length === 0 && (
              <p className="notice">برای شروع، نام کاربری دوستتان را جست‌وجو کنید.</p>
            )}
            {chats.data?.map((row) => (
              <button
                type="button"
                className={`contact ${current === row.id ? "selected" : ""}`}
                key={row.id}
                onClick={() => open(row.id)}
              >
                <Avatar name={row.peer.name} />
                <span>
                  <b dir="ltr">{row.peer.name}</b>
                  <small dir="auto">{row.lastText || "شروع گفت‌وگو"}</small>
                </span>
                {row.lastAt && <time>{clock.format(new Date(row.lastAt))}</time>}
              </button>
            ))}
          </>
        )}
      </div>
    </>
  );
  return (
    <Layout me={me} sidebar={sidebar} offline={!live.online}>
      {currentChat && <Thread key={currentChat.id} room={currentChat} me={me} live={live} />}
    </Layout>
  );
}

function Thread({
  room,
  me,
  live,
}: {
  room: Conversation;
  me: Profile;
  live: ReturnType<typeof useLive>;
}) {
  const { id, peer } = room;
  const { open } = useSelection();
  const timeline = useRef<HTMLDivElement>(null);
  const messages = useQuery({
    queryKey: ["messages", id],
    queryFn: async () => {
      await sync(id);
      return client.getQueryData<Message[]>(["messages", id]) ?? [];
    },
    refetchOnMount: "always",
  });
  const rows = messages.data ?? [];
  const [start, setStart] = useState(false);
  const older = useMutation({
    mutationFn: async () => {
      const before = rows[0]?.id;
      if (!before) return;
      const earlier = await history(id, `?before=${before}`);
      const el = timeline.current;
      const height = el?.scrollHeight ?? 0;
      merge(id, earlier);
      if (earlier.length < pageSize) setStart(true);
      requestAnimationFrame(() => {
        if (el) el.scrollTop += el.scrollHeight - height;
      });
    },
  });
  const pending = live.outbox.filter(
    (item) =>
      item.payload.conversationId === id &&
      !rows.some((msg) => msg.clientId === item.payload.clientId),
  );
  const last = rows.at(-1)?.id;
  useEffect(() => {
    const element = timeline.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [last, pending.length]);
  return (
    <>
      <header>
        <button type="button" className="icon back" aria-label="بازگشت" onClick={() => open(null)}>
          <Icon name="back" />
        </button>
        <Avatar name={peer.name} />
        <b dir="ltr">@{peer.name}</b>
      </header>
      <div className="timeline" ref={timeline}>
        {messages.isError && (
          <button type="button" className="notice m-auto" onClick={() => void messages.refetch()}>
            خطا در دریافت پیام‌ها. دوباره تلاش کنید.
          </button>
        )}
        {rows.length >= pageSize && !start && (
          <button
            type="button"
            className="notice mx-auto"
            disabled={older.isPending}
            onClick={() => older.mutate()}
          >
            پیام‌های قبلی
          </button>
        )}
        {!messages.isPending && !messages.isError && !rows.length && (
          <p className="notice m-auto">اولین پیام را بفرستید.</p>
        )}
        {rows.map((msg) => (
          <article
            key={msg.id}
            id={`msg-${msg.id}`}
            className={`bubble ${msg.senderId === me.id ? "mine" : ""}`}
          >
            <div dir="auto">{msg.text}</div>
            <time title={new Date(msg.sentAt).toLocaleString("fa-IR")}>
              {clock.format(new Date(msg.sentAt))}
            </time>
          </article>
        ))}
        {pending.map((item) => (
          <article className="mine bubble" key={item.payload.clientId}>
            <div dir="auto">{item.payload.text}</div>
            {item.failed ? (
              <button
                type="button"
                className="text-xs underline"
                disabled={!live.online}
                onClick={() => live.send(item.payload)}
              >
                ارسال دوباره
              </button>
            ) : (
              <small>در حال ارسال…</small>
            )}
          </article>
        ))}
      </div>
      <Composer
        disabled={!live.online}
        send={(text) => live.send({ text, clientId: crypto.randomUUID(), conversationId: id })}
      />
    </>
  );
}
