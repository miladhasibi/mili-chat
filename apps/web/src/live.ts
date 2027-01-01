import type { Commands, Events, Message, Outgoing } from "@mili/shared";
import { markSeen, receiveMessage, changeMessage } from "./history.ts";
import { useEffect, useEffectEvent, useState, useMemo } from "react";
import { io, type Socket } from "socket.io-client";
import { refreshConversation } from "./conversations.ts";
import { client } from "./api.ts";
import { notify } from "./notification.ts";

interface Pending {
  payload: Outgoing;
  failed: boolean;
}
type Connection = Socket<Events, Commands>;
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
  const receive = useEffectEvent(async (msg: Message) => {
    receiveMessage(msg);
    if (msg.senderId !== me && msg.conversationId !== current) setIncoming(msg);
    void refreshConversation(msg.conversationId);
    return msg.senderId !== me && notify(me, msg.conversationId, current);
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
      // Changes to older messages and receipts can arrive during an outage.
      for (const queryKey of [["messages"], ["search"]]) {
        client.removeQueries({ queryKey, type: "inactive" });
        void client.invalidateQueries({ queryKey });
      }
    }
    socket
      .on("connect", connected)
      .on("message:created", (msg, handled) => {
        void receive(msg).then(
          (ok) => handled?.(ok),
          () => handled?.(false),
        );
      })
      .on("message:changed", changeMessage)
      .on("message:read", (receipt) => {
        markSeen(receipt);
        void refreshConversation(receipt.conversationId);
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
      receiveMessage(message);
      setOutbox(rest);
    });
  }
  return { online, send, outbox, incoming };
}
