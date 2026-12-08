# Listing Studio: case study

**Live:** https://yuki638.github.io/listing-studio/
**Code:** https://github.com/Yuki638/listing-studio

A Yuki Works showcase project. It was built to show what a small in-browser AI and video tool can do. It is not client work, and it has no users or results to report yet.

## The problem

A property agent with a new listing has a folder of photos and wants a short video for the portal and for social media. The usual options are a video editor, which is slow for someone who doesn't edit video, or a paid service that needs the photos uploaded. AI image-to-video tools such as Google Flow and Veo can make strong walkthrough clips. They work best with a clear shot list, though, and writing one for every listing is tedious.

## What it does

1. **Add photos.** Drop JPG, PNG or WebP files (up to 12), or load the bundled sample listing.
2. **Tag rooms with AI.** One click downloads a CLIP model into the browser and labels each photo: exterior, living room, kitchen, dining, bedroom, bathroom, balcony or other. Each label shows its confidence, and any of them can be changed by hand. A manual choice is never overwritten.
3. **Arrange the shots.** Drag cards to reorder them, or focus a shot's handle and press ↑/↓. "Sort into tour order" puts the shots in the order a viewing usually follows. Each shot gets a camera move (push-in, pull-out, pan, rise) suited to its room and an editable caption.
4. **Preview and render.** A live 16:9 preview plays Ken-Burns moves, crossfades and lower-third captions, with the listing title on the first shot. "Render 720p video" records it into a 1280×720 WebM, ready to download. Length depends on the number of shots and the pace: six shots at 3–5 seconds each give about 14–25 seconds.
5. **Export an AI shot brief.** A JSON file and a readable text version describe each shot: the source image, room, caption, duration, camera move and a ready-made image-to-video prompt with style and "avoid" notes. They can be pasted into Google Flow, Veo or a similar tool.

Photos never leave the device. There is no backend, no account and no API key.

## How it's built

- **Vite + TypeScript, no UI framework.** The app is a single page with one module per job. `shots.ts` holds the pure logic: room and camera-move tables, reordering, tour order, the crossfade timeline, Ken-Burns easing and brief generation. `render.ts` handles canvas drawing and recording, `tagger.ts` the AI, and `main.ts` the UI.
- **In-browser AI.** `@huggingface/transformers` (transformers.js) runs `Xenova/clip-vit-base-patch32`, 8-bit quantised, for zero-shot image classification on WebAssembly. The library is imported dynamically and its WebAssembly runtime is self-hosted, so the first page load is about 20 kB of JavaScript. The model (about 90 MB) downloads only when the user asks for tagging, with a progress bar, and the browser caches it for later visits.
- **Video.** Each frame is drawn on a 1280×720 canvas: a cover-fit image with an eased zoom or pan, crossfades between overlapping shots, a fade from and to black, and a gradient lower third with a crimson accent. `canvas.captureStream()` feeds `MediaRecorder` (VP9, VP8 as a fallback). A timer-driven clock pauses the recording while the tab is hidden, so the output does not jump.
- **Accessibility.** The page has a skip link, labelled controls, visible focus rings and keyboard reordering with live-region announcements. Every drag action has a button equivalent. Hidden progress UI is removed from the accessibility tree. With reduced motion turned on, CSS transitions are off and the preview never autoplays. The layout uses container queries down to 375 px.
- **Quality checks.** Vitest unit tests cover reordering, tour order, timeline crossfades, camera easing and brief output. Lighthouse on the live site scores 100 for performance, accessibility, best practices and SEO, on both desktop and mobile. The tests and the build run in GitHub Actions, which deploys to GitHub Pages.

**Stack:** Vite 8, TypeScript, transformers.js 4 (CLIP, ONNX Runtime Web), Canvas 2D, MediaRecorder, Vitest, GitHub Actions and GitHub Pages.

## Honest limitations

- **Room tagging is a zero-shot guess, not a trained property classifier.** On the six sample photos it labelled five correctly. It called the living room that opens onto the balcony a "living room" with 54% confidence, which is why every label can be changed and shows its confidence.
- **Rendering happens in real time.** A 20-second video takes about 20 seconds, and the tab should stay in the foreground. A busy or throttled machine can drop frames. Frame-exact encoding with WebCodecs and a muxer would fix this.
- **The output is WebM.** It plays in browsers and uploads to YouTube and most social platforms. Some property portals and iOS apps need MP4, so the file may need converting first. Safari may record MP4 rather than WebM, depending on its `MediaRecorder` support.
- **The video has no music or voice-over,** and the captions use one fixed style.
- **The shot brief is a prompt aid.** It does not call any video model, and the results in Flow or Veo depend on those tools.
- **The first tagging run downloads about 90 MB,** which is slow on a weak mobile connection. Everything else works offline once the page has loaded.
- **The sample photos are AI-generated images of a fictional apartment,** made for this demo. They are not a real listing.

## Screenshots

`shots/1-ai-tagging.png` shows the AI model downloading in the browser. `shots/2-shots-and-preview.png` shows the tagged, reordered shots with the live preview. `shots/3-rendering.png` shows a video rendering. `shots/4-video-and-brief.png` shows the finished video and the AI shot brief.

---

Made by Yuki Works
