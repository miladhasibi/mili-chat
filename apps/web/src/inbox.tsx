import { Attachment } from "./attachments.tsx";
import { MessageText } from "./emoji.tsx";
import { Results } from "./results.tsx";
import type { Conversation, Profile, Message } from "@mili/shared";
import { pageSize } from "@mili/shared";
import { useMutation, useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, client } from "./api.ts";
import { Avatar, Composer, Layout, Search } from "./chat.tsx";
import { Icon } from "./icons.tsx";
import { useLive } from "./live.ts";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useConversations, conversationQuery } from "./conversations.ts";
import { useHistory } from "./history.ts";
import { PageStatus, VirtualList } from "./virtual-list.tsx";
import { MessageActions } from "./message-actions.tsx";
import { useReadReceipts } from "./receipts.ts";
import { clearNotifications, isConversation } from "./notification.ts";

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
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function onClick(event: MessageEvent<{ type?: string; id?: unknown }>) {
      if (event.data?.type === "open-chat" && isConversation(event.data.id)) open(event.data.id);
    }
    navigator.serviceWorker.addEventListener("message", onClick);
    return () => navigator.serviceWorker.removeEventListener("message", onClick);
  }, [open]);
  useEffect(() => {
    if (!current) return;
    function exitChat(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        document.fullscreenElement ||
        document.querySelector("dialog[open]")
      )
        return;
      open(null);
    }
    window.addEventListener("keydown", exitChat);
    return () => window.removeEventListener("keydown", exitChat);
  }, [current, open]);
  const chats = useConversations();
  const conversations = useMemo(
    () => chats.data?.pages.flatMap((page) => page.conversations) ?? [],
    [chats.data],
  );
  const selected = conversations.find((row) => row.id === current);
  const detail = useQuery({
    ...conversationQuery(current ?? ""),
    enabled: Boolean(current && !selected && !chats.isPending),
  });
  const currentChat = current && (selected ?? detail.data);
  const live = useLive(me.id, current);
  const total = chats.data?.pages[0]?.totalUnread ?? 0;
  const alertChat = conversations.find(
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
    if (current && currentChat === null && !detail.isFetching)
      void navigate({ to: "/", replace: true });
  }, [current, currentChat, detail.isFetching, navigate]);
  return (
    <>
      <Layout
        me={me}
        badge={<Unread count={total} />}
        sidebar={
          <Sidebar
            input={input}
            setInput={setInput}
            chats={chats}
            conversations={conversations}
            current={current}
            open={open}
          />
        }
        offline={!live.online}
      >
        {currentChat && (
          <Thread
            key={currentChat.id}
            room={currentChat}
            me={me}
            live={live}
            otherUnread={Math.max(0, total - currentChat.unreadCount)}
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
  conversations,
  current,
  open,
}: {
  input: string;
  setInput: (s: string) => void;
  chats: ReturnType<typeof useConversations>;
  conversations: Conversation[];
  current?: string;
  open: Open;
}) {
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 220);
    return () => clearTimeout(timer);
  }, [input]);
  const users = useInfiniteQuery({
    queryKey: ["users", query],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      api<Profile[]>(
        `users?${new URLSearchParams({ q: query, after: pageParam })}`,
        undefined,
        signal,
      ),
    getNextPageParam: (items) => (items.length === pageSize ? items.at(-1)?.name : undefined),
    enabled: Boolean(query),
  });
  const profiles = users.data?.pages.flat() ?? [];
  const create = useMutation({
    mutationFn: (userId: string) => api<{ id: string }>("conversations", { userId }),
    onSuccess: ({ id }) => {
      void client.invalidateQueries({ queryKey: ["conversations"] });
      open(id);
    },
  });
  return (
    <>
      <Search value={input} change={setInput} label="جست‌وجوی کاربر و پیام" />
      {create.isError && (
        <p className="notice" role="alert">
          شروع گفت‌وگو انجام نشد.
        </p>
      )}
      {query ? (
        <>
          <Results query={query} choose={(hit) => open(hit.conversationId, hit.id)} />
          {users.data && !profiles.length && <p className="notice">کاربری پیدا نشد.</p>}
          <VirtualList
            key={query}
            items={profiles}
            className="contacts"
            estimate={68}
            query={users}
          >
            {(user) => (
              <button type="button" className="contact" onClick={() => create.mutate(user.id)}>
                <Avatar name={user.name} />
                <b dir="ltr">@{user.name}</b>
              </button>
            )}
          </VirtualList>
        </>
      ) : (
        <>
          {chats.data && !conversations.length && (
            <p className="notice">برای شروع، نام کاربری دوستتان را جست‌وجو کنید.</p>
          )}
          <VirtualList className="contacts" items={conversations} estimate={78} query={chats}>
            {(row) => (
              <button
                type="button"
                className={`contact ${current === row.id ? "selected" : ""}`}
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
            )}
          </VirtualList>
        </>
      )}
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
  const [replyId, setReplyId] = useState<number>();
  const [selectedId, setSelectedId] = useState<number>();
  const timeline = useRef<HTMLDivElement>(null);
  const messages = useHistory(id);
  const rows = useMemo(
    () => messages.data?.pages.flatMap((page) => page.items).reverse() ?? [],
    [messages.data],
  );
  const items = useMemo(() => {
    const pending = live.outbox.filter(
      (item) =>
        item.payload.conversationId === id &&
        !rows.some((msg) => msg.clientId === item.payload.clientId),
    );
    return [...rows, ...pending];
  }, [live.outbox, id, rows]);
  // oxlint-disable-next-line react/incompatible-library -- Read the mutable virtualizer directly on every render.
  const list = useVirtualizer({
    count: items.length,
    getScrollElement: () => timeline.current,
    estimateSize: () => 84,
    getItemKey: useCallback(
      (index: number) => {
        const item = items[index];
        return item && "payload" in item ? item.payload.clientId : (item?.id ?? index);
      },
      [items],
    ),
    anchorTo: "end",
    followOnAppend: !jump,
    scrollEndThreshold: 32,
    paddingStart: messages.hasNextPage || messages.isError ? 44 : 16,
    paddingEnd: 16,
    gap: 7,
    overscan: 5,
  });
  const visible = list.getVirtualItems();
  useReadReceipts(timeline, id, live.online, { rows, mounted: list.getVirtualIndexes() });

  const [positioned, setPositioned] = useState(false);
  const last = items.at(-1);
  const pendingId = last && "payload" in last ? last.payload.clientId : undefined;
  useLayoutEffect(() => {
    if (items.length && !jump && (!positioned || pendingId))
      list.scrollToEnd({ onSettled: () => setPositioned(true) });
  }, [items.length, jump, pendingId, list, positioned]);

  const { hasNextPage, fetchNextPage, isFetching, isError, isPending } = messages;
  const first = visible[0]?.index;
  useEffect(() => {
    if (isPending || isError) return;
    if (jump) {
      const index = rows.findIndex((msg) => msg.id === jump);
      if (index >= 0) {
        setPositioned(true);
        list.scrollToIndex(index, {
          align: "center",
          onSettled: () => {
            document
              .getElementById(`msg-${jump}`)
              ?.animate([{ boxShadow: "0 0 0 4px #f1b322" }, { boxShadow: "none" }], {
                duration: 1800,
              });
          },
        });
        open(id);
        return;
      }
      if (!hasNextPage || (rows[0] && rows[0].id < jump)) {
        open(id);
        return;
      }
    }
    if (hasNextPage && !isFetching && (jump || (positioned && first === 0) || !rows.length))
      void fetchNextPage();
  }, [
    first,
    positioned,
    id,
    list,
    open,
    rows,
    jump,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isPending,
    isError,
  ]);

  const reply = rows.find((msg) => msg.id === replyId);
  const selected = rows.find((msg) => msg.id === selectedId);
  return (
    <>
      <ThreadHeader room={room} open={open} otherUnread={otherUnread} />
      <div className="timeline" ref={timeline}>
        <div className="virtual-space" style={{ height: list.getTotalSize() }}>
          <PageStatus query={messages} />
          {!messages.isPending && !messages.isError && !items.length && !hasNextPage && (
            <p className="notice">اولین پیام را بفرستید.</p>
          )}
          {visible.map((row) => {
            const item = items[row.index];
            if (!item) return null;
            return (
              <div
                key={row.key}
                className="virtual-row"
                data-index={row.index}
                ref={list.measureElement}
                style={{ transform: `translateY(${row.start}px)` }}
              >
                {"payload" in item ? (
                  <PendingBubble item={item} live={live} />
                ) : (
                  <Bubble
                    msg={item}
                    mine={item.senderId === me.id}
                    reply={setReplyId}
                    select={setSelectedId}
                    open={open}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {selected && (
        <MessageActions
          key={selected.id}
          message={selected}
          mine={selected.senderId === me.id}
          online={live.online}
          close={() => setSelectedId(undefined)}
        />
      )}
      <SendBox room={room} live={live} reply={reply} clear={() => setReplyId(undefined)} />
    </>
  );
}

function PendingBubble({
  item,
  live,
}: {
  item: ThreadProps["live"]["outbox"][number];
  live: ThreadProps["live"];
}) {
  return (
    <article className="mine bubble">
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
  );
}

function Bubble({
  msg,
  mine,
  select,
  reply,
  open,
}: {
  msg: Message;
  mine: boolean;
  reply: (id: number) => void;
  select: (id: number) => void;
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
          disabled={!msg.quote}
          onClick={() => open(msg.conversationId, msg.replyId)}
        >
          {msg.quote || "پیام حذف شده است"}
        </button>
      )}
      {msg.attachmentId ? <Attachment msg={msg} /> : <MessageText text={msg.text} />}
      <button
        type="button"
        className="respond"
        aria-label="پاسخ"
        onClick={() => {
          reply(msg.id);
          document.querySelector("textarea")?.focus();
        }}
      >
        <Icon name="reply" />
      </button>
      <div className="message-meta">
        <button
          type="button"
          className="message-options"
          aria-label="گزینه‌های پیام"
          aria-haspopup="dialog"
          onClick={() => select(msg.id)}
        >
          <Icon name="more" />
        </button>
        {msg.editedAt && (
          <time dateTime={msg.editedAt} title={new Date(msg.editedAt).toLocaleString("fa-IR")}>
            ویرایش‌شده در {clock.format(new Date(msg.editedAt))}
          </time>
        )}
        <time dateTime={msg.sentAt} title={new Date(msg.sentAt).toLocaleString("fa-IR")}>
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
  useEffect(() => {
    if (room.unreadCount === 0) void clearNotifications(id);
  }, [id, room.unreadCount]);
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
          aria-label={find ? "بستن جست‌وجو" : "جست‌وجو در گفت‌وگو"}
          aria-expanded={find}
          className="icon"
          onClick={() => setFind(!find)}
        >
          <Icon name={find ? "close" : "search"} />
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
