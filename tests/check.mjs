#!/usr/bin/env node
// Статические проверки сайта: структура, SEO, ссылки, доступность, ассеты.
// Без зависимостей. Код возврата 1, если есть хоть одна ошибка.
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Временно — фактический адрес деплоя. После мержа is-a.dev PR
// и настройки CNAME вернуть https://erzkanzler.is-a.dev/
const SITE_URL = "https://erzkanzler2k.github.io/";
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");

let failed = 0;
const ok = (name) => console.log(`  \x1b[32m✓\x1b[0m ${name}`);
const bad = (name, detail) => {
  failed++;
  console.log(`  \x1b[31m✗\x1b[0m ${name}${detail ? ` — ${detail}` : ""}`);
};
const check = (name, cond, detail) => (cond ? ok(name) : bad(name, detail));

function section(title) {
  console.log(`\n\x1b[1m${title}\x1b[0m`);
}

if (!existsSync(resolve(ROOT, "index.html"))) {
  console.log("\x1b[31mindex.html отсутствует — нечего проверять.\x1b[0m");
  process.exit(1);
}

const html = read("index.html");
const decode = (s) =>
  s.replace(/&laquo;/g, "«").replace(/&raquo;/g, "»").replace(/&mdash;/g, "—").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

section("Файлы и ассеты");
const requiredFiles = [
  "index.html", "404.html", "robots.txt", "sitemap.xml", ".nojekyll",
  "assets/css/style.css", "assets/js/main.js", "favicon.svg", "README.md",
];
for (const f of requiredFiles) check(`есть ${f}`, existsSync(resolve(ROOT, f)));

const refs = [...html.matchAll(/(?:href|src)="((?:\/)?(?:assets|favicon)[^"#?]*)"/g)].map((m) => m[1]);
check("в разметке есть ссылки на локальные ассеты", refs.length >= 3);
for (const ref of [...new Set(refs)]) {
  const p = ref.replace(/^\//, "").split("?")[0];
  check(`ассет существует: ${ref}`, existsSync(resolve(ROOT, p)));
}
for (const f of ["assets/css/style.css", "assets/js/main.js"]) {
  if (existsSync(resolve(ROOT, f))) check(`${f} не пустой`, statSync(resolve(ROOT, f)).size > 500);
}

section("Язык, заголовки, SEO");
check('lang="ru"', /<html[^>]+lang="ru"/.test(html));
check("viewport", /<meta[^>]+name="viewport"/.test(html));
check("theme-color", /<meta[^>]+name="theme-color"/.test(html));

const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
check(`title задан и по длине (${title.length})`, title.length >= 15 && title.length <= 70, title);

const desc = (html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/) || [])[1] || "";
const descLen = decode(desc).length;
check(`description задан и по длине (${descLen})`, descLen >= 60 && descLen <= 170);
check("canonical", html.includes(`<link rel="canonical" href="${SITE_URL}"`));
for (const prop of ["og:title", "og:description", "og:type", "og:locale", "og:site_name"]) {
  check(prop, new RegExp(`property="${prop}"`).test(html));
}
check("og:locale = ru_RU", /property="og:locale"[^>]+content="ru_RU"/.test(html));
check("twitter:card", /name="twitter:card"/.test(html));
const ogImage = (html.match(/property="og:image" content="([^"]+)"/) || [])[1] || "";
check("og:image — абсолютный URL", ogImage.startsWith(SITE_URL), ogImage);
check("og:image существует в репозитории", ogImage && existsSync(resolve(ROOT, ogImage.replace(SITE_URL, ""))));
check("og:image:width/height", /og:image:width" content="1200"/.test(html) && /og:image:height" content="630"/.test(html));
check("twitter:card = summary_large_image", /name="twitter:card" content="summary_large_image"/.test(html));

const h1s = [...html.matchAll(/<h1[\s>]/g)].length;
check(`ровно один h1 (${h1s})`, h1s === 1);

const jsonld = (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1];
let parsed = null;
try { parsed = JSON.parse(jsonld); } catch { /* ниже */ }
check("JSON-LD корректный JSON", !!parsed);
check('JSON-LD @type = Person', parsed && parsed["@type"] === "Person");
check("JSON-LD alternateName задан", parsed && !!parsed.alternateName);
check("JSON-LD url указывает на сайт", parsed && parsed.url === SITE_URL);
check("JSON-LD sameAs → GitHub", parsed && JSON.stringify(parsed.sameAs || []).includes("github.com/Erzkanzler2k"));

section("Структура и доступность");
for (const tag of ["header", "nav", "main", "footer", "section"]) {
  check(`есть <${tag}>`, new RegExp(`<${tag}[\\s>]`).test(html));
}
check("skip-link на #main", /class="skip-link"[^>]+href="#main"/.test(html) && /id="main"/.test(html));
check("меню имеет aria-label", /<nav[^>]+aria-label="[^"]+"/.test(html));
check("есть aria-hidden у декоративных слоёв", /aria-hidden="true"/.test(html));
check("кнопка мобильного меню с aria-expanded", /aria-expanded="false"/.test(html));
check("aria-label на pre только с явной ролью", !/<pre(?![^>]*role=)[^>]*aria-label=/.test(html));

const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
check("у всех img есть alt", imgs.every((t) => /\balt="/.test(t)), `${imgs.filter((t) => !/alt="/.test(t)).length} без alt`);

section("Ссылки");
const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
const inPage = hrefs.filter((h) => h.startsWith("#"));
for (const h of [...new Set(inPage)]) {
  check(`якорь ${h} ведёт к существующему id`, new RegExp(`id="${h.slice(1)}"`).test(html));
}
const external = hrefs.filter((h) => /^https?:\/\//.test(h));
check("нет внешних http:// (только https)", !external.some((h) => h.startsWith("http://")));
check("все внешние ссылки — https", external.every((h) => h.startsWith("https://")));

const blank = [...html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].map((m) => m[0]);
check("target=_blank с rel=noopener", blank.every((t) => /rel="[^"]*noopener/.test(t)), `${blank.filter((t) => !/noopener/.test(t)).length} без rel`);
check("нет inline-обработчиков (onclick и т.п.)", !/\son(click|load|error|mouseover)=/i.test(html));

section("Контент");
const cards = [...html.matchAll(/<a class="work"/g)].length;
check(`карточек проектов ≥ 6 (${cards})`, cards >= 6);
const ghLinks = [...html.matchAll(/https:\/\/github\.com\/Erzkanzler2k\/([A-Za-z0-9._-]+)/g)].map((m) => m[1]);
check("ссылки на GitHub-проекты", new Set(ghLinks).size >= 6, `уникальных: ${new Set(ghLinks).size}`);
check("нет lorem ipsum", !/lorem\s+ipsum/i.test(html));
check("нет незаполненных плейсхолдеров", !/\{\{|\bTODO\b|TODO:/i.test(html));
check("есть секции #about #projects #skills #contact", ["about", "projects", "skills", "contact"].every((id) => html.includes(`id="${id}"`)));
check("в списке работ есть ссылка на все репозитории", html.includes("?tab=repositories"));

section("Инфраструктура деплоя");
check("robots.txt ссылается на sitemap", read("robots.txt").includes(`Sitemap: ${SITE_URL}sitemap.xml`));
check("robots.txt не запрещает индексацию", !/Disallow:\s*\/\s*$/m.test(read("robots.txt")));
const sitemap = read("sitemap.xml");
check("sitemap содержит продовый URL", sitemap.includes(`<loc>${SITE_URL}</loc>`));
check("sitemap валидный XML-каркас", /<urlset[\s\S]*<\/urlset>/.test(sitemap));
check("404.html ведёт на главную", /href="\/"/.test(read("404.html")));


section("Честность контента (регресс-гарды)");
const banned = ["50k+", "★2.3k", "10k+", "Featured в Google Play", "3 коммерческих", "3 проекта в проде", "MVP за 3 недели"];
for (const b of banned) check(`нет непроверяемой метрики «${b}»`, !html.includes(b));

section("SEO: согласованность URL");
const ogUrl = (html.match(/property="og:url" content="([^"]+)"/) || [])[1] || "";
check("og:url = canonical", ogUrl === SITE_URL, ogUrl);
const twImage = (html.match(/name="twitter:image" content="([^"]+)"/) || [])[1] || "";
check("twitter:image абсолютный", twImage.startsWith(SITE_URL), twImage);
check('rel="me" на GitHub', /<link[^>]+rel="me"[^>]+href="https:\/\/github\.com\/Erzkanzler2k"/.test(html));
check("meta author", /<meta[^>]+name="author"/.test(html));
check("meta robots index", /<meta[^>]+name="robots"[^>]+content="index/.test(html));

section("Шрифты: preload и @font-face");
const preloadHrefs = [...html.matchAll(/<link[^>]+rel="preload"[^>]+as="font"[^>]+href="([^"]+)"/g)].map((m) => m[1]);
check("есть preload шрифтов", preloadHrefs.length >= 2, String(preloadHrefs.length));
for (const h of preloadHrefs) check(`preload-файл существует: ${h}`, existsSync(resolve(ROOT, h.replace(/^\//, ""))));
const css = read("assets/css/style.css");
const fontSrcs = [...css.matchAll(/src:\s*url\(["']\.\.\/fonts\/([^"']+)["']\)/g)].map((m) => m[1]);
check("есть @font-face", fontSrcs.length >= 2, String(fontSrcs.length));
for (const f of [...new Set(fontSrcs)]) check(`файл шрифта существует: ${f}`, existsSync(resolve(ROOT, "assets/fonts", f)));
check("нет внешних Google Fonts", !html.includes("fonts.googleapis.com") && !read("404.html").includes("fonts.googleapis.com"));
check("404 использует локальные шрифты", /\/assets\/fonts\//.test(read("404.html")));

section("PWA и иконки");
const manifestPath = "manifest.webmanifest";
check("есть manifest.webmanifest", existsSync(resolve(ROOT, manifestPath)));
let manifest = null;
try { manifest = JSON.parse(read(manifestPath)); } catch { /* ниже */ }
check("manifest — валидный JSON", !!manifest);
if (manifest) {
  for (const k of ["name", "short_name", "start_url", "display", "theme_color", "background_color"]) check(`manifest.${k}`, !!manifest[k]);
  check("manifest.display = standalone", manifest.display === "standalone");
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  check("manifest.icons ≥ 2", icons.length >= 2, String(icons.length));
  check("иконка 192", icons.some((i) => i.sizes === "192x192"));
  check("иконка 512", icons.some((i) => i.sizes === "512x512"));
  for (const i of icons) check(`иконка существует: ${i.src}`, existsSync(resolve(ROOT, i.src.replace(/^\//, ""))));
}
check("manifest подключён", /<link[^>]+rel="manifest"/.test(html));
const apple = (html.match(/<link[^>]+rel="apple-touch-icon"[^>]+href="([^"]+)"/) || [])[1] || "";
check("apple-touch-icon подключён", !!apple);
if (apple) check("apple-touch-icon существует", existsSync(resolve(ROOT, apple.replace(/^\//, ""))));

section("Hero visual: P2P-сессия");
check("есть блок .session", /class="session"/.test(html));
check("сессия подписана для AT", /aria-labelledby="session-title"/.test(html) && /id="session-title"/.test(html));
check("в сессии два узла", (html.match(/class="session__node"/g) || []).length === 2);
check("нет фейкового терминала", !/class="terminal/.test(html) && !/terminal-body/.test(html));
check("нет data-reveal", !/data-reveal/.test(html));

section("Доступность: фокус, тач, уровни");
check("нет англ. aria-label уровней", !/aria-label="(Expert|Proficient|Familiar)"/.test(html));
check("уровни навыков — текст, не точки", !/[●○]/.test(html) && /class="tag__level"/.test(html));
check("CSS: глобальный focus-visible", /:focus-visible\s*\{/.test(css));
check("CSS: touch-action", css.includes("touch-action: manipulation"));
check("CSS: text-wrap balance", css.includes("text-wrap: balance"));

section("Производительность");
check("нет внешних render-blocking стилей", !/<link[^>]+rel="stylesheet"[^>]+href="https?:\/\//.test(html));
const cssKb = statSync(resolve(ROOT, "assets/css/style.css")).size / 1024;
check(`CSS в бюджете (${cssKb.toFixed(1)}KB < 60)`, cssKb < 60);

section("Unslop: анти-слоп гарды");
check("нет фиолетового/цианового", !/#8b5cf6|#22d3ee|#6d8bff|rgba\(139, 92, 246/.test(css));
check("нет --gradient", !css.includes("--gradient"));
check("нет gradient text", !/background-clip:\s*text/.test(css));
check("нет бесконечных анимаций", !/animation:[^;]*infinite/.test(css));
check("нет uppercase-лейблов", !/text-transform:\s*uppercase/.test(css));
check("нет блобов, сетки и шума", !/\.aurora|\.grid-overlay|\.grain/.test(css) && !/class="(aurora|grain|grid-overlay)/.test(html));
check("кнопки не пилюли", /--radius-control:\s*8px/.test(css) && !/--radius-control:\s*999px/.test(css));
check("один акцент", (css.match(/--accent:/g) || []).length === 1);
check("нет Unbounded", !/Unbounded/.test(css) && !existsSync(resolve(ROOT, "assets/fonts/unbounded-400.woff2")));
check("нет emoji", !/[\u{1F300}-\u{1FAFF}]/u.test(html));

section("Web Interface Guidelines");
const notFound = read("404.html");
check("404: есть h1", /<h1[\s>]/.test(notFound));
check("404: есть main", /<main[\s>]/.test(notFound));
check("нет мёртвого .js-скрипта", !html.includes("document.documentElement.classList"));
check("brand translate=no", /class="brand__text" translate="no"/.test(html));
check("hero meta с &nbsp;", (html.match(/&nbsp;/g) || []).length >= 3);
check("section-index aria-hidden", (html.match(/class="section-index" aria-hidden="true"/g) || []).length === 4);
check("англ. токены с lang=en", /lang="en"/.test(html));
check("CSS: font-display swap", /font-display:\s*swap/.test(css) && !/font-display:\s*optional/.test(css));
check("CSS: body без overflow-x hidden", !/body\s*\{[^}]*overflow-x/.test(css));
check("CSS: нет 11px текста", !/font-size:\s*11px/.test(css));
check("CSS: overscroll-behavior", /overscroll-behavior:\s*contain/.test(css) && /overscroll-behavior:\s*none/.test(css));

section("CI");
check("есть workflow", existsSync(resolve(ROOT, ".github/workflows/checks.yml")));
if (existsSync(resolve(ROOT, ".github/workflows/checks.yml"))) {
  const wf = read(".github/workflows/checks.yml");
  check("workflow запускает npm test", wf.includes("npm test"));
}

section("Service worker");
const sw = read("sw.js");
check("SW кэширует manifest", sw.includes("manifest.webmanifest"));
check("SW кэширует иконки", sw.includes("icon-192") || sw.includes("icon-512"));

console.log(failed === 0 ? "\n\x1b[32mВСЕ ПРОВЕРКИ ЗЕЛЁНЫЕ\x1b[0m\n" : `\n\x1b[31mПРОВАЛЕНО: ${failed}\x1b[0m\n`);
process.exit(failed === 0 ? 0 : 1);
