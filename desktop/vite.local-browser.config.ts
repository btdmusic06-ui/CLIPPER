import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve('src/renderer'),
  base:'/local-studio/',
  plugins:[react()],
  resolve:{alias:{'@':resolve('src/renderer/src'),'@shared':resolve('src/shared')}},
  publicDir:resolve('src/renderer/public'),
  build:{outDir:resolve('out/local-browser'),emptyOutDir:true,sourcemap:false,rollupOptions:{input:resolve('src/renderer/local-browser.html')}},
});
