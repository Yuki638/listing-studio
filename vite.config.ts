import { defineConfig } from 'vite';

// Relative base so the build works at https://yuki638.github.io/listing-studio/ on GitHub Pages.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 }, // the lazy tagger chunk is ~550 kB
});
