import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  plugins: [
    {
      name: 'exclude-public-zip',
      closeBundle() {
        const zipOut = path.resolve(process.cwd(), 'dist', 'zip');
        if (fs.existsSync(zipOut)) {
          fs.rmSync(zipOut, { recursive: true, force: true });
        }
      },
    },
  ],
  server: {
    host: true,
    port: 5173,
  },
});
