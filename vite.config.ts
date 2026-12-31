import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { pwa } from './scripts/pwa'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), pwa()],
  server: {
    port: 3000,
    open: true
  }
})
