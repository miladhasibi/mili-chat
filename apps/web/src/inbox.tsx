import { Attachment } from "./attachments.tsx";
import { MessageText } from "./emoji.tsx";
import { Results } from "./results.tsx";
import type { Conversation, Profile, Message } from "@mili/shared";
import { pageSize } from "@mili/shared";
import { useMutation, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, client } from "./api.ts";
import { Avatar, Composer, Layout, Search } from "./chat.tsx";
import { Icon } from "./icons.tsx";
import { history, merge, sync, useLive } from "./live.ts";
import { useReadReceipts } from "./receipts.ts";

const clock = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });
const digits = new Intl.NumberFormat("fa-IR");
type Open = (id: string | null, message?: number) => void;

function Unread({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="unread" aria-label={`${digits.format(count)} پیام خوانده‌نشده`}>
      {digits.format(count)}
    </span>
  );
}

export function Inbox({ me, current }: { me: Profile; current?: string }) {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [target, setTarget] = useState<{ id: string; message: number }>();
  const open = useCallback<Open>(
    (id, message) => {
      setInput("");
      setTarget(id && message ? { id, message } : undefined);
      if (!id) void navigate({ to: "/" });
      else if (current !== id)
        void navigate({ to: "/chat/$conversationId", params: { conversationId: id } });
    },
    [current, navigate],
  );
  const chats = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api<Conversation[]>("conversations"),
  });
  const currentChat = chats.data?.find((row) => row.id === current);
  const live = useLive(me.id, currentChat?.id);
  const total = chats.data?.reduce((sum, row) => sum + row.unreadCount, 0) ?? 0;
  const alertChat = chats.data?.find(
    (row) => row.id === live.incoming?.conversationId && row.id !== current && row.unreadCount > 0,
  );
  useEffect(() => {
    const { title } = document;
    if (total) document.title = `(${digits.format(total)}) ${title}`;
    return () => {
      document.title = title;
    };
  }, [total]);
  useEffect(() => {
    if (current && !currentChat && chats.isSuccess && !chats.isFetching)
      void navigate({ to: "/", replace: true });
  }, [current, currentChat, chats.isSuccess, chats.isFetching, navigate]);
  return (
    <>
      <Layout
        me={me}
        badge={<Unread count={total} />}
        sidebar={
          <Sidebar input={input} setInput={setInput} chats={chats} current={current} open={open} />
        }
        offline={!live.online}
      >
        {currentChat && (
          <Thread
            key={currentChat.id}
            room={currentChat}
            me={me}
            live={live}
            otherUnread={total - currentChat.unreadCount}
            open={open}
            jump={target?.id === currentChat.id ? target.message : undefined}
          />
        )}
      </Layout>
      <div aria-live="polite">
        {alertChat && (
          <button type="button" className="new-message" onClick={() => open(alertChat.id)}>
            <Icon name="chat" />
            <span>
              پیام جدید از <bdi dir="ltr">@{alertChat.peer.name}</bdi>
            </span>
            <Unread count={alertChat.unreadCount} />
          </button>
        )}
      </div>
    </>
  );
}

function Sidebar({
  input,
  setInput,
  chats,
  current,
  open,
}: {
  input: string;
  setInput: (s: string) => void;
  chats: UseQueryResult<Conversation[]>;
  current?: string;
  open: Open;
}) {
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
  const create = useMutation({
    mutationFn: (userId: string) => api<{ id: string }>("conversations", { userId }),
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: ["conversations"] });
      open(id);
    },
  });
  return (
    <>
      <Search value={input} change={setInput} label="جست‌وجوی کاربر و پیام" />
      <div className="contacts">
        {query && <Results query={query} choose={(hit) => open(hit.conversationId, hit.id)} />}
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
                <span className="contact-meta">
                  {row.lastAt && <time>{clock.format(new Date(row.lastAt))}</time>}
                  <Unread count={row.unreadCount} />
                </span>
              </button>
            ))}
          </>
        )}
      </div>
    </>
  );
}

interface ThreadProps {
  room: Conversation;
  me: Profile;
  live: ReturnType<typeof useLive>;
}
interface Navigation {
  otherUnread: number;
  open: Open;
}
function Thread({
  room,
  me,
  live,
  open,
  jump,
  otherUnread,
}: ThreadProps & Navigation & { jump?: number }) {
  const { id } = room;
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
  useReadReceipts(timeline, id, rows, live.online);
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
  const last = rows.at(-1);
  const following = useRef(true);

  useEffect(() => {
    const element = timeline.current;
    if (
      element &&
      !navigating.current &&
      (following.current || last?.senderId === me.id || pending.length)
    )
      element.scrollTop = element.scrollHeight;
  }, [last?.id, last?.senderId, me.id, pending.length]);
  return (
    <>
      <ThreadHeader room={room} open={open} otherUnread={otherUnread} />
      <div
        className="timeline"
        ref={timeline}
        onScroll={(event) => {
          const el = event.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
        }}
      >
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
          <Bubble
            key={msg.id}
            msg={msg}
            mine={msg.senderId === me.id}
            reply={setReply}
            open={open}
          />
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
              <div className="message-meta">
                <Status state="clock" />
              </div>
            )}
          </article>
        ))}
      </div>
      <SendBox room={room} live={live} reply={reply} clear={() => setReply(undefined)} />
    </>
  );
}

function Bubble({
  msg,
  mine,
  reply,
  open,
}: {
  msg: Message;
  mine: boolean;
  reply: (msg: Message) => void;
  open: Open;
}) {
  return (
    <article
      id={`msg-${msg.id}`}
      data-unseen={!mine && !msg.seen ? msg.id : undefined}
      className={`bubble ${mine ? "mine" : ""}`}
    >
      {msg.replyId && (
        <button
          type="button"
          className="quote"
          onClick={() => open(msg.conversationId, msg.replyId)}
        >
          {msg.quote}
        </button>
      )}
      {msg.attachmentId ? <Attachment msg={msg} /> : <MessageText text={msg.text} />}
      <button
        type="button"
        className="respond"
        aria-label="پاسخ"
        onClick={() => {
          reply(msg);
          document.querySelector("textarea")?.focus();
        }}
      >
        <Icon name="reply" />
      </button>
      <div className="message-meta">
        <time title={new Date(msg.sentAt).toLocaleString("fa-IR")}>
          {clock.format(new Date(msg.sentAt))}
        </time>
        {mine && <Status state={msg.seen ? "checks" : "check"} />}
      </div>
    </article>
  );
}

const statuses = { clock: "در انتظار ارسال", check: "ارسال شده", checks: "دیده شده" };
function Status({ state }: { state: keyof typeof statuses }) {
  return (
    <span title={statuses[state]}>
      <Icon name={state} />
      <span className="sr-only">{statuses[state]}</span>
    </span>
  );
}

function ThreadHeader({ room, open, otherUnread }: { room: Conversation } & Navigation) {
  const { id, peer } = room;
  const [find, setFind] = useState(false);
  const [term, setTerm] = useState("");
  return (
    <>
      <header>
        <button type="button" className="icon back" aria-label="بازگشت" onClick={() => open(null)}>
          <Icon name="back" />
          <Unread count={otherUnread} />
        </button>
        <Avatar name={peer.name} />
        <b dir="ltr" className="truncate">
          @{peer.name}
        </b>
        {room.firstUnreadId && (
          <button
            type="button"
            aria-label="رفتن به اولین پیام خوانده‌نشده"
            onClick={() => open(id, room.firstUnreadId ?? undefined)}
          >
            <Unread count={room.unreadCount} />
          </button>
        )}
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
