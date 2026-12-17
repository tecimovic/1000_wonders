import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

// Zigbee Wars, a game (placeholder for now). Served at /sw/.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/sw/',
  plugins: [vue()],
  build: {
    outDir: '../dist/sw',
    emptyOutDir: true
  }
})
