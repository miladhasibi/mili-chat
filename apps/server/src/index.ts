import { scheduleCleanup } from "./media.ts";
import { chat } from "./chat.ts";
import { realtime } from "./realtime.ts";
import { Server } from "node:http";
import { access } from "./auth.ts";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { healthy, initialize } from "./services.ts";

await initialize();
scheduleCleanup();
const app = new Hono();
app.use(secureHeaders());
app.use("/api/*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  await next();
});
app.get("/api/health", async (c) => {
  try {
    await healthy();
    return c.json({ ok: true });
  } catch (error) {
    console.error("Service unhealthy", error instanceof Error ? error.name : "unknown");
    return c.json({ ok: false }, 503);
  }
});
app.route("/api", access);
app.route("/api", chat);
app.all("/api/*", (c) => c.notFound());
app.use("*", serveStatic({ root: "./public" }));
app.get("*", serveStatic({ path: "./public/index.html" }));
const server = serve({ fetch: app.fetch, port: 3000 });
if (server instanceof Server) realtime(server);
