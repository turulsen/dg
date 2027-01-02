/* A PDF's first page as a small picture (2027-01-01): Evidence shows it
   in place of a plain "PDF" stamp. A-Cell makes it once per PDF
   (dgPdfThumb.make) and saves it beside the PDF; every other screen only
   loads that picture (dgEvidenceGallery.pdfTile in evidence-md.js).
   PDF.js is vendored in assets/vendor/pdfjs and loaded on first use. */
(function () {
  'use strict';
  var BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/pdf-thumb\.js(\?.*)?$/, '') : 'assets/';
  })();
  var loading = null;
  function lib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = BASE + 'vendor/pdfjs/pdf.min.js';
      s.onload = function () {
        var L = window.pdfjsLib;
        if (!L) { rej(new Error('PDF.js did not load')); return; }
        L.GlobalWorkerOptions.workerSrc = BASE + 'vendor/pdfjs/pdf.worker.min.js';
        res(L);
      };
      s.onerror = function () { loading = null; rej(new Error('PDF.js did not load')); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function dataBytes(src) {
    var b64 = src.slice(src.indexOf(',') + 1), bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // src: a URL, a data: URI, a Blob/File or bytes. Resolves { blob (JPEG), pages }.
  function make(src, width) {
    width = width || 480;
    return lib().then(function (L) {
      var p;
      if (src instanceof Blob) p = src.arrayBuffer().then(function (b) { return { data: new Uint8Array(b) }; });
      else if (src instanceof Uint8Array) p = Promise.resolve({ data: src });
      else if (/^data:/.test(String(src))) p = Promise.resolve({ data: dataBytes(String(src)) });
      // A URL is read whole, in one plain GET (2027-01-02): PDF.js reads a
      // larger PDF in ranges, a request Storage's CORS doesn't allow, so
      // only small PDFs got their preview.
      else p = fetch(String(src), { credentials: 'omit' }).then(function (r) {
        if (!r.ok) throw new Error('could not read it (HTTP ' + r.status + ')');
        return r.arrayBuffer();
      }).then(function (b) { return { data: new Uint8Array(b) }; });
      return p.then(function (o) {
        o.isEvalSupported = false;
        o.disableRange = true; o.disableStream = true; o.disableAutoFetch = true;
        return L.getDocument(o).promise;
      });
    }).then(function (doc) {
      return doc.getPage(1).then(function (page) {
        var vp1 = page.getViewport({ scale: 1 });
        var vp = page.getViewport({ scale: width / vp1.width });
        var c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(Math.min(vp.height, width * 1.6));
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
          return new Promise(function (res, rej) {
            c.toBlob(function (b) { b ? res({ blob: b, pages: doc.numPages }) : rej(new Error('Could not draw the page')); }, 'image/jpeg', 0.82);
          });
        });
      }).then(function (r) { try { doc.destroy(); } catch (e) { /* gone */ } return r; });
    });
  }
  window.dgPdfThumb = { make: make, load: lib };
})();
