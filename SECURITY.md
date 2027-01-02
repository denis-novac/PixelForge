# Security Policy

PixelForge is a 100% client-side static web application with no backend server, user accounts, database, analytics, or external API calls.

## Reporting a Vulnerability

If you discover a security issue (such as unsafe parsing, prototype pollution, XSS, or CSP violations), please do **not** open a public issue with exploit details.

Instead, report it privately using **GitHub Security Advisories** in this repository's **Security → Advisories → New draft security advisory** tab.

Please include steps to reproduce, affected browser version, and any relevant test payload. We aim to acknowledge reports promptly and publish fixes in the next patch release.

## Built-In Safeguards

- Strict `Content-Security-Policy` meta tag restricting scripts, connections, fonts, and framing.
- Runtime schema validation for all imported `.pxproj.json` files and `IndexedDB` records, including recursive rejection of `__proto__`, `constructor`, and `prototype` keys.
- File size and image dimension caps prior to decoding.
- Filename sanitization for all client-side Blob downloads.
- Zero `eval`, `new Function`, `dangerouslySetInnerHTML`, or raw HTML DOM sinks.
