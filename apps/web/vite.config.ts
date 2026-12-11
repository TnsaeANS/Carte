import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In dev, the API runs on :3000. In production the API serves this app itself.
    proxy: { "/api": "http://localhost:3000" },
  },
});
