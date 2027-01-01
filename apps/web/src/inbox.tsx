import { Attachment } from "./attachments.tsx";
import { MessageText } from "./emoji.tsx";
import { Results } from "./results.tsx";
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
      <Search value={input} change={setInput} label="جست‌وجوی کاربر و پیام" />
      <div className="contacts">
        {query && (
          <Results
            query={query}
            choose={(hit) => {
              setInput("");
              open(hit.conversationId, hit.id);
            }}
          />
        )}
        {[chats, users, create].some((q) => q.isError) ? (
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

interface ThreadProps {
  room: Conversation;
  me: Profile;
  live: ReturnType<typeof useLive>;
}
function Thread({ room, me, live }: ThreadProps) {
  const { id } = room;
  const { open, jump } = useSelection();
  const [reply, setReply] = useState<Message>();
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
        if (el && !jump) el.scrollTop += el.scrollHeight - height;
      });
    },
  });
  const navigating = useRef(false);
  const fetchOlder = older.mutate;
  useEffect(() => {
    navigating.current = Boolean(jump);
    if (!jump || !rows.length) return;
    const target = document.getElementById(`msg-${jump}`);
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.animate([{ boxShadow: "0 0 0 4px #f1b322" }, { boxShadow: "none" }], {
        duration: 1800,
      });
      open(id);
    } else if (!start && !older.isPending && !older.isError) fetchOlder();
  }, [id, open, rows.length, jump, start, older.isPending, older.isError, fetchOlder]);
  const pending = live.outbox.filter(
    (item) =>
      item.payload.conversationId === id &&
      !rows.some((msg) => msg.clientId === item.payload.clientId),
  );
  const last = rows.at(-1)?.id;

  useEffect(() => {
    const element = timeline.current;
    if (element && !navigating.current) element.scrollTop = element.scrollHeight;
  }, [last, pending.length]);
  return (
    <>
      <ThreadHeader room={room} />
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
            {msg.replyId && (
              <button type="button" className="quote" onClick={() => open(id, msg.replyId)}>
                {msg.quote}
              </button>
            )}
            {msg.attachmentId ? <Attachment msg={msg} /> : <MessageText text={msg.text} />}
            <button
              type="button"
              className="respond"
              aria-label="پاسخ"
              onClick={() => {
                setReply(msg);
                document.querySelector("textarea")?.focus();
              }}
            >
              <Icon name="reply" />
            </button>
            <time title={new Date(msg.sentAt).toLocaleString("fa-IR")}>
              {clock.format(new Date(msg.sentAt))}
            </time>
          </article>
        ))}
        {pending.map((item) => (
          <article className="mine bubble" key={item.payload.clientId}>
            <MessageText text={item.payload.text} />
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
      <SendBox room={room} live={live} reply={reply} clear={() => setReply(undefined)} />
    </>
  );
}

function ThreadHeader({ room }: { room: Conversation }) {
  const { id, peer } = room;
  const { open } = useSelection();
  const [find, setFind] = useState(false);
  const [term, setTerm] = useState("");
  return (
    <>
      <header>
        <button type="button" className="icon back" aria-label="بازگشت" onClick={() => open(null)}>
          <Icon name="back" />
        </button>
        <Avatar name={peer.name} />
        <b dir="ltr">@{peer.name}</b>
        <button
          type="button"
          aria-label="جست‌وجو در گفت‌وگو"
          className="icon"
          onClick={() => setFind(!find)}
        >
          <Icon name="search" />
        </button>
      </header>
      {find && (
        <div className="finder">
          <Search label="جست‌وجو در این چت" value={term} change={setTerm} />
          {term.trim() && (
            <Results
              query={term.trim()}
              room={id}
              choose={(hit) => {
                setFind(false);
                open(id, hit.id);
              }}
            />
          )}
        </div>
      )}
    </>
  );
}

function SendBox({
  reply,
  live,
  room,
  clear,
}: Omit<ThreadProps, "me"> & { reply?: Message; clear: () => void }) {
  return (
    <>
      {reply && (
        <div className="reply-bar">
          <Icon name="reply" />
          <span dir="auto" className="truncate">
            {reply.text}
          </span>
          <button type="button" aria-label="لغو پاسخ" onClick={clear}>
            <Icon name="close" />
          </button>
        </div>
      )}
      <Composer
        room={room.id}
        disabled={!live.online}
        send={(text, attachmentId) => {
          live.send({
            text,
            replyId: reply?.id,
            attachmentId,
            clientId: crypto.randomUUID(),
            conversationId: room.id,
          });
          clear();
        }}
      />
    </>
  );
}
