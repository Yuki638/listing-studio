import { defineConfig } from 'vite';

// Relative base so the build works at https://yukiworks.live/listing-studio/.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 }, // the lazy tagger chunk is ~550 kB
});
