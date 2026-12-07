import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxy = { '/api/v1': 'http://127.0.0.1:3000' };

export default defineConfig(({ mode }) => ({
  publicDir: mode === 'telegram' ? 'telegram-public' : 'public',
  plugins: [react(), mode === 'telegram' && {
    name: 'telegram-mini-app-sdk',
    transformIndexHtml(html) {
      return { html: html.replace(/QuizBattel/g, 'Quiz Battle'), tags: [{ tag: 'script', attrs: { src: 'https://telegram.org/js/telegram-web-app.js' }, injectTo: 'head-prepend' as const }] };
    },
  }],
  server: { port: 5173, strictPort: true, proxy },
  preview: { proxy },
}));
