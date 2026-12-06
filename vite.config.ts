import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      /**
       * The Pages Functions live in `functions/` and only exist when something is
       * serving them - `npm run serve` runs them on 8788. The dev server has no
       * functions of its own, so without this every write in development (the
       * suggestion box, the customer records, the panel) answers with the SPA
       * shell and looks like a broken feature.
       *
       * It only forwards when that server is running; otherwise the request
       * fails and the UI says so.
       */
      "/api": {
        target: "http://localhost:8788",
        changeOrigin: true,
      },
    },
  },
});
