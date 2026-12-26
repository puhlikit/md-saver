/* Конвертация основного контента страницы в Markdown (в контексте страницы).
 * Инжектится файлами вместе с lib/Readability.js, lib/turndown.js, lib/turndown-plugin-gfm.js.
 * Последнее выражение — IIFE; его результат возвращается в service worker. */
(function () {
  const doc = document.cloneNode(true);
  doc.querySelectorAll('script, style, noscript, svg, link, iframe')
    .forEach(function (el) { el.remove(); });

  let article = null;
  try {
    article = new Readability(doc).parse();
  } catch (e) {
    article = null;
  }

  const html = (article && article.content) || (doc.body ? doc.body.innerHTML : '');

  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-'
  });
  service.use(turndownPluginGfm.gfm);

  return {
    title: (article && article.title) || document.title || 'Untitled',
    url: location.href,
    markdown: service.turndown(html || '')
  };
})();
