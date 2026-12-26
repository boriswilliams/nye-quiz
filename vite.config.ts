import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

// Phones and admin are built separately, so the phone site never contains admin code.
export default defineConfig(({ mode }) => {
  const page = mode === 'admin' ? 'admin' : 'player';
  return {
    root: `src/client/${page}`,
    base: '/',
    plugins: [react()],
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { outDir: path.resolve(process.env.QUIZ_DIST ?? 'dist', page), emptyOutDir: true, target: ['es2019', 'safari13', 'chrome80'] },
  };
});
