import { defineConfig } from 'vite';

// 开发和预览共用同源代理，保持会话 Cookie 的路径与后端一致。
const proxy = { '/api': { target: process.env.API_TARGET || 'http://127.0.0.1:8080' } };

export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, proxy, strictPort: true },
  preview: { proxy },
});
