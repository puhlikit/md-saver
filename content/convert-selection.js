/* Конвертация выделенного фрагмента в Markdown (в контексте страницы).
 * Инжектится файлами вместе с lib/turndown.js, lib/turndown-plugin-gfm.js.
 * Последнее выражение — IIFE; результат возвращается в service worker (или null). */
(function () {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const text = sel.toString();
  const range = sel.getRangeAt(0);
  const box = document.createElement('div');
  box.appendChild(range.cloneContents());
  box.querySelectorAll('script, style, noscript, svg, link, iframe')
    .forEach(function (el) { el.remove(); });

  const html = box.innerHTML.trim() || text;
  if (!text.trim() && !html.trim()) return null;

  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-'
  });
  service.use(turndownPluginGfm.gfm);

  return {
    title: document.title || 'Untitled',
    url: location.href,
    markdown: service.turndown(html || text)
  };
})();
