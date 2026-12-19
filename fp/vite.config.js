import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

// Greg's Virtual Fire Pit, a multiplayer joke. Served at /fp/.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/fp/',
  plugins: [vue()],
  build: {
    outDir: '../dist/fp',
    emptyOutDir: true
  }
})
