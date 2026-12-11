import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  define: { __CAD_BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
})
