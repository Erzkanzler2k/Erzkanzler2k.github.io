# Erzkanzler — личный сайт

Одностраничное портфолио инженера-разработчика. Чистый HTML, CSS и немного
ванильного JS: без сборки, фреймворков, аналитики и cookie-баннеров.

**Живёт здесь:** https://erzkanzler.is-a.dev/ (после мержа is-a.dev PR; сейчас — https://erzkanzler2k.github.io/)
**Зеркало:** https://erzkanzler2k.github.io/

Родственный проект: [Erzkanzler Studio](https://studio.erzkanzler.is-a.dev/) — студия вайб-кодинга.

## Структура

```
index.html            разметка и весь контент
assets/css/style.css  оформление, токены, адаптив, reduced-motion, печать
assets/js/main.js     меню, scrollspy, service worker
assets/img/og.jpg     OG-картинка 1200×630
assets/img/icon-*.png PWA-иконки 192/512 и apple-touch-icon
manifest.webmanifest  PWA-манифест
sw.js                 service worker (cache-first статика, network-first HTML)
404.html              страница ошибки (шрифты локальные)
favicon.svg           иконка
robots.txt / sitemap.xml / .nojekyll
tests/check.mjs       статические проверки (SEO, доступность, ссылки, ассеты, PWA)
tests/smoke.mjs       браузерный smoke-тест (Playwright + Chromium)
.github/workflows/    CI: статические проверки на push/PR
SPEC.md               спецификация и критерии приёмки
```

## Секции

1. Hero — имя, роль, оффер, CTA, факты и схема P2P-сессии.
2. `#about` — о себе + факты.
3. `#projects` — 6 работ редакционным списком + ссылка на все репозитории.
4. `#skills` — стек по группам с уровнем владения.
5. `#approach` — принципы с примерами.
6. `#contact` — open-source коллаборация.

## Дизайн

Направление — **ink & signal**: одна чернильная нейтральная рампа, один янтарный
акцент `#e8a33d`, волосяные линии, без градиентов, свечений и блобов. Токены в
`:root`: `--ink-*`, `--text-*`, `--accent`, `--radius-*`, `--space-*`.
Типографика — только Inter (400/500), системный mono для меты и чисел.
Сигнатура — глиф «узел-связь» в логотипе, маркерах секций и схеме сессии.

Проход сделан по методу [unslop](https://github.com/heydamir/unslop) Дамира
Соколовского, CC BY 4.0.

## Проверки

```bash
npm test              # статические проверки, без зависимостей
npm run test:smoke    # живой браузерный тест (нужен Playwright + Chromium)
npm run test:all      # оба
```

Статические проверки: файлы и ассеты, `lang="ru"`, title/description, canonical
и согласованность OG/JSON-LD, `@font-face` и preload-файлы, PWA-манифест и
иконки, доступность (skip-link, `aria-*`, `sr-only`, focus-visible), отсутствие
непроверяемых метрик и внешних шрифтов, якоря, `rel="noopener"`, 6 работ,
robots/sitemap/404.

Smoke-тест поднимает файлы через route-перехват и проверяет в Chromium: загрузку
без ошибок консоли, переключение терминала, мобильное меню на 390/320, отсутствие
горизонтального скролла, видимость секций и reveal-анимаций, фокус skip-link,
отдачу манифеста/иконок и 404.

## Что править

Всё в `index.html`:

- **Имя и роль** — `.hero__title`, `.hero__lead`, `JSON-LD` в `<head>`.
- **Факты** — `.hero__meta`, блок `.facts` в `#about`.
- **О себе** — `#about`.
- **Работы** — строки `<a class="work">` в `#projects`.
- **Стек** — группы `.tag-groups` в `#skills`.
- **Контакты** — `#contact`.

При смене домена (например, после мержа is-a.dev) обновите `canonical`,
`og:url`, `og:image`, `twitter:image`, JSON-LD `url` в `index.html`,
`sitemap.xml`, `robots.txt` и константу `SITE_URL` в `tests/check.mjs`.
Сейчас всё указывает на `https://erzkanzler2k.github.io/`.

## Локальный запуск

```bash
python3 -m http.server 8080
# → http://localhost:8080
```

Service worker на `localhost` работает; после правок статики поднимайте версию
кэша в `sw.js` (`erzkanzler-vN`).

## Деплой

Репозиторий `Erzkanzler2k.github.io`, ветка `main`, Pages из корня,
кастомный домен `erzkanzler.is-a.dev` (CNAME → `erzkanzler2k.github.io`).
CI (`.github/workflows/checks.yml`) прогоняет `npm test` на каждый push/PR.

```bash
git add -A && git commit -m "content: ..." && git push
```
