# MD Saver

Расширение для Chrome/Opera (Manifest V3), которое сохраняет веб-страницы, выделенный текст, заметки и PDF — включая сканы через OCR — в Markdown. Всё работает локально, без серверов и без CDN.

## Возможности

- **HTML-страницы** → Markdown (Readability + Turndown, с поддержкой GFM: таблицы, зачёркивание, чек-листы).
- **Выделенный текст** → Markdown.
- **Заметки** — хранятся в `chrome.storage.local`, список с кнопками «Скачать»/«Удалить».
- **PDF с текстовым слоем** → Markdown через pdf.js (по HTTP(S) — `fetch`, локальные — drag-and-drop).
- **PDF-сканы без текста** → OCR через tesseract.js (языки: eng, rus, deu, fra, chi_sim).
- **Контекстное меню** браузера: «Сохранить страницу как Markdown», «Сохранить выделенное как Markdown».
- **Предпросмотр Markdown** в попапе с возможностью правки перед сохранением.
- **Скачивание `.md`** (имя файла: `slug-заголовка-YYYY-MM-DD.md`) и **копирование** в буфер обмена.
- YAML-frontmatter в начале файла: `title`, `url`, `date`, `source`.

## Установка

### Вручную (Load unpacked)

**Chrome / Chromium / Edge:**
1. Откройте `chrome://extensions/`.
2. Включите «Режим разработчика» (Developer mode).
3. Нажмите «Загрузить распакованное расширение» (Load unpacked) и выберите папку `md-saver`.
4. Для работы с локальными `file:///` PDF включите «Allow access to file URLs» на странице расширения.

**Opera:**
1. Откройте `opera://extensions/`.
2. Включите «Режим разработчика».
3. Нажмите «Загрузить распакованное расширение» и выберите папку `md-saver`.
4. Для локальных PDF включите «Allow access to file URLs» в настройках расширения.

### Из магазина

> Заглушка: ссылка на Opera Add-ons появится здесь после одобрения. Версия для магазина — ветка [`opera-store`](https://github.com/puhlikit/md-saver/tree/opera-store) (без OCR).

## Использование

- **Страница:** откройте страницу → иконка расширения → «Сохранить страницу» → проверьте предпросмотр → «Скачать .md».
- **Выделение:** выделите текст на странице → иконка расширения → «Сохранить выделенное».
- **Заметка:** напишите текст в поле предпросмотра → «Сохранить как заметку»; заметки сохраняются локально.
- **PDF по HTTP(S):** откройте PDF во вкладке → иконка расширения → «Сохранить страницу».
- **Локальный PDF (`file:///`):** перетащите PDF-файл в зону «Перетащите PDF сюда» в попапе.
- **OCR:** если у PDF нет текстового слоя (скан), страницы распознаются автоматически; в попапе показывается прогресс «Обрабатываю страницу X из Y (OCR)…».
- **Контекстное меню:** правый клик по странице или выделению → соответствующий пункт.
- **Предпросмотр/копирование:** текст можно отредактировать в попапе, скопировать кнопкой «Копировать» или скачать как `.md`.

## Разрешения и приватность

- `activeTab` — доступ к активной вкладке по клику пользователя.
- `scripting` — внедрение скриптов для извлечения контента (Readability/Turndown).
- `storage` — локальное хранение заметок (`chrome.storage.local`).
- `downloads` — сохранение `.md` через `chrome.downloads`.
- `contextMenus` — пункты контекстного меню.
- `host_permissions: ["*://*/*", "file:///*"]` — загрузка PDF для конвертации (fetch) и детекция локальных PDF. Chrome покажет предупреждение «Читать и изменять все данные на всех сайтах».
- `content_security_policy.extension_pages` — добавлен `'wasm-unsafe-eval'` для WebAssembly-ядра tesseract.js.

**Приватность:** все данные обрабатываются и хранятся локально в браузере. Расширение не отправляет содержимое страниц, файлы, заметки или иную информацию на серверы. Внешних CDN нет — библиотеки (Readability, Turndown, pdf.js, tesseract.js) поставляются локально в `lib/`.

Полная политика конфиденциальности: [Privacy Policy](PRIVACY.md)

## Ограничения

- **OCR** не гарантирует 100% точность (зависит от качества скана; рукопись/низкий DPI распознаются плохо). OCR выполняется не более чем для **20 страниц** за один раз (`OCR_MAX_PAGES` в `shared/pdf-extract.js`).
- **PDF, защищённые паролем**, не поддерживаются.
- **Размер расширения** ~45 МБ — в основном из-за локального tesseract.js (ядро + языковые данные `eng, rus, deu, fra, chi_sim` в `lib/tesseract/lang/*.traineddata`).
- Для локальных PDF (`file:///`) нужно включить **«Allow access to file URLs»** в настройках расширения.
- PDF больше 50 МБ отклоняются.

## Структура проекта

```
md-saver/
├── manifest.json
├── README.md
├── PRIVACY.md
├── LICENSE
├── .gitignore
├── icons/            # иконки 16/48/64/128
├── lib/              # локальные библиотеки (без CDN)
│   ├── Readability.js
│   ├── turndown.js
│   ├── turndown-plugin-gfm.js
│   ├── pdf.js, pdf.worker.js
│   └── tesseract/    # tesseract.js, worker, core (wasm), lang (.traineddata)
├── content/          # скрипты извлечения/конвертации контента
│   ├── extract.js
│   ├── convert-page.js
│   └── convert-selection.js
├── shared/           # общие утилиты и извлечение PDF/OCR
│   ├── utils.js
│   └── pdf-extract.js
├── popup/            # UI расширения (popup.html/css/js)
└── background/       # service worker (скачивание, контекстное меню)
    └── service-worker.js
```

## Ветки репозитория

- **`main`** — полная версия с OCR (PDF с текстовым слоем + OCR сканов через tesseract.js).
- **`opera-store`** — версия для Opera Add-ons **без OCR** (без `lib/tesseract/`): https://github.com/puhlikit/md-saver/tree/opera-store

Версия в магазине Opera поставляется без OCR из-за ограничений магазина на типы файлов (`.traineddata` отклоняются). Полная версия с OCR доступна в ветке `main`.

## Скриншоты

![Context menu](screenshots/context-menu.png)
![Popup](screenshots/popup.png)

## Лицензия

[MIT](LICENSE)

---

# MD Saver (English)

A Chrome/Opera (Manifest V3) extension that saves web pages, selected text, notes and PDFs — including scanned PDFs via OCR — to Markdown. Everything runs locally, with no servers and no CDN.

## Features

- **HTML pages** → Markdown (Readability + Turndown, with GFM support: tables, strikethrough, task lists).
- **Selected text** → Markdown.
- **Notes** — stored in `chrome.storage.local`, with a list and "Download"/"Delete" buttons.
- **PDFs with a text layer** → Markdown via pdf.js (over HTTP(S) with `fetch`; local files via drag-and-drop).
- **Scanned PDFs without text** → OCR via tesseract.js (languages: eng, rus, deu, fra, chi_sim).
- **Browser context menu**: "Save page as Markdown", "Save selection as Markdown".
- **Markdown preview** in the popup, editable before saving.
- **Downloading `.md`** (filename: `title-slug-YYYY-MM-DD.md`) and **copying** to the clipboard.
- YAML front matter at the top of the file: `title`, `url`, `date`, `source`.

## Installation

### Manual (Load unpacked)

**Chrome / Chromium / Edge:**
1. Open `chrome://extensions/`.
2. Enable "Developer mode".
3. Click "Load unpacked" and select the `md-saver` folder.
4. To work with local `file:///` PDFs, enable "Allow access to file URLs" on the extension's details page.

**Opera:**
1. Open `opera://extensions/`.
2. Enable "Developer mode".
3. Click "Load unpacked" and select the `md-saver` folder.
4. For local PDFs, enable "Allow access to file URLs" in the extension's settings.

### From the store

> Placeholder: a link to Opera Add-ons will appear here once approved. The store version is the [`opera-store`](https://github.com/puhlikit/md-saver/tree/opera-store) branch (no OCR).

## Usage

- **Page:** open a page → extension icon → "Save page" → review the preview → "Download .md".
- **Selection:** select text on a page → extension icon → "Save selection".
- **Note:** type text into the preview field → "Save as note"; notes are stored locally.
- **PDF over HTTP(S):** open the PDF in a tab → extension icon → "Save page".
- **Local PDF (`file:///`):** drag the PDF file into the "Drop PDF here" area in the popup.
- **OCR:** if a PDF has no text layer (a scan), pages are recognized automatically; the popup shows progress "Processing page X of Y (OCR)…".
- **Context menu:** right-click a page or selection → the corresponding item.
- **Preview/copy:** edit the text in the popup, copy it with "Copy", or download it as `.md`.

## Permissions & Privacy

- `activeTab` — access to the active tab when the user explicitly clicks the extension.
- `scripting` — injecting scripts to extract content (Readability/Turndown).
- `storage` — local storage for notes (`chrome.storage.local`).
- `downloads` — saving `.md` files via `chrome.downloads`.
- `contextMenus` — context menu items.
- `host_permissions: ["*://*/*", "file:///*"]` — fetching PDFs for conversion (`fetch`) and detecting local PDFs. Chrome shows the warning "Read and change all your data on all websites".
- `content_security_policy.extension_pages` — adds `'wasm-unsafe-eval'` for the tesseract.js WebAssembly core.

**Privacy:** all processing and storage happen locally in the browser. The extension does not send page content, files, notes, or any other information to external servers. There are no external CDNs — the libraries (Readability, Turndown, pdf.js, tesseract.js) are bundled locally in `lib/`.

Full privacy policy: [Privacy Policy](PRIVACY.md)

## Limitations

- **OCR** is not 100% accurate (it depends on scan quality; handwriting/low DPI recognize poorly). OCR runs for at most **20 pages** at a time (`OCR_MAX_PAGES` in `shared/pdf-extract.js`).
- **Password-protected PDFs** are not supported.
- **Extension size** is ~45 MB, mostly due to the bundled tesseract.js (core + language data `eng, rus, deu, fra, chi_sim` in `lib/tesseract/lang/*.traineddata`).
- For local PDFs (`file:///`) you must enable **"Allow access to file URLs"** in the extension settings.
- PDFs larger than 50 MB are rejected.

## Project structure

```
md-saver/
├── manifest.json
├── README.md
├── PRIVACY.md
├── LICENSE
├── .gitignore
├── icons/            # 16/48/64/128 icons
├── lib/              # bundled libraries (no CDN)
│   ├── Readability.js
│   ├── turndown.js
│   ├── turndown-plugin-gfm.js
│   ├── pdf.js, pdf.worker.js
│   └── tesseract/    # tesseract.js, worker, core (wasm), lang (.traineddata)
├── content/          # content extraction/conversion scripts
│   ├── extract.js
│   ├── convert-page.js
│   └── convert-selection.js
├── shared/           # shared utilities and PDF/OCR extraction
│   ├── utils.js
│   └── pdf-extract.js
├── popup/            # extension UI (popup.html/css/js)
└── background/       # service worker (downloads, context menu)
    └── service-worker.js
```

## Repository branches

- **`main`** — the full version with OCR (PDF text layer + scanned PDF OCR via tesseract.js).
- **`opera-store`** — the Opera Add-ons version **without OCR** (no `lib/tesseract/`): https://github.com/puhlikit/md-saver/tree/opera-store

The store version for Opera ships without OCR due to the store's file-type restrictions (`.traineddata` is rejected). The full version with OCR is available in the `main` branch.

## Screenshots

![Context menu](screenshots/context-menu.png)
![Popup](screenshots/popup.png)

## License

[MIT](LICENSE)
