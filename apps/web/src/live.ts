import type { Commands, Events, Message, Outgoing, Receipt } from "@mili/shared";
import { pageSize } from "@mili/shared";
import { useEffect, useEffectEvent, useState, useMemo } from "react";
import { io, type Socket } from "socket.io-client";
import { api, client } from "./api.ts";

interface Pending {
  payload: Outgoing;
  failed: boolean;
}
type Connection = Socket<Events, Commands>;
const key = (id: string) => ["messages", id];
export function merge(id: string, items: Message[]) {
  client.setQueryData<Message[]>(key(id), (old) => {
    const map = new Map((old ?? []).map((item) => [item.id, item]));
    // An older history response or send acknowledgement can race a live receipt.
    for (const msg of items) {
      if (!map.get(msg.id)?.seen) map.set(msg.id, msg);
    }
    return [...map.values()].sort((a, b) => a.id - b.id);
  });
}
export function markSeen({ conversationId, messageIds }: Receipt) {
  const ids = new Set(messageIds);
  client.setQueryData<Message[]>(key(conversationId), (rows) =>
    rows?.map((row) => (ids.has(row.id) ? { ...row, seen: true } : row)),
  );
}
export function history(id: string, cursor = "") {
  return api<Message[]>(`conversations/${id}/messages${cursor}`);
}
export async function sync(
  id: string,
  latest = client.getQueryData<Message[]>(key(id))?.at(-1)?.id,
) {
  if (latest === undefined) {
    merge(id, await history(id));
    return;
  }
  const newer = await history(id, `?after=${latest}`);
  merge(id, newer);
  if (newer.length === pageSize) await sync(id, newer.at(-1)?.id);
}

export function useLive(me: string, current?: string) {
  const socket = useMemo<Connection>(
    () => io({ autoConnect: false, transports: ["websocket"] }),
    [],
  );
  const [online, setOnline] = useState(false);
  const [outbox, setOutbox] = useState<Pending[]>([]);
  const [incoming, setIncoming] = useState<Message>();
  useEffect(() => {
    if (!incoming) return;
    const timer = setTimeout(() => setIncoming(undefined), 5500);
    return () => clearTimeout(timer);
  }, [incoming]);
  const receive = useEffectEvent((msg: Message) => {
    if (msg.conversationId === current || client.getQueryData(key(msg.conversationId)))
      merge(msg.conversationId, [msg]);
    if (msg.senderId !== me && msg.conversationId !== current) setIncoming(msg);
    void client.invalidateQueries({ queryKey: ["conversations"] });
  });
  const catchUp = useEffectEvent(() => {
    // Receipts for existing messages may have arrived while disconnected.
    client.removeQueries({ queryKey: ["messages"], type: "inactive" });
    if (!current) return;
    const rows = client.getQueryData<Message[]>(key(current));
    const first = rows?.find((row) => !row.seen);
    void sync(current, first ? first.id - 1 : undefined).catch(() =>
      client.invalidateQueries({ queryKey: key(current) }),
    );
  });
  useEffect(() => {
    const disconnect = () => setOnline(false);
    function offline() {
      socket.disconnect();
      disconnect();
    }
    function reconnect() {
      socket.connect();
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", reconnect);
    function connected() {
      setOnline(true);
      void client.invalidateQueries({ queryKey: ["conversations"] });
      void client.invalidateQueries({ queryKey: ["limits"] });
      catchUp();
    }
    socket
      .on("connect", connected)
      .on("message:created", (msg) => receive(msg))
      .on("message:read", (receipt) => {
        markSeen(receipt);
        void client.invalidateQueries({ queryKey: ["conversations"] });
      })
      .on("limits:changed", () => void client.invalidateQueries({ queryKey: ["limits"] }))
      .on("disconnect", (reason) => {
        disconnect();
        if (reason === "io server disconnect")
          void client.invalidateQueries({ queryKey: ["session"] }).then(() => {
            if (client.getQueryData(["session"])) socket.connect();
          });
      })
      .on("connect_error", (error) => {
        if (error.message === "unauthorized") {
          client.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
          client.setQueryData(["session"], null);
        }
      });
    socket.connect();
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [socket]);
  function send(payload: Outgoing) {
    const rest = (old: Pending[]) =>
      old.filter((item) => item.payload.clientId !== payload.clientId);
    setOutbox((old) => [...rest(old), { payload, failed: false }]);
    socket.timeout(9000).emit("message:send", payload, (error, message) => {
      if (error || !message) {
        setOutbox((old) => [...rest(old), { payload, failed: true }]);
        return;
      }
      merge(payload.conversationId, [message]);
      setOutbox(rest);
    });
  }
  return { online, send, outbox, incoming };
}
