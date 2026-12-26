'use strict';

/* ============================================================
 * MD Saver — извлечение текста из PDF (pdf.js + OCR tesseract.js).
 * Требует глобалы: pdfjsLib (lib/pdf.js), Tesseract (lib/tesseract/tesseract.min.js).
 * Используется в popup (drag-and-drop, http-fetch).
 * ============================================================ */

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.js');

const OCR_LANGS = ['eng', 'rus', 'deu', 'fra', 'chi_sim'];
const OCR_ENABLED = true;  // false в ветке opera-store (OCR отключён)
const OCR_MIN_TEXT = 20;   // символов текстового слоя; меньше → считаем «скан»
const OCR_MAX_PAGES = 20;  // лимит страниц OCR (настраиваемый)
const OCR_SCALE = 2;       // масштаб рендера страницы для OCR

let _ocrWorker = null;

function _ocrOptions() {
  const base = chrome.runtime.getURL('lib/tesseract/');
  return {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',      // ПАПКА: tesseract-core*.wasm.js (+ .wasm)
    langPath: base + 'lang',      // ПАПКА: <lang>.traineddata (без '/' в конце)
    gzip: false,                  // файлы .traineddata (не .gz)
    workerBlobURL: false,         // прямой Worker(chrome-extension://…), без blob (CSP)
    logger: function () {}
  };
}

async function _getOcrWorker() {
  if (_ocrWorker) return _ocrWorker;
  console.log('[MD Saver] OCR worker: creating (first OCR)');
  _ocrWorker = await Tesseract.createWorker(OCR_LANGS, 1, _ocrOptions());
  console.log('[MD Saver] OCR worker: created');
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

  // безопасный вызов прогресса: ошибка UI-колбэка не должна прерывать цикл
  function progress(msg) {
    if (!msg) return;
    try {
      onProgress(msg);
    } catch (e) {
      console.error('[MD Saver] onProgress callback failed:', e);
    }
  }

  try {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
    const meta = await pdf.getMetadata();
    console.log('[MD Saver] pdf loaded: numPages=' + pdf.numPages + ' maxOcrPages=' + maxOcrPages + ' langs=' + OCR_LANGS.join(','));

    const pages = [];
    let usedOcr = false;
    let ocrDone = 0;

    for (let n = 1; n <= pdf.numPages; n++) {
      try {
        const page = await pdf.getPage(n);
        const tc = await page.getTextContent();
        const rawText = tc.items.map(function (i) { return i.str; }).join(' ').trim();
        const willOcr = OCR_ENABLED && rawText.length < OCR_MIN_TEXT && ocrDone < maxOcrPages;
        console.log('[MD Saver] page ' + n + '/' + pdf.numPages + ' textLen=' + rawText.length + ' willOcr=' + willOcr);

        let text = rawText;

        if (willOcr) {
          progress('Обрабатываю страницу ' + n + ' из ' + pdf.numPages + ' (OCR)…');
          console.log('OCR page', n, 'start');
          try {
            const ocr = (await _ocrPage(page)).trim();
            ocrDone++;
            usedOcr = true;
            console.log('OCR page', n, 'done', ocr.length);
            if (ocr) text = ocr;
          } catch (e) {
            console.error('OCR page', n, 'failed', e);
          }
        } else {
          progress('Страница ' + n + ' из ' + pdf.numPages + ' (текст)…');
        }

        if (text) pages.push(text);
        console.log('[MD Saver] page ' + n + ' processed: pages=' + pages.length + ' ocrDone=' + ocrDone + (n < pdf.numPages ? ' -> next page' : ' (last page)'));
      } catch (e) {
        console.error('[MD Saver] page ' + n + ' error (skipping):', e);
      }
    }

    console.log('[MD Saver] extractPdfToMarkdown finished: pages=' + pages.length + '/' + pdf.numPages + ' usedOcr=' + usedOcr + ' ocrDone=' + ocrDone);

    return {
      title: (meta && meta.info && meta.info.Title) || '',
      markdown: pdfTextToMarkdown(pages.join('\n\n')),
      usedOcr: usedOcr,
      ocrEnabled: OCR_ENABLED
    };
  } finally {
    if (_ocrWorker) {
      console.log('[MD Saver] OCR worker: terminating (end of extractPdfToMarkdown)');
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
