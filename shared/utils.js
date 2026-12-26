'use strict';

/* ============================================================
 * MD Saver — общие утилиты (без DOM, без модулей).
 * Подключаются:
 *   - popup.html: <script src="../shared/utils.js"></script>
 *   - service worker: importScripts('/shared/utils.js')
 * Функции объявлены глобально, чтобы работать в обоих контекстах.
 * ============================================================ */

function today() {
  const d = new Date();
  const pad = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function slugify(title) {
  const base = String(title == null ? '' : title)
    .normalize('NFC')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/[.\s]+$/g, '')
    .slice(0, 80);
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  return base && !reserved.test(base) ? base : 'untitled';
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname || 'web';
  } catch (e) {
    return 'web';
  }
}

function yamlString(value) {
  return JSON.stringify(String(value == null ? '' : value));
}

function buildFrontmatter(meta, body) {
  const head = [
    '---',
    'title: ' + yamlString(meta.title),
    'url: ' + yamlString(meta.url),
    'date: ' + (meta.date || today()),
    'source: ' + yamlString(meta.source),
    '---',
    ''
  ].join('\n');
  return head + '\n' + (body || '');
}

function filenameFor(title, date) {
  return slugify(title) + '-' + (date || today()) + '.md';
}

function filenameFromUrl(url) {
  try {
    const u = new URL(url);
    const base = (u.pathname.split('/').pop() || '').replace(/\.pdf$/i, '');
    return decodeURIComponent(base) || '';
  } catch (e) {
    return '';
  }
}
