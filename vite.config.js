import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// pdfjs-dist v4 ships modern ESM (top-level await, private fields), so we
// target ES2022 for both the dev pre-bundler and the production build.
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
});
