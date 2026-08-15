import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  server: {
    // Honor a harness/CI-assigned port (falls back to Vite's default 5173).
    port: process.env.PORT ? Number(process.env.PORT) : undefined,
    watch: {
      // Docker Desktop on Windows does not forward inotify events across a
      // bind mount, so edits on the host never reach the watcher and HMR looks
      // dead until the container is restarted. Polling is the only thing that
      // works there. Opt in with CHOKIDAR_USEPOLLING=1 (set by compose) so a
      // native host run keeps the cheaper native watcher.
      usePolling: process.env.CHOKIDAR_USEPOLLING === '1',
      interval: 300,
    },
  },
})
