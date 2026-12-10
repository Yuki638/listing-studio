# Listing Studio: case study

**Live:** https://yuki638.github.io/listing-studio/
**Code:** https://github.com/Yuki638/listing-studio

A Yuki Works showcase project. It was built to show what a small in-browser AI and video tool can do. It is not client work, and it has no users or results to report yet.

![Listing Studio: a camera move drawn over a print on the editing bench](case/cover.jpg)

## Art direction

The first version worked but looked like a form. The redesign treats the app as a film editor's bench in a darkroom (references and reasoning are in [REFERENCES.md](REFERENCES.md)):

- **The tray.** The landing view is a developing tray holding three prints. Dropped photos, or the sample roll, "develop" onto the film strip: each frame comes up from a pale, low-contrast print to full colour, one after another.
- **The film strip.** Shots sit on a strip with sprocket holes and amber edge print (`LS-01 ▸ 02 LIVING ROOM`, `4.0S CLIP 54`), like Kodak's KEYKODE. The selected frame is circled in safelight red, the way frames are marked on a contact sheet.
- **The drawn camera move (the signature moment).** In print mode the screen shows the whole photo inside easel blades. The camera move is drawn over it: the start crop (A) and end crop (B) as rectangles, tie lines between their corners, and a bowed arrow for the travel. They draw themselves in order whenever a shot or move changes. The same `cameraRect()` function drives the drawing, the move glyphs and the renderer, so the drawing is exactly what the video will do.
- **The projector.** Play and Print open with a lamp flare and a gate that opens from a slit, then the film runs. While it prints, a red print head runs along the strip.
- **The camera sheet.** The AI shot brief is set as a paper camera sheet: numbered rows with the print, room, move glyph, brief and caption.
- **Type and colour.** Bodoni Moda for headings and captions, Hanken Grotesk for the interface, Martian Mono for edge print and timecode. Bench black, film-base brown, paper white, amber and one safelight red.
- **Phone.** The phone layout is designed separately, not squeezed: the screen and transport stay pinned at the top, the strip scrolls sideways with snap points, and the shot card scrolls underneath.
- **Motion** is short and purposeful. Under `prefers-reduced-motion` every animation and transition is off, and the drawn path appears complete.

## The problem

A property agent with a new listing has a folder of photos and wants a short video for the portal and for social media. The usual options are a video editor, which is slow for someone who doesn't edit video, or a paid service that needs the photos uploaded. AI image-to-video tools such as Google Flow and Veo can make strong walkthrough clips. They work best with a clear shot list, though, and writing one for every listing is tedious.

## What it does

1. **Add photos.** Drop JPG, PNG or WebP files (up to 12), or load the bundled sample listing.
2. **Read rooms with AI.** One click downloads a CLIP model into the browser and labels each photo: exterior, living room, kitchen, dining, bedroom, bathroom, balcony or other. Each label shows its confidence, and any of them can be changed by hand. A manual choice is never overwritten.
3. **Arrange the shots.** Drag frames along the strip, or select one and press Alt + ←/→ (or use Earlier and Later on the shot card). "Cut into tour order" puts the shots in the order a viewing usually follows. Each shot gets a camera move (push-in, pull-out, pan, rise) suited to its room and an editable caption.
4. **Preview and render.** A live 16:9 preview plays Ken-Burns moves, crossfades and lower-third captions, with the listing title on the first shot. "Print 720p film" records it into a 1280×720 WebM, ready to download. Length depends on the number of shots and the pace: six shots at 3–5 seconds each give about 14–25 seconds.
5. **Export an AI shot brief.** A JSON file and a readable text version describe each shot: the source image, room, caption, duration, camera move and a ready-made image-to-video prompt with style and "avoid" notes. They can be pasted into Google Flow, Veo or a similar tool.

Photos never leave the device. There is no backend, no account and no API key.

## How it's built

- **Vite + TypeScript, no UI framework.** The app is a single page with one module per job. `shots.ts` holds the pure logic: room and camera-move tables, reordering, tour order, the crossfade timeline, Ken-Burns easing and brief generation. `render.ts` handles canvas drawing and recording, `tagger.ts` the AI, and `main.ts` the UI.
- **In-browser AI.** `@huggingface/transformers` (transformers.js) runs `Xenova/clip-vit-base-patch32`, 8-bit quantised, for zero-shot image classification on WebAssembly. The library is imported dynamically and its WebAssembly runtime is self-hosted, so the first page load is about 26 kB of JavaScript (10 kB compressed) plus the self-hosted fonts. The model (about 90 MB) downloads only when the user asks for tagging, with a progress bar, and the browser caches it for later visits.
- **Video.** Each frame is drawn on a 1280×720 canvas: a cropped window of the photo from `cameraRect()` with an eased zoom or pan, crossfades between overlapping shots, a fade from and to black, and a gradient lower third with an amber shot number, a safelight rule and an italic Bodoni caption. `canvas.captureStream()` feeds `MediaRecorder` (VP9, VP8 as a fallback). A timer-driven clock pauses the recording while the tab is hidden, so the output does not jump.
- **Drawn paths.** The camera path is an SVG layer over the canvas, in the canvas's 1280×720 coordinates. Each stroke has `pathLength="1"`, so one dash animation draws any shape.
- **Accessibility.** The page has a skip link, labelled controls, visible focus rings, and keyboard selection and reordering on the strip with live-region announcements. Every drag action has a button equivalent. Inputs are locked with `inert` while a film prints. With reduced motion turned on, all animation is off. Selecting a frame scrolls the strip, never the page. The layout was checked at 375, 390, 1440 and 1600 px wide with no horizontal overflow.
- **Quality checks.** Vitest unit tests cover reordering, tour order, timeline crossfades, camera easing, the camera crop window and brief output. The tests and the build run in GitHub Actions, which deploys to GitHub Pages. On the live site (the page as first loaded, before any photos are added), Lighthouse scores 100 for performance, accessibility, best practices and SEO on mobile, and 99, 100, 100, 100 on desktop.

**Stack:** Vite 8, TypeScript, transformers.js 4 (CLIP, ONNX Runtime Web), Canvas 2D, MediaRecorder, Vitest, GitHub Actions and GitHub Pages.

## Honest limitations

- **Room tagging is a zero-shot guess, not a trained property classifier.** On the six sample photos it labelled five correctly. It called the living room that opens onto the balcony a "living room" with 54% confidence, which is why every label can be changed and shows its confidence.
- **Rendering happens in real time.** A 20-second video takes about 20 seconds, and the tab should stay in the foreground. A busy or throttled machine can drop frames. Frame-exact encoding with WebCodecs and a muxer would fix this.
- **The output is WebM.** It plays in browsers and uploads to YouTube and most social platforms. Some property portals and iOS apps need MP4, so the file may need converting first. Safari may record MP4 rather than WebM, depending on its `MediaRecorder` support.
- **The video has no music or voice-over,** and the captions use one fixed style.
- **The shot brief is a prompt aid.** It does not call any video model, and the results in Flow or Veo depend on those tools.
- **The first tagging run downloads about 90 MB,** which is slow on a weak mobile connection. Everything else works offline once the page has loaded.
- **The sample photos are AI-generated images of a fictional apartment,** made for this demo. They are not a real listing.

## Case pack

Everything is in [`case/`](case/). All stills are 1600×1000.

- `cover.jpg`: the editing bench with a pan drawn over the living-room print.
- `01-darkroom-tray-desktop.jpg`: the landing view with the developing tray.
- `02-camera-path-desktop.jpg`: print mode, with the A and B crops, tie lines and arrow, plus the shot card and the film strip.
- `03-projector-print-desktop.jpg`: printing the 720p film, with the print head on the strip.
- `04-camera-sheet-desktop.jpg`: the AI shot brief as a camera sheet.
- `05-phone-bench.jpg`: three phone views: the landing view, the pinned screen above the strip, and the shot card.
- `loop.mp4` (1280×800, 14 s, H.264, no audio) and its poster `loop.jpg`: the bench stepping through all six frames as each camera move draws itself. It ends on the same frame it starts from, so it loops without a jump.

---

Made by Yuki Works
