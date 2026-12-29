# Contributing to PixelForge

Thanks for helping improve PixelForge!

## Development Workflow

1. Fork the repository and create a topic branch.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Before opening a pull request, run type checks and tests:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

## Guidelines

- Keep drawing and export logic pure and framework-agnostic inside `src/engine/`.
- Avoid adding unnecessary third-party dependencies or any external network/CDN requests.
- Add Vitest unit tests for new engine algorithms, exporters, or validation rules.
- Treat all imported files and browser storage records as untrusted input.
