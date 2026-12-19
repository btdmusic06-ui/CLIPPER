import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

const apiProxy = {
  '/auth': 'http://127.0.0.1:8000',
  '/projects': 'http://127.0.0.1:8000',
  '/api': 'http://127.0.0.1:8000',
  '/health': 'http://127.0.0.1:8000',
  '/publishing': 'http://127.0.0.1:8000',
  '/assets': 'http://127.0.0.1:8000',
  '/favicon.ico': 'http://127.0.0.1:8000',
};

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      sourcemap: false,
      rollupOptions: {
        input: { index: resolve('src/main/index.ts') },
        output: { format: 'es' },
      },
    },
    resolve: {
      alias: { '@shared': resolve('src/shared') },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      sourcemap: false,
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
    resolve: {
      alias: { '@shared': resolve('src/shared') },
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared'),
      },
    },
    publicDir: resolve('src/renderer/public'),
    build: {
      sourcemap: false,
      rollupOptions: {
        input: { index: resolve('src/renderer/index.html') },
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5273,
      strictPort: true,
      proxy: apiProxy,
    },
  },
});
