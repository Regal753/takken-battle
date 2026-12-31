"use strict";

// 冒険のホーム：開始・中断・再開・各ページ・地図・単元の問題を、通常の入口（?review なし）から確かめる。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const PAGES = ["business", "rights", "restrictions", "tax", "calculation", "reform", "review", "exam", "vocabulary", "progress", "settings"];

function serve(root) {
  return new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      const relative = decodeURIComponent(new URL(request.url, "http://localhost").pathname).replace(/^\/+/, "") || "index.html";
      const file = path.resolve(root, relative);
      if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      fs.createReadStream(file).pipe(response);
    });
    server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((done) => server.close(done)) }));
  });
}

const screen = (page) => page.evaluate(() => ({ view: document.body.dataset.questView || "", play: document.body.dataset.questPlay || "", page: document.body.dataset.questPage || "" }));

async function noOverflow(page, label) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(extra <= 1, `${label}: horizontal overflow ${extra}px`);
}

async function auditViewport(browser, base, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(String(error)));
  const label = `${viewport.width}px`;
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.body.dataset.questView === "home");
  await noOverflow(page, `${label} home`);

  // 開始ボタンは最初の画面に収まり、下部タブに隠れない。
  const start = await page.locator("#questHomeStart").boundingBox();
  const tabs = await page.locator(".quest-home-tabs").boundingBox();
  assert.ok(start && tabs && start.y + start.height <= tabs.y, `${label}: start button must be visible above the tabs`);
  const small = await page.$$eval("#questHome button", (buttons) => buttons.filter((button) => button.getClientRects().length && (button.offsetHeight < 44 || button.offsetWidth < 44)).map((button) => button.textContent.trim()));
  assert.deepEqual(small, [], `${label}: home controls must be at least 44px`);

  // 地図には5単元が並び、いまの単元は1つ。
  assert.equal(await page.locator("#questHomePath .quest-node").count(), 5);
  assert.equal(await page.locator('#questHomePath .quest-node[data-here="true"]').count(), 1);
  assert.deepEqual(await page.$$eval("#questHomeAreas small", (items) => items.map((item) => /^\d+ \/ [1-9]\d* 単元$/.test(item.textContent))), [true, true, true, true]);

  for (const nav of PAGES) {
    await page.locator(`#questHome [data-home-nav="${nav}"]`).click();
    await page.waitForFunction(() => document.body.dataset.questView === "page");
    assert.ok((await page.locator("#questPageTitle").textContent()).trim(), `${label} ${nav}: page title`);
    assert.ok(await page.locator("[data-quest-current]:visible").count(), `${label} ${nav}: page body`);
    assert.equal(await page.locator("#questHome").isVisible(), false);
    await noOverflow(page, `${label} ${nav}`);
    await page.locator("#questPageBack").click();
    assert.equal((await screen(page)).view, "home", `${label} ${nav}: back`);
  }

  // 今日のセット：問題だけの画面で始まり、中断してホームに戻り、同じ問題から再開できる。
  await page.locator("#questHomeStart").click();
  await page.waitForFunction(() => document.body.dataset.questPlay === "drill");
  assert.equal(await page.locator("#questPlayCount").textContent(), "1/20");
  assert.equal(await page.locator("#todayCommandPanel").isVisible(), false);
  await noOverflow(page, `${label} drill`);
  const prompt = await page.locator(".practical-drill-prompt").innerText();
  await page.locator("#questPlayClose").click();
  await page.waitForFunction(() => document.body.dataset.questView === "home");
  assert.equal(await page.locator("#questHomeStart").textContent(), "つづきから再開");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.body.dataset.questView === "home");
  assert.equal(await page.locator("#questHomeStart").textContent(), "つづきから再開", `${label}: resume survives reload`);
  await page.locator("#questHomeStart").click();
  await page.waitForFunction(() => document.body.dataset.questPlay === "drill");
  assert.equal(await page.locator(".practical-drill-prompt").innerText(), prompt, `${label}: the same question must resume`);
  await page.locator("#questPlayClose").click();
  await page.waitForFunction(() => document.body.dataset.questView === "home");

  // 全単元の地図：4分野の見出しに、その分野の絵が付く。
  await page.locator("#questHomeMap").click();
  await page.locator(".quest-map").waitFor();
  const areas = await page.$$eval(".quest-map .quest-region", (items) => items.map((item) => item.dataset.area));
  assert.ok(["business", "rights", "restrictions", "tax"].every((area) => areas.includes(area)), `${label}: map areas ${areas}`);
  await page.locator(".quest-map-close").click();
  await page.locator(".quest-map").waitFor({ state: "detached" });

  assert.deepEqual(errors, [], `${label}: console errors`);
  await context.close();
}

// 送り先を告げない開始（模試・事例実戦・読後の続き）でも問題の画面へ移り、ホームから再開できる。
async function auditSilentStart(browser, base, nav, name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator(`#questHome [data-home-nav="${nav}"]`).click();
  await page.locator("[data-quest-current] button:visible").filter({ hasText: name }).first().click();
  await page.waitForFunction(() => document.body.dataset.questPlay === "chapter", null, { timeout: 5000 });
  const question = await page.locator(".question-text").innerText();
  await page.locator("#questPlayClose").click();
  assert.equal((await screen(page)).view, "home", `${name}: back`);
  if (nav === "exam") {
    await page.locator("#questHomeStart").click();
    await page.waitForFunction(() => document.body.dataset.questPlay === "chapter");
    assert.equal(await page.locator(".question-text").innerText(), question, `${name}: resume`);
    await page.locator("#questPlayClose").click();
    await page.locator('#questHome [data-home-nav="exam"]').click();
    await page.locator("[data-quest-current] button:visible").filter({ hasText: /再開/ }).first().click();
    await page.waitForFunction(() => document.body.dataset.questPlay === "chapter");
  }
  await context.close();
}

async function auditChapter(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator('#questHomePath .quest-node[data-here="true"]').click();
  await page.waitForFunction(() => document.body.dataset.questPlay === "chapter");
  assert.equal(await page.locator(".choice-button:visible").count() > 1, true);
  await page.locator(".choice-button").first().click();
  await page.locator("#dockNextButton:not([disabled])").waitFor();
  // 下のバーがせり上がり終わるのを待つ。
  await page.waitForFunction(() => document.querySelector("#dockNextButton").getBoundingClientRect().bottom <= innerHeight, null, { timeout: 3000 }).catch(() => {});
  const dock = await page.$$eval("#dockUnsureButton, #dockExplainButton, #dockNextButton", (buttons) => buttons.map((button) => {
    const box = button.getBoundingClientRect();
    return { id: button.id, inside: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, fits: button.scrollWidth <= button.clientWidth + 1 };
  }));
  assert.ok(dock.every((button) => button.inside && button.fits), `answer dock layout ${JSON.stringify(dock)}`);
  await page.locator("#questPlayClose").click();
  assert.equal((await screen(page)).view, "home");

  // 「すべてのメニュー」と確認用の別保存は、従来の1ページ表示。
  await page.locator('#questHome [data-home-nav="settings"]').click();
  await page.locator("#questShowAll").click();
  assert.equal((await screen(page)).view, "");
  assert.equal(await page.locator("#todayCommandPanel").isVisible(), true);
  await page.goto(`${base}?review=quest-home`, { waitUntil: "networkidle" });
  assert.equal((await screen(page)).view, "");
  await page.goto(`${base}?review=quest-home&view=home`, { waitUntil: "networkidle" });
  assert.equal((await screen(page)).view, "home");
  await context.close();
}

(async () => {
  const server = process.env.TAKKEN_BASE_URL ? { url: process.env.TAKKEN_BASE_URL, close: async () => {} } : await serve(process.cwd());
  const browser = await chromium.launch(process.env.TAKKEN_CHROME_PATH ? { headless: true, executablePath: process.env.TAKKEN_CHROME_PATH } : { headless: true, channel: "chrome" });
  try {
    const viewports = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 860 }];
    await Promise.all([...viewports.map((viewport) => auditViewport(browser, server.url, viewport)), auditChapter(browser, server.url),
      auditSilentStart(browser, server.url, "exam", /令和実戦50問/), auditSilentStart(browser, server.url, "review", /事例実戦A/), auditSilentStart(browser, server.url, "review", /読後残り/)]);
    console.log(JSON.stringify({ status: "ok", audit: "quest-home-ui", viewports: 3, pages: PAGES.length }));
  } finally {
    await browser.close();
    await server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
