# PDF.js (vendored)

PDF.js 3.11.174 (`pdfjs-dist@3.11.174` on npm), Apache-2.0 licence (see
`LICENSE`): `build/pdf.min.js` and `build/pdf.worker.min.js`. Used by
`assets/pdf-thumb.js` to draw the first page of a PDF in Evidence as a
small picture. Loaded only when A-Cell makes one, never on page load.
Opened with `isEvalSupported: false` (CVE-2024-4367).
