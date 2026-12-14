import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { rolldownOptions: { input: ['index.html', 'privacy.html'] } },
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: ['..'] },
    proxy: { '/api': { target: process.env.CHROIA_API ?? 'http://localhost:8787', changeOrigin: false } },
  },
  test: { environment: 'jsdom', setupFiles: './src/test-setup.ts', css: false },
})
