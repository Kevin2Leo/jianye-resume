import { defineConfig } from 'vite'

const proxy = { '/api': { target: process.env.API_TARGET || 'http://127.0.0.1:8080' } }

export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, proxy, strictPort: true },
  preview: { proxy }
})
