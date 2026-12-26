/* Извлечение основного контента страницы.
 * Инжектится файлом вместе с lib/Readability.js в одном executeScript.
 * Последнее выражение — IIFE, его результат возвращается в popup как result. */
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

  return {
    title: (article && article.title) || document.title || 'Untitled',
    url: location.href,
    content: (article && article.content) || (doc.body ? doc.body.innerHTML : '')
  };
})();
