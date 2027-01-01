import type { Commands, Events, Message, Outgoing } from "@mili/shared";
import { pageSize } from "@mili/shared";
import { useEffect, useState, useMemo } from "react";
import { io, type Socket } from "socket.io-client";
import { create } from "zustand";
import { api, client } from "./api.ts";

interface Selection {
  current: string | null;
  jump?: number;
  open: (id: string | null, jump?: number) => void;
}
export const useSelection = create<Selection>((set) => ({
  current: null,
  open: (current, jump) => set({ current, jump }),
}));
interface Pending {
  payload: Outgoing;
  failed: boolean;
}
type Connection = Socket<Events, Commands>;
const key = (id: string) => ["messages", id];
export function merge(id: string, items: Message[]) {
  client.setQueryData<Message[]>(key(id), (old) => {
    const map = new Map((old ?? []).map((item) => [item.id, item]));
    for (const msg of items) map.set(msg.id, msg);
    return [...map.values()].sort((a, b) => a.id - b.id);
  });
}
export function history(id: string, cursor = "") {
  return api<Message[]>(`conversations/${id}/messages${cursor}`);
}
export async function sync(
  id: string,
  latest = client.getQueryData<Message[]>(key(id))?.at(-1)?.id,
) {
  if (!latest) {
    merge(id, await history(id));
    return;
  }
  const newer = await history(id, `?after=${latest}`);
  merge(id, newer);
  if (newer.length === pageSize) await sync(id, newer.at(-1)?.id);
}

export function useLive() {
  const socket = useMemo<Connection>(
    () => io({ autoConnect: false, transports: ["websocket"] }),
    [],
  );
  const [online, setOnline] = useState(false);
  const [outbox, setOutbox] = useState<Pending[]>([]);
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
      const { current } = useSelection.getState();
      if (current)
        void sync(current).catch(() => client.invalidateQueries({ queryKey: key(current) }));
    }
    function receive(msg: Message) {
      if (useSelection.getState().current === msg.conversationId) merge(msg.conversationId, [msg]);
      void client.invalidateQueries({ queryKey: ["conversations"] });
    }
    socket
      .on("connect", connected)
      .on("message:created", receive)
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
      useSelection.getState().open(null);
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
  return { online, send, outbox };
}
