import { defineConfig } from 'vite';
import { resolve } from 'path';

const rootDir = import.meta.dirname ?? process.cwd();

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        content: resolve(rootDir, 'src/content/index.ts'),
        background: resolve(rootDir, 'src/background/service-worker.ts'),
        mic: resolve(rootDir, 'src/mic/mic.ts'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name].[ext]',
        format: 'es',
      },
    },
  },
  plugins: [
    {
      name: 'bundle-content-iife',
      async writeBundle() {
        const { rolldown } = await import('rolldown');
        const bundle = await rolldown({
          input: resolve(rootDir, 'src/content/index.ts'),
        });
        await bundle.write({
          file: resolve(rootDir, 'dist/content.js'),
          format: 'iife',
          codeSplitting: false,
        });
        await bundle.close();
      },
    },
  ],
});
