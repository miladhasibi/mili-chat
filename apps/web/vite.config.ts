import { VitePWA } from "vite-plugin-pwa";
import { copyEmoji } from "./scripts/emoji.ts";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      injectRegister: false,
      injectManifest: {
        globPatterns: [
          "index.html",
          "theme.js",
          "assets/**/*.{js,css,woff2,woff}",
          "*.png",
          "icon.svg",
          "manifest.webmanifest",
        ],
      },
      manifest: {
        id: "/",
        start_url: "/",
        scope: "/",
        display: "standalone",
        dir: "rtl",
        lang: "fa",
        name: "میلی چت",
        short_name: "میلی چت",
        theme_color: "#6048df",
        background_color: "#f5f5fc",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
    react(),
    tailwindcss(),
    {
      name: "local-emoji",
      configureServer() {
        copyEmoji("public/emoji");
      },
      writeBundle() {
        copyEmoji("dist/emoji");
      },
    },
  ],
  server: {
    proxy: {
      "/api": "http://localhost:3000",
      "/socket.io": { target: "http://localhost:3000", ws: true },
    },
  },
});
