'use strict';

/* ============================================================
 * MD Saver — popup
 * Вся конвертация (Turndown), slug/frontmatter, превью и заметки
 * живут здесь. Извлечение DOM — через chrome.scripting.
 * ============================================================ */

const NOTES_KEY = 'mdSaverNotes';

/* ---------- утилиты ----------
 * today, slugify, hostnameOf, yamlString, buildFrontmatter, filenameFor
 * вынесены в shared/utils.js (подключён через <script> в popup.html). */

function toMarkdown(html) {
  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-'
  });
  service.use(turndownPluginGfm.gfm);
  return service.turndown(html || '');
}

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'note-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
}

/* ---------- состояние ---------- */

const state = {
  meta: { title: '', url: '', date: '', source: 'note' },
  notes: []
};

/* ---------- DOM ---------- */

const els = {};

function showMessage(text, kind) {
  els.message.textContent = text || '';
  els.message.className = 'message' + (kind ? ' ' + kind : '');
  if (!text) return;
  clearTimeout(showMessage._timer);
  showMessage._timer = setTimeout(function () {
    els.message.textContent = '';
    els.message.className = 'message';
  }, 5000);
}

/* ---------- вкладка и инжекция ---------- */

async function getActiveTabId() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || tab.id == null) throw new Error('Активная вкладка не найдена');
  return tab.id;
}

/* Извлечение страницы вынесено в content/extract.js (IIFE, возвращает
 * {title, url, content}) и инжектится файлами вместе с lib/Readability.js. */

/* Выполняется в isolated world страницы (передаётся как func). Readability не нужен. */
function extractSelection() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const text = sel.toString().trim();

  const range = sel.getRangeAt(0);
  const box = document.createElement('div');
  box.appendChild(range.cloneContents());
  box.querySelectorAll('script, style, noscript, svg, link, iframe')
    .forEach(function (el) { el.remove(); });

  // fallback на plain-текст, если cloneContents не дал разметки
  const html = box.innerHTML.trim() || sel.toString();
  if (!text && !html) return null;

  return {
    title: document.title || 'Untitled',
    url: location.href,
    html: html,
    text: text
  };
}

/* ---------- PDF: детекция и извлечение ---------- */

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || tab.id == null) throw new Error('Активная вкладка не найдена');
  return tab;
}

function detectTab() {
  return {
    contentType: (document.contentType || '').toLowerCase(),
    url: location.href,
    pathname: (location.pathname || '').toLowerCase()
  };
}

function isPdf(info) {
  if (!info) return false;
  return info.contentType === 'application/pdf' || (info.pathname || '').endsWith('.pdf');
}

function fillPdfPreview(title, url, markdownBody) {
  const meta = {
    title: title,
    url: url,
    date: today(),
    source: hostnameOf(url) || 'pdf'
  };
  state.meta = meta;
  els.title.value = meta.title;
  els.preview.value = buildFrontmatter(meta, markdownBody);
}

async function handlePdfBuffer(buf, opts) {
  showMessage('Обрабатываю PDF…');
  let parsed;
  try {
    parsed = await extractPdfToMarkdown(buf, {
      onProgress: function (m) {
        if (m) showMessage(m);
        console.log('[MD Saver] progress:', m);
      }
    });
  } catch (e) {
    if (isPdfPasswordError(e)) { showMessage('PDF защищён паролем — не поддерживается', 'error'); return; }
    showMessage('Не удалось распарсить PDF: ' + (e && e.message ? e.message : e), 'error');
    return;
  }
  if (!parsed.markdown || !parsed.markdown.trim()) {
    if (!parsed.ocrEnabled) showMessage('OCR недоступен в этой версии', 'error');
    else if (parsed.usedOcr) showMessage('Не удалось распознать текст (OCR)', 'error');
    else showMessage('В PDF нет текстового слоя (скан без OCR)', 'error');
    return;
  }
  const finalTitle = parsed.title || opts.fallbackTitle || 'Untitled';
  fillPdfPreview(finalTitle, opts.url || '', parsed.markdown);
  showMessage('Готово: PDF сконвертирован', 'ok');
}

const MAX_PDF_BYTES = 50 * 1024 * 1024;

async function savePdfFromUrl(url) {
  showMessage('Загружаю PDF…');
  let resp;
  try {
    resp = await fetch(url);
  } catch (e) {
    showMessage('Не удалось загрузить PDF: ' + e.message, 'error');
    return;
  }
  const len = parseInt(resp.headers.get('content-length') || '0', 10);
  if (len > MAX_PDF_BYTES) { showMessage('PDF слишком большой (более 50 МБ)', 'error'); return; }
  const buf = await resp.arrayBuffer();
  if (buf.byteLength > MAX_PDF_BYTES) { showMessage('PDF слишком большой (более 50 МБ)', 'error'); return; }
  await handlePdfBuffer(buf, { url: url, fallbackTitle: filenameFromUrl(url) });
}

/* ---------- действия: страница / выделение ---------- */

async function savePage() {
  try {
    const tab = await getActiveTab();

    // Определяем тип вкладки (contentType / .pdf)
    showMessage('Извлекаю содержимое страницы...');
    let info;
    try {
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: detectTab });
      info = results && results[0] && results[0].result;
    } catch (e) {
      if ((tab.url || '').indexOf('file:') === 0) {
        showMessage('Нет доступа к локальному файлу. Включите «Allow access to file URLs» в настройках расширения или перетащите PDF в это окно.', 'error');
      } else {
        showMessage('Не удалось прочитать вкладку: ' + e.message, 'error');
      }
      return;
    }

    if (isPdf(info)) {
      if ((info.url || '').indexOf('file:') === 0) {
        showMessage('Локальный PDF: перетащите файл в окно расширения', 'error');
        return;
      }
      await savePdfFromUrl(info.url);
      return;
    }

    // HTML-путь (Readability + Turndown)
    const pageResults = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['lib/Readability.js', 'content/extract.js']
    });
    const data = pageResults && pageResults[0] && pageResults[0].result;

    if (!data || !data.content) {
      showMessage('Не удалось извлечь основной контент страницы', 'error');
      return;
    }

    const meta = {
      title: data.title,
      url: data.url,
      date: today(),
      source: hostnameOf(data.url) || 'page'
    };
    const body = toMarkdown(data.content);

    state.meta = meta;
    els.title.value = meta.title;
    els.preview.value = buildFrontmatter(meta, body);
    showMessage('Готово: страница сконвертирована', 'ok');
  } catch (e) {
    showMessage('Ошибка: ' + e.message, 'error');
  }
}

async function saveSelection() {
  try {
    showMessage('Читаю выделение...');
    const tabId = await getActiveTabId();
    const results = await chrome.scripting.executeScript({ target: { tabId }, func: extractSelection });
    const data = results && results[0] && results[0].result;

    if (!data || (!data.text && !data.html)) {
      showMessage('Ничего не выделено на странице', 'error');
      return;
    }

    const meta = {
      title: data.title,
      url: data.url,
      date: today(),
      source: hostnameOf(data.url) || 'selection'
    };
    const body = toMarkdown(data.html || data.text);

    state.meta = meta;
    els.title.value = meta.title;
    els.preview.value = buildFrontmatter(meta, body);
    showMessage('Готово: выделение сконвертировано', 'ok');
  } catch (e) {
    showMessage('Ошибка: ' + e.message, 'error');
  }
}

/* ---------- скачивание ---------- */

async function requestDownload(markdown, filename) {
  try {
    const resp = await chrome.runtime.sendMessage({
      type: 'DOWNLOAD_MD',
      markdown: markdown,
      filename: filename
    });
    if (resp && resp.ok) {
      showMessage('Файл сохранён: ' + filename, 'ok');
    } else {
      showMessage('Ошибка скачивания: ' + (resp && resp.error ? resp.error : 'неизвестно'), 'error');
    }
  } catch (e) {
    showMessage('Ошибка скачивания: ' + e.message, 'error');
  }
}

async function downloadCurrent() {
  const markdown = els.preview.value;
  if (!markdown.trim()) {
    showMessage('Нечего скачивать: пустое содержимое', 'error');
    return;
  }
  const title = (els.title.value || state.meta.title || 'untitled').trim();
  await requestDownload(markdown, filenameFor(title, today()));
}

async function copyCurrent() {
  const text = els.preview.value;
  if (!text.trim()) {
    showMessage('Нечего копировать', 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showMessage('Скопировано в буфер обмена', 'ok');
  } catch (e) {
    showMessage('Не удалось скопировать: ' + e.message, 'error');
  }
}

/* ---------- заметки (chrome.storage.local) ---------- */

async function loadNotes() {
  const data = await chrome.storage.local.get(NOTES_KEY);
  const stored = data[NOTES_KEY];
  state.notes = Array.isArray(stored) ? stored : [];
  renderNotes();
}

async function persistNotes() {
  await chrome.storage.local.set({ [NOTES_KEY]: state.notes });
}

async function saveNote() {
  const title = (els.title.value || '').trim() || 'Заметка';
  const markdown = els.preview.value || '';
  if (!markdown.trim()) {
    showMessage('Пустая заметка: сначала напишите текст в поле предпросмотра', 'error');
    return;
  }
  const note = {
    id: newId(),
    title: title,
    url: state.meta.url || '',
    date: today(),
    markdown: markdown
  };
  state.notes.unshift(note);
  await persistNotes();
  renderNotes();
  showMessage('Заметка сохранена', 'ok');
}

async function removeNote(id) {
  state.notes = state.notes.filter(function (n) { return n.id !== id; });
  await persistNotes();
  renderNotes();
}

async function downloadNote(id) {
  const note = state.notes.find(function (n) { return n.id === id; });
  if (!note) return;
  await requestDownload(note.markdown, filenameFor(note.title, note.date));
}

function renderNotes() {
  els.notesList.innerHTML = '';

  if (!state.notes.length) {
    const empty = document.createElement('li');
    empty.className = 'note-empty';
    empty.textContent = 'Пока нет сохранённых заметок';
    els.notesList.appendChild(empty);
    return;
  }

  state.notes.forEach(function (note) {
    const li = document.createElement('li');
    li.className = 'note-item';

    const info = document.createElement('div');
    info.className = 'note-info';

    const title = document.createElement('div');
    title.className = 'note-title';
    title.textContent = note.title || 'Без названия';

    const date = document.createElement('div');
    date.className = 'note-date';
    date.textContent = (note.date || '') + (note.url ? ' · ' + note.url : '');

    info.appendChild(title);
    info.appendChild(date);

    const actions = document.createElement('div');
    actions.className = 'note-actions';

    const btnDownload = document.createElement('button');
    btnDownload.type = 'button';
    btnDownload.textContent = 'Скачать';
    btnDownload.addEventListener('click', function () { downloadNote(note.id); });

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'danger';
    btnDelete.textContent = 'Удалить';
    btnDelete.addEventListener('click', function () { removeNote(note.id); });

    actions.appendChild(btnDownload);
    actions.appendChild(btnDelete);

    li.appendChild(info);
    li.appendChild(actions);
    els.notesList.appendChild(li);
  });
}

/* ---------- контекст текущей вкладки (для заметок) ---------- */

async function prefillContext() {
  try {
    const tabId = await getActiveTabId();
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: function () { return { title: document.title, url: location.href }; }
    });
    const info = results && results[0] && results[0].result;
    if (info) {
      state.meta.url = info.url || '';
      state.meta.source = hostnameOf(info.url) || 'note';
      if (!els.title.value) els.title.value = info.title || '';
    }
  } catch (e) {
    /* страница не поддерживает инжекцию (chrome://, Web Store) — молча пропускаем */
  }
}

/* ---------- drag-and-drop PDF (Variant A) ---------- */

function wireDropZone() {
  const dz = document.getElementById('dropzone');

  // не даём попапу «уйти» на брошенный файл
  ['dragover', 'drop'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); });
  });

  if (!dz) return;

  ['dragover', 'dragenter'].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('dragover'); });
  });
  ['dragleave', 'dragend', 'drop'].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('dragover'); });
  });

  dz.addEventListener('drop', async function (e) {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    const isPdfFile = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if (!isPdfFile) { showMessage('Перетащите файл формата PDF', 'error'); return; }
    const fallbackTitle = (file.name || '').replace(/\.pdf$/i, '');
    const buf = await file.arrayBuffer();
    await handlePdfBuffer(buf, { url: '', fallbackTitle: fallbackTitle });
  });
}

/* ---------- инициализация ---------- */

function init() {
  els.message = document.getElementById('message');
  els.title = document.getElementById('title');
  els.preview = document.getElementById('preview');
  els.btnPage = document.getElementById('btn-page');
  els.btnSelection = document.getElementById('btn-selection');
  els.btnNote = document.getElementById('btn-note');
  els.btnDownload = document.getElementById('btn-download');
  els.btnCopy = document.getElementById('btn-copy');
  els.notesList = document.getElementById('notes-list');

  els.btnPage.addEventListener('click', savePage);
  els.btnSelection.addEventListener('click', saveSelection);
  els.btnNote.addEventListener('click', saveNote);
  els.btnDownload.addEventListener('click', downloadCurrent);
  els.btnCopy.addEventListener('click', copyCurrent);

  state.meta.date = today();

  loadNotes();
  prefillContext();
  wireDropZone();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
