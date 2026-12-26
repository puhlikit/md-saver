'use strict';

/* ============================================================
 * MD Saver — извлечение текста из PDF (pdf.js + OCR tesseract.js).
 * Требует глобалы: pdfjsLib (lib/pdf.js), Tesseract (lib/tesseract/tesseract.min.js).
 * Используется в popup (drag-and-drop, http-fetch).
 * ============================================================ */

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.js');

const OCR_LANGS = ['eng', 'rus', 'deu', 'fra', 'chi_sim'];
const OCR_MIN_TEXT = 20;   // символов текстового слоя; меньше → считаем «скан»
const OCR_MAX_PAGES = 20;  // лимит страниц OCR (настраиваемый)
const OCR_SCALE = 2;       // масштаб рендера страницы для OCR
const OCR_LANG_DIR = 'lib/tesseract/lang/';  // языковые данные — base64 в *.js (без .traineddata)

let _ocrWorker = null;
let _langBytesCache = null;

function _ocrOptions() {
  const base = chrome.runtime.getURL('lib/tesseract/');
  return {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',      // ПАПКА: tesseract-core*.wasm.js (+ .wasm)
    workerBlobURL: false,         // прямой Worker(chrome-extension://…), без blob (CSP)
    logger: function () {}
  };
  // langPath/gzip не нужны: языковые данные передаются напрямую через { code, data }
}

function _base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function _loadScript(src) {
  return new Promise(function (resolve, reject) {
    const s = document.createElement('script');
    s.src = src;
    s.onload = function () { resolve(); };
    s.onerror = function () { reject(new Error('Не удалось загрузить ' + src)); };
    document.head.appendChild(s);
  });
}

async function _ensureLangBytes() {
  if (_langBytesCache) return _langBytesCache;

  for (const l of OCR_LANGS) {
    if (!self.__MD_SAVER_LANG__ || !self.__MD_SAVER_LANG__[l]) {
      await _loadScript(chrome.runtime.getURL(OCR_LANG_DIR + l + '.js'));
    }
  }

  const bytes = {};
  for (const l of OCR_LANGS) bytes[l] = _base64ToBytes(self.__MD_SAVER_LANG__[l]);
  for (const l of OCR_LANGS) delete self.__MD_SAVER_LANG__[l]; // освобождаем base64-строки
  _langBytesCache = bytes;
  return bytes;
}

async function _getOcrWorker() {
  if (_ocrWorker) return _ocrWorker;
  const bytes = await _ensureLangBytes();
  const langs = OCR_LANGS.map(function (code) {
    return { code: code, data: bytes[code] };
  });
  _ocrWorker = await Tesseract.createWorker(langs, 1, _ocrOptions());
  return _ocrWorker;
}

async function _ocrPage(page, scale) {
  const viewport = page.getViewport({ scale: scale || OCR_SCALE });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext('2d');
  try {
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;
    const worker = await _getOcrWorker();
    const { data } = await worker.recognize(canvas);
    return (data && data.text) || '';
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function extractPdfToMarkdown(arrayBuffer, opts) {
  opts = opts || {};
  const onProgress = opts.onProgress || function () {};
  const maxOcrPages = (opts.maxOcrPages != null) ? opts.maxOcrPages : OCR_MAX_PAGES;

  try {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
    const meta = await pdf.getMetadata();

    const pages = [];
    let usedOcr = false;
    let ocrDone = 0;

    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const tc = await page.getTextContent();
      let text = tc.items.map(function (i) { return i.str; }).join(' ').trim();

      if (text.length < OCR_MIN_TEXT && ocrDone < maxOcrPages) {
        onProgress('Обрабатываю страницу ' + n + ' из ' + pdf.numPages + ' (OCR)…');
        try {
          const ocr = (await _ocrPage(page)).trim();
          ocrDone++;
          usedOcr = true;
          if (ocr) text = ocr;
        } catch (e) { /* OCR страницы не удалась — оставляем пустой */ }
      }

      if (text) pages.push(text);
    }

    return {
      title: (meta && meta.info && meta.info.Title) || '',
      markdown: pdfTextToMarkdown(pages.join('\n\n')),
      usedOcr: usedOcr
    };
  } finally {
    if (_ocrWorker) {
      try { await _ocrWorker.terminate(); } catch (e) {}
      _ocrWorker = null;
    }
  }
}

function pdfTextToMarkdown(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map(function (p) { return p.replace(/\s+/g, ' ').trim(); })
    .filter(Boolean)
    .join('\n\n');
}

function isPdfPasswordError(e) {
  return !!(e && (e.name === 'PasswordException' ||
    (e.message && /password/i.test(e.message))));
}
