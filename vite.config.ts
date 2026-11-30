import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      // On Windows the native file watcher sometimes misses quick successive writes (e.g. several edits in a row,
      // or a file rewritten by a script), and the dev server keeps serving an old or half-written module.
      // Polling checks file times instead, which catches every write; the cost is negligible for a project this size.
      usePolling: true,
      interval: 150,
    },
  },
});
