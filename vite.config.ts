import { defineConfig } from 'vite';

// Relative base so the build works at https://yukiworks.live/listing-studio/.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 }, // the lazy tagger chunk is ~550 kB
  plugins: [{
    // transformers.js loads the ONNX runtime (26.9 MB) from jsDelivr; the local copy Vite emits is never used,
    // and Cloudflare Pages refuses files over 25 MiB.
    name: 'drop-unused-ort-wasm',
    generateBundle(_, bundle) {
      for (const f of Object.keys(bundle)) if (f.endsWith('.wasm')) delete bundle[f];
    },
  }],
});
