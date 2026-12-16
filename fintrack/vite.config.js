import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 8080,
    host: "localhost",
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
