import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

// Zigbee Wars 2.0, a multiplayer game. Served at /zw/.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/zw/',
  plugins: [vue()],
  build: {
    outDir: '../dist/zw',
    emptyOutDir: true
  }
})
