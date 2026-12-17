import { defineConfig } from "vite";

const apiPort = Number(process.env.PORT) || 8787;

export default defineConfig({
  server: {
    port: 8080,
    host: "localhost",
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
