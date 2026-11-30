import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: {
      // 本地开发：API 由 `npm run dev:api`（wrangler pages dev）提供
      '/api': 'http://127.0.0.1:8788',
    },
  },
})
