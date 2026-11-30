#!/usr/bin/env node
// Живой smoke-тест в реальном браузере (Playwright + Chromium).
// Файлы отдаются через route-перехват, поэтому тест не зависит от сети и
// от возможности браузера ходить в loopback. Проверяется поведение, не разметка.
// Код возврата 1, если хоть одна проверка упала.
import { readFile } from "node:fs/promises";
import { readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, normalize, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "http://portfolio.local";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

// В некоторых окружениях браузер Playwright уже скачан под другую минорную
// версию. Не падаем — берём первый доступный Chromium из кэша.
function findChromium() {
  const root = join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(root)) return undefined;
  const full = [];
  const shell = [];
  for (const dir of readdirSync(root)) {
    if (dir.startsWith("chromium-")) {
      full.push(join(root, dir, "chrome-linux64", "chrome"));
    } else if (dir.startsWith("chromium_headless_shell-")) {
      shell.push(join(root, dir, "chrome-headless-shell-linux64", "chrome-headless-shell"));
    }
  }
  return [...full, ...shell].find((p) => existsSync(p));
}

let failed = 0;
const ok = (name) => console.log(`  \x1b[32m✓\x1b[0m ${name}`);
const bad = (name, detail) => {
  failed++;
  console.log(`  \x1b[31m✗\x1b[0m ${name}${detail ? ` — ${detail}` : ""}`);
};
const check = (name, cond, detail) => (cond ? ok(name) : bad(name, detail));

const executablePath = findChromium();
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  serviceWorkers: "block",
});

await context.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const file = normalize(join(ROOT, pathname));
  if (!file.startsWith(ROOT)) {
    await route.fulfill({ status: 403, body: "forbidden" });
    return;
  }
  try {
    const body = await readFile(file);
    await route.fulfill({
      status: 200,
      contentType: MIME[extname(file)] || "application/octet-stream",
      body,
    });
  } catch {
    const body = await readFile(join(ROOT, "404.html"));
    await route.fulfill({ status: 404, contentType: "text/html; charset=utf-8", body });
  }
});

const page = await context.newPage();
const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(String(err)));

try {
  const resp = await page.goto(BASE + "/", { waitUntil: "load" });
  check("страница отвечает 200", resp && resp.status() === 200, resp && String(resp.status()));

  console.log("\n\x1b[1mБазовая загрузка\x1b[0m");
  check("h1 видим", await page.locator("h1").first().isVisible());
  check("title непустой", (await page.title()).length > 10);
  check("нет ошибок консоли", consoleErrors.length === 0, consoleErrors.join(" | "));
  check(
    "шрифты загрузились",
    (await page.evaluate(() => document.fonts.ready.then(() => document.fonts.status))) === "loaded"
  );

  console.log("\n\x1b[1mHero visual\x1b[0m");
  check("панель P2P-сессии видна", await page.locator(".session").isVisible());
  check("в сессии два узла", (await page.locator(".session__node").count()) === 2);
  check(
    "заголовок без градиента",
    await page.evaluate(() => getComputedStyle(document.querySelector("h1")).backgroundImage === "none")
  );
  check(
    "фон страницы — чернильный",
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor === "rgb(11, 13, 20)")
  );

  console.log("\n\x1b[1mЯкоря и раскладка (1440)\x1b[0m");
  await page.locator('.nav__list a[href="#projects"]').click();
  const anchorOk = await page
    .waitForFunction(
      () => {
        const el = document.querySelector("#projects");
        const top = el.getBoundingClientRect().top;
        return top > -5 && top < 140;
      },
      null,
      { timeout: 3000 }
    )
    .then(() => true)
    .catch(() => false);
  check("переход к #projects попадает под шапку", anchorOk);
  const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("нет горизонтального скролла на 1440", overflow1440 <= 1, String(overflow1440));

  console.log("\n\x1b[1mСекции\x1b[0m");
  const heights = await page.evaluate(() => {
    const ids = ["about", "projects", "skills", "approach", "contact"];
    return ids.map((id) => ({ id, h: document.getElementById(id).getBoundingClientRect().height }));
  });
  for (const { id, h } of heights) check(`секция #${id} имеет высоту`, h > 100, `${Math.round(h)}px`);
  const hiddenSections = await page.evaluate(
    () => [...document.querySelectorAll("main section")].filter((el) => getComputedStyle(el).opacity !== "1").length
  );
  check("все секции видимы", hiddenSections === 0, `${hiddenSections} скрытых`);

  console.log("\n\x1b[1mФокус и skip-link\x1b[0m");
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    const s = getComputedStyle(el);
    return { cls: el.className, text: (el.textContent || "").trim(), outline: s.outlineStyle, width: s.outlineWidth };
  });
  check("первый Tab — skip-link", focused && String(focused.cls).includes("skip-link"), JSON.stringify(focused));
  check(
    "у skip-link видимый фокус",
    focused && focused.outline !== "none" && focused.width !== "0px",
    JSON.stringify(focused)
  );

  console.log("\n\x1b[1mМобильное меню (390)\x1b[0m");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + "/", { waitUntil: "load" });
  const navToggle = page.locator("#nav-toggle");
  check("кнопка меню видна", await navToggle.isVisible());
  await navToggle.click();
  check("меню открылось", (await navToggle.getAttribute("aria-expanded")) === "true");
  check("nav получил is-open", (await page.locator(".nav.is-open").count()) === 1);
  await page.locator('.nav__list a[href="#skills"]').click();
  await page.waitForTimeout(150);
  check("меню закрылось после клика по ссылке", (await navToggle.getAttribute("aria-expanded")) === "false");
  const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("нет горизонтального скролла на 390", overflow390 <= 1, String(overflow390));

  console.log("\n\x1b[1mМобильное меню (320)\x1b[0m");
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(BASE + "/", { waitUntil: "load" });
  const overflow320 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("нет горизонтального скролла на 320", overflow320 <= 1, String(overflow320));

  console.log("\n\x1b[1mPWA и 404\x1b[0m");
  const manifestStatus = await page.evaluate(async () => (await fetch("/manifest.webmanifest")).status);
  check("manifest отдаётся 200", manifestStatus === 200, String(manifestStatus));
  const iconStatus = await page.evaluate(async () => (await fetch("/assets/img/icon-192.png")).status);
  check("иконка 192 отдаётся 200", iconStatus === 200, String(iconStatus));
  const notFound = await page.goto(BASE + "/definitely-missing-page", { waitUntil: "domcontentloaded" });
  check("404 отдаёт статус 404", notFound && notFound.status() === 404, notFound && String(notFound.status()));
  check("404 показывает заголовок 404", (await page.locator(".code").innerText()) === "404");
} finally {
  await context.close();
  await browser.close();
}

console.log(
  failed === 0 ? "\n\x1b[32mSMOKE: ВСЁ ЗЕЛЁНОЕ\x1b[0m\n" : `\n\x1b[31mSMOKE: ПРОВАЛЕНО: ${failed}\x1b[0m\n`
);
process.exit(failed === 0 ? 0 : 1);
