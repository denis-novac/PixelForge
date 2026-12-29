# PixelForge

An open-source, 100% client-side pixel art and sprite animation studio inspired by Aseprite — designed to run offline in the browser and deploy effortlessly as a static site on **GitHub Pages**.

## Highlights

- **Offline-First & Zero Backend:** No accounts, no cloud uploads, no analytics, no cookies, and no external API or font CDN requests.
- **Auto-Save & Direct Local Saving:** Persists active projects and recent thumbnails in `IndexedDB`. Uses the File System Access API (`Ctrl+S`) for direct local file overwrites when supported, with automatic `.pxproj.json` Blob download fallback.
- **True Integer Pixel Algorithms:** Zero anti-aliasing (`imageSmoothingEnabled = false` + `image-rendering: pixelated`). Includes Bresenham lines, midpoint ellipses, Aseprite-style **Pixel-Perfect** freehand smoothing, iterative stack-based flood fill, 2×2 / Bayer 4×4 dithering, shading brush, magic wand & marquee selections with marching ants, symmetry mirror X/Y, and seamless tile wrap mode (`X`/`Y`/`XY`).
- **Animation Timeline:** Layers × Frames matrix with cel thumbnails, per-frame duration (`ms`), animation tags, Onion Skinning, Loop & Ping-Pong playback, and an independent live mini preview window.
- **Game-Engine Exports:** Export single frames (`PNG`/`WebP`/`JPG`), animated `GIF` (client-side GIF89a encoder with transparency and exact delays), `PNG` frame sequence `.ZIP`, packed sprite sheets (horizontal, vertical, or grid with padding/margin + **Aseprite-compatible JSON metadata** for Godot, Unity, Phaser, and PixiJS), `.pxproj.json` backups, and palettes (`.hex`, `.gpl`, `.png`).

## Architecture

```text
src/
├── types/        Strict TypeScript interfaces & discriminated unions
├── utils/        Color math, palette parsers, filename sanitization, runtime JSON/image validation
├── engine/       Pure framework-agnostic pixel algorithms, compositor, GIF/ZIP encoders, exporters
├── store/        Editor state, Undo/Redo cel-diff history, IndexedDB & File System Access I/O
└── components/   Docked studio UI (Header, OptionsBar, Toolbar, CanvasViewport, ColorPanel, PreviewWindow, Timeline, Modals)
```

## Privacy & Security

- **Content Security Policy:** Strict CSP meta tag (`default-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; ...`).
- **Untrusted Input Validation:** All imported `.pxproj.json` files and `IndexedDB` records are strictly schema-validated with recursive rejection of prototype-pollution keys (`__proto__`, `constructor`, `prototype`), size limits, and canvas dimension bounds (`<= 512×512`).
- **Safe Downloads & Memory Hygiene:** Exported filenames are sanitized against traversal and reserved characters, and temporary object URLs are revoked via `URL.revokeObjectURL()`.
- **Local Data Control:** Users can wipe all stored projects from `Help → Privacy & Local Data → Clear All Local Data`.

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

Released under the [MIT License](LICENSE). Source placeholder: `[GITHUB_REPO_URL]`.
