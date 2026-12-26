'use strict';

/* ============================================================
 * MD Saver — service worker
 * Скачивание и контекстное меню. Состояние в памяти НЕ хранится.
 *
 * ВАЖНО: Turndown НЕ работает в service worker — его браузерная
 * сборка для парсинга HTML-строки использует DOMParser/document,
 * которых в SW нет (см. lib/turndown.js: root = typeof window...,
 * createHTMLParser -> document.implementation.createHTMLDocument).
 * Поэтому конвертация HTML → Markdown выполняется в контексте
 * страницы (content/convert-*.js), а SW только извлекает результат,
 * собирает frontmatter и скачивает файл.
 * ============================================================ */

importScripts('/shared/utils.js');

const DATA_URL_LIMIT = 1024 * 1024; // 1 МБ: выше — Blob

/* ---------- скачивание (≤1MB data:, >1MB Blob) ---------- */

function downloadMarkdown(markdown, filename) {
  return new Promise(function (resolve) {
    let url;
    try {
      const bytes = new Blob([markdown]).size; // размер в байтах (UTF-8)
      if (bytes <= DATA_URL_LIMIT) {
        url = 'data:text/markdown;charset=utf-8,' + encodeURIComponent(markdown);
      } else {
        url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
      }
    } catch (e) {
      resolve({ ok: false, error: 'Не удалось подготовить данные: ' + e.message });
      return;
    }

    chrome.downloads.download({ url: url, filename: filename }, function (downloadId) {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve({ ok: true, downloadId: downloadId });
    });
  });
}

/* ---------- сообщение из popup ---------- */

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.type !== 'DOWNLOAD_MD') return;

  const markdown = typeof msg.markdown === 'string' ? msg.markdown : '';
  const filename = (msg.filename || 'untitled.md').toString();
  downloadMarkdown(markdown, filename).then(sendResponse);

  return true; // канал держим открытым до асинхронного sendResponse
});

/* ---------- контекстное меню ---------- */

chrome.runtime.onInstalled.addListener(function () {
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({
      id: 'md-saver-save-selection',
      title: 'Сохранить выделенное как Markdown',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'md-saver-save-page',
      title: 'Сохранить страницу как Markdown',
      contexts: ['page']
    });
  });
});

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (!tab || tab.id == null) return;
  if (info.menuItemId === 'md-saver-save-selection') {
    handleSelection(info, tab);
  } else if (info.menuItemId === 'md-saver-save-page') {
    handlePage(tab);
  }
});

/* ---------- обработчики пунктов меню ---------- */

async function handlePage(tab) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [
        'lib/Readability.js',
        'lib/turndown.js',
        'lib/turndown-plugin-gfm.js',
        'content/convert-page.js'
      ]
    });
    const data = results && results[0] && results[0].result;
    if (!data || !data.markdown) return;

    const meta = {
      title: data.title,
      url: data.url,
      date: today(),
      source: hostnameOf(data.url) || 'page'
    };
    await downloadMarkdown(buildFrontmatter(meta, data.markdown), filenameFor(meta.title, today()));
  } catch (e) {
    console.error('MD Saver: ошибка сохранения страницы', e);
  }
}

async function handleSelection(info, tab) {
  let markdown = '';
  let title = (tab && tab.title) || 'Untitled';
  let url = (tab && tab.url) || '';

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [
        'lib/turndown.js',
        'lib/turndown-plugin-gfm.js',
        'content/convert-selection.js'
      ]
    });
    const data = results && results[0] && results[0].result;
    if (data && data.markdown) {
      markdown = data.markdown;
      title = data.title || title;
      url = data.url || url;
    }
  } catch (e) {
    console.error('MD Saver: ошибка извлечения выделения', e);
  }

  // фолбэк, если инжекция не удалась
  if (!markdown && info && info.selectionText) {
    markdown = info.selectionText;
  }
  if (!markdown) return;

  const meta = {
    title: title,
    url: url,
    date: today(),
    source: hostnameOf(url) || 'selection'
  };
  await downloadMarkdown(buildFrontmatter(meta, markdown), filenameFor(meta.title, today()));
}
