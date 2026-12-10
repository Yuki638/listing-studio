# Listing Studio

Turn property listing photos into a captioned tour video, entirely in the browser.

**Live demo:** https://yuki638.github.io/listing-studio/

![Listing Studio: a camera move drawn over a print on the editing bench](case/cover.jpg)

Case study: [CASE-STUDY.md](CASE-STUDY.md) · Design references: [REFERENCES.md](REFERENCES.md)

Styled as a darkroom and film editor's bench. Prints develop onto a film strip, each shot's camera move is drawn over the photo, and the film plays like a projector.

1. **Add photos.** Drop JPG, PNG or WebP files, or load the bundled sample listing.
2. **Tag rooms with AI.** A CLIP model runs in the browser through [transformers.js](https://github.com/huggingface/transformers.js) and labels each room. You can change any label by hand.
3. **Arrange the shots.** Drag frames along the strip (or select one and press Alt + ←/→), cut into tour order, pick a camera move and write a caption for each shot.
4. **Render.** Canvas Ken-Burns moves, crossfades and captions are recorded with `MediaRecorder` into a 1280×720 WebM file.
5. **Export a shot brief.** A JSON and plain-text brief describing each shot's camera move, for image-to-video tools such as Google Flow or Veo.

No backend, no account and no API key. Photos never leave the device. The only network download is the CLIP model, fetched once from the Hugging Face Hub when you choose to tag.

## Develop

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit tests for ordering, timeline and brief generation
npm run build
```

Stack: Vite, TypeScript (no framework), transformers.js, Canvas 2D, SVG, MediaRecorder. Fonts: Bodoni Moda, Hanken Grotesk and Martian Mono (via Fontsource).

The sample photos are AI-generated images of a fictional apartment.

---

A Yuki Works showcase project, not client work. Made by Yuki Works.
