import { existsSync } from "node:fs";
import { config } from "./config.ts";
import { bodyLimit } from "hono/body-limit";
import { scheduleCleanup } from "./media.ts";
import { admin } from "./admin.ts";
import { chat } from "./chat.ts";
import { realtime } from "./realtime.ts";
import { initializePush } from "./push.ts";
import { Server } from "node:http";
import { access } from "./auth.ts";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { healthy, initialize } from "./services.ts";

await initialize();
await initializePush();
scheduleCleanup();
const app = new Hono();
app.use(
  secureHeaders({
    referrerPolicy: "no-referrer",
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'", config.APP_ORIGIN.replace(/^http/u, "ws")],
      imgSrc: ["'self'", "data:", "blob:"],
      mediaSrc: ["'self'", "blob:"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
    },
  }),
);
const smallBody = bodyLimit({ maxSize: 16 * 1024 });
app.use("/api/auth/*", smallBody);
app.use("/api/admin/*", smallBody);
app.use("/api/conversations", smallBody);
app.use("/api/conversations/:id/read", smallBody);
app.use("/api/conversations/:id/messages/:messageId", smallBody);
app.use("/api/invitations/*", smallBody);
app.use("/api/push/*", smallBody);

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
app.route("/api/admin", admin);
app.route("/api", chat);
app.all("/api/*", (c) => c.notFound());
if (existsSync("./public/index.html")) {
  app.use("*", serveStatic({ root: "./public" }));
  app.get("/admin/", (c) => c.redirect("/admin"));
  app.get("/admin", serveStatic({ path: "./public/index.html" }));
  app.get("/chat/:id", serveStatic({ path: "./public/index.html" }));
  app.get("/invite/:token", serveStatic({ path: "./public/index.html" }));
}
const server = serve({ fetch: app.fetch, port: 3000 });
if (server instanceof Server) realtime(server);
