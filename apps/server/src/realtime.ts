import type { Server as HttpServer } from "node:http";
import {
  type Events,
  type Commands,
  type Receipt,
  type Message,
  type MessageChange,
  outgoingSchema,
} from "@mili/shared";
import { Server } from "socket.io";
import * as v from "valibot";
import { getSession, identity, changes } from "./auth.ts";
import { save } from "./chat.ts";
import { pushUnread } from "./push.ts";
import { config } from "./config.ts";

export function realtime(server: HttpServer) {
  const io = new Server<Commands, Events, Record<string, never>, { id: string; sessionId: string }>(
    server,
    {
      maxHttpBufferSize: 32_768,
      serveClient: false,
      allowRequest: (req, done) => done(null, req.headers.origin === config.APP_ORIGIN),
    },
  );
  function deliver(recipient: string, item: Message) {
    const handled = new Set<string>();
    for (const id of io.sockets.adapter.rooms.get(recipient) ?? []) {
      const tab = io.sockets.sockets.get(id);
      tab?.timeout(1500).emit("message:created", item, (error, notified) => {
        if (!error && notified) handled.add(tab.data.sessionId);
      });
    }
    if (recipient !== item.senderId)
      void pushUnread(recipient, item, handled).catch(() => console.warn("Push delivery failed"));
  }
  io.use((socket, next) => {
    void getSession(new Headers({ cookie: socket.handshake.headers.cookie ?? "" }))
      .then((active) => {
        if (!active) return next(new Error("unauthorized"));
        socket.data.id = active.user.id;
        socket.data.sessionId = active.session.id;
        return next();
      })
      .catch(() => next(new Error("service unavailable")));
  });
  changes.on("session", (id: string) => io.in(`session:${id}`).disconnectSockets(true));
  changes.on("user", (id: string) => io.in(id).disconnectSockets(true));
  changes.on("limits", () => io.emit("limits:changed"));
  changes.on("read", (users: string[], receipt: Receipt) =>
    io.to(users).emit("message:read", receipt),
  );
  changes.on("changed", (users: string[], change: MessageChange) => {
    if (users.length) io.to(users).emit("message:changed", change);
  });
  io.on("connection", (socket) => {
    const user = socket.data.id;
    const headers = new Headers({ cookie: socket.handshake.headers.cookie ?? "" });
    void socket.join([user, `session:${socket.data.sessionId}`]);
    const valid = async () => (await identity(headers))?.id === user;
    const timer = setInterval(() => {
      void valid()
        .then((ok) => {
          if (!ok) socket.disconnect(true);
        })
        .catch(() => socket.disconnect(true));
    }, 30_000);
    socket.on("disconnect", () => clearInterval(timer));
    let windowStart = Date.now();
    let count = 0;
    socket.on("message:send", async (data, ack) => {
      if (typeof ack !== "function") return;
      if (Date.now() - windowStart > 10000) {
        windowStart = Date.now();
        count = 0;
      }
      count += 1;
      const input = v.safeParse(outgoingSchema, data);
      if (!input.success || count > 40) return ack(null);
      try {
        if (!(await valid())) {
          socket.disconnect(true);
          return;
        }
        const result = await save(user, input.output);
        if (!result) return ack(null);
        for (const { user: recipient, item } of result.deliveries) {
          if (!item) continue;
          deliver(recipient, item);
        }
        return ack(result.message);
      } catch (error) {
        console.error("Delivery failed", error instanceof Error ? error.name : "unknown");
        return ack(null);
      }
    });
  });
}
