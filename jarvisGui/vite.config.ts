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
  },
})
