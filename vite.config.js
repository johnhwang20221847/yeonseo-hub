import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { adminApiPlugin } from './server/vite-admin-plugin.js';

export default defineConfig({
  plugins: [react(), adminApiPlugin()],
  build: {
    rollupOptions: {
      // 메인 사이트(index.html)와 관리자 페이지(admin.html)를 따로 빌드
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
      },
    },
  },
});
