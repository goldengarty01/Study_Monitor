import fs from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

/* The island game lives in public/island as plain HTML/JS (three.js, MediaPipe, its own Supabase copy) and is
   served and built as is. This plugin only:
     - opens /island/ as the game's own page (not the React app),
     - gives the game its Supabase settings at /island/js/config.js, from .env.local (one place for your keys),
     - sends old email links (/home.html, /parent.html, /auth.html) to the new pages. */
function island(env) {
  const config = `window.FOCUS_CONFIG = ${JSON.stringify({ supabaseUrl: env.VITE_SUPABASE_URL, supabaseAnonKey: env.VITE_SUPABASE_PUBLISHABLE_KEY })};\n`;
  return {
    name: "focus-island",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [pathname, query] = req.url.split("?");
        const q = query ? `?${query}` : "";
        const old = { "/home.html": "/home", "/parent.html": "/parent", "/auth.html": "/auth", "/index.html": "/", "/island": "/island/" }[pathname];
        if (old) { res.statusCode = 302; res.setHeader("Location", old + q); return res.end(); }
        if (pathname === "/island/js/config.js") { res.setHeader("Content-Type", "text/javascript"); return res.end(config); }
        if (pathname === "/island/") req.url = `/island/index.html${q}`;
        next();
      });
    },
    closeBundle() {
      fs.writeFileSync(path.resolve(import.meta.dirname, "dist", "island", "js", "config.js"), config);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "VITE_");
  return {
    plugins: [react(), island(env)],
    // Same address as before, so Supabase's allowed redirect URLs (http://localhost:8780/**) keep working
    server: { port: 8780, strictPort: true, open: true },
    preview: { port: 8780, strictPort: true },
    build: { chunkSizeWarningLimit: 700 },   // React + Supabase in one file is ~500 KB (~145 KB compressed)
    // Only prepare packages for the React app: the island game (public/island) loads its own files as they are
    optimizeDeps: { entries: ["index.html"] },
  };
});
