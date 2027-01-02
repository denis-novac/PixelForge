# PixelForge

An open-source, 100% client-side pixel art and sprite animation studio inspired by Aseprite — designed to run offline in the browser and deploy effortlessly as a static site on **GitHub Pages**.

## Highlights

- **Offline-First PWA & Zero Backend:** Installable Progressive Web App with service worker caching, offline indicator, no accounts, no cloud uploads, no analytics, no cookies, and no external API or font CDN requests.
- **Auto-Save & Direct Local Saving:** Persists active projects and recent thumbnails in `IndexedDB`, plus UI preferences in `localStorage`. Uses the File System Access API (`Ctrl+S`) for direct local file overwrites when supported, with automatic `.pxproj.json` Blob download fallback.
- **True Integer Pixel Algorithms:** Zero anti-aliasing (`imageSmoothingEnabled = false` + `image-rendering: pixelated`). Includes Bresenham lines, midpoint ellipses, Aseprite-style **Pixel-Perfect** freehand smoothing, iterative stack-based flood fill, 2×2 / Bayer 4×4 dithering, shading brush, magic wand & **rect / ellipse / lasso marquee** selections with Replace / Add / Subtract & Invert (`Ctrl+Shift+I`), symmetry mirror X/Y, and seamless tile wrap mode (`X`/`Y`/`XY`).
- **Layer Blend Modes & Color Adjustments:** Normal, Multiply, Screen, Overlay, Add, Darken, and Lighten layer compositing; live **HSL / Brightness / Contrast / Invert / Grayscale / Palette Remap / Free-Angle Rotation** adjustments; **Auto-Crop** transparent borders; and a **Sprite Sheet Slicer** to import PNG grids into animated sprites.
- **Animation Timeline:** Layers × Frames matrix with cel thumbnails, per-frame duration (`ms`), editable animation tags (double-click to rename, recolor, or resize frame ranges), customizable **Onion Skinning** (previous/next frame counts & opacity), Loop & Ping-Pong playback, and an independent live mini preview window.
- **Desktop, Tablet & Mobile Ergonomics:** Docked studio workspace on desktop, touch-friendly floating sheets with pinch-zoom/pan, two-finger tap Undo, and three-finger tap Redo on phones and tablets.
- **Game-Engine Exports:** Export single frames (`PNG`/`WebP`/`JPG`), animated `GIF` (client-side GIF89a encoder with transparency and exact delays), `PNG` frame sequence `.ZIP`, packed sprite sheets (horizontal, vertical, or grid with padding/margin + **Aseprite-compatible JSON metadata** including layer blend modes for Godot, Unity, Phaser, and PixiJS), `.pxproj.json` backups, and palettes (`.hex`, `.gpl`, `.png`).

## Architecture

```text
src/
├── types/        Strict TypeScript interfaces & discriminated unions
├── utils/        Color math, palette parsers, prefs persistence, filename sanitization, runtime validation
├── engine/       Pure framework-agnostic pixel algorithms, adjustments, sheet slicer, compositor, GIF/ZIP encoders, exporters
├── hooks/        Reusable PWA install, online status, and modal focus-trap hooks
├── store/        Editor state, Undo/Redo cel-diff history, IndexedDB & File System Access I/O
└── components/   Docked studio UI, mobile sheets, ErrorBoundary, PWA controls, lazy-loaded Modals
```

## Privacy & Security

- **Content Security Policy:** Strict CSP meta tag (`default-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; manifest-src 'self'; worker-src 'self'; ...`).
- **Untrusted Input Validation:** All imported `.pxproj.json` files and `IndexedDB` records are strictly schema-validated with recursive rejection of prototype-pollution keys (`__proto__`, `constructor`, `prototype`), size limits, and canvas dimension bounds (`<= 512×512`).
- **Safe Downloads & Memory Hygiene:** Exported filenames are sanitized against traversal and reserved characters, and temporary object URLs are revoked via `URL.revokeObjectURL()`.
- **Local Data Control:** Users can wipe all stored projects and preferences from `Help → Privacy & Local Data → Clear All Local Data`.

## Local Development

```bash
npm install
npm run dev        # Start local dev server
npm run typecheck  # Run strict TypeScript checks
npm test           # Run Vitest unit tests
npm run build      # Build static dist/ bundle for GitHub Pages
```

## GitHub Pages Deployment

This project configures Vite with `base: './'` for static hosting. A ready-to-use GitHub Actions workflow is included at `.github/workflows/deploy.yml`:

1. Push this repository to GitHub.
2. Go to **Settings → Pages → Build and deployment**.
3. Set **Source** to **GitHub Actions**.
4. Push to `main` (or trigger the workflow manually) to deploy `dist/` automatically.

## AI-Assisted Development Note

This project was created with human direction, architectural oversight, manual review, and AI-assisted code generation.

## License

Released under the [MIT License](LICENSE).
