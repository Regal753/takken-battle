"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const baseUrl = process.env.TAKKEN_BASE_URL || "http://127.0.0.1:8783/";
const chromePath = process.env.TAKKEN_CHROME_PATH;
const topics = [
  ["license", "宅建業の免許（宅建業の定義）"],
  ["nonconformity", "契約不適合責任"],
  ["co-ownership", "共有"],
  ["building-ratios", "建蔽率・容積率"],
  ["stamp-tax", "印紙税"]
];
const hubTitle = "宅建試験の論点一覧";
const url = (path) => new URL(path, baseUrl).href;

async function checkPage(page, path, title, { controlled = false, offline = false } = {}) {
  const response = await page.goto(url(path), { timeout: 20000 });
  assert.equal(response.status(), 200, path);
  assert.equal(response.fromServiceWorker(), controlled, `${path}: unexpected service worker state`);
  assert.equal(await page.locator("main h1").textContent(), title);
  assert.equal(await page.locator(".app-root").count(), 0, `${path}: received the app shell`);
  assert.equal(await page.locator('a.app-link').evaluate((a) => a.href), url(""));
  const styles = await page.locator("body").evaluate((body) => ({
    responsive: body.scrollWidth <= document.documentElement.clientWidth,
    loaded: getComputedStyle(body).maxWidth !== "none",
  }));
  assert.deepEqual(styles, { responsive: true, loaded: true }, `${path}: ${offline ? "offline" : "online"} layout`);
}

(async () => {
  const browser = await chromium.launch(chromePath
    ? { headless: true, executablePath: chromePath }
    : { headless: true, channel: "chrome" });
  try {
    const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const crawler = await staticContext.newPage();
    await crawler.goto(baseUrl);
    const hubLink = crawler.getByRole("link", { name: hubTitle });
    assert.equal(await hubLink.evaluate((a) => a.href), url("rules/"));
    await checkPage(crawler, "rules/", hubTitle);
    assert.equal(await crawler.locator(".topic-list a").count(), topics.length);
    for (const [id, title] of topics) {
      await checkPage(crawler, `rules/${id}/`, title);
      const question = crawler.locator(".question").first();
      await question.locator("summary").click();
      assert.match(await question.locator("details strong").innerText(), /^正解 [1-4]/);
    }
    await staticContext.close();

    const context = await browser.newContext();
    const page = await context.newPage();
    await checkPage(page, "rules/license/", topics[0][1]);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 20000 });
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), url(""));
    await checkPage(page, "rules/nonconformity/", topics[1][1], { controlled: true });
    const onlineMissing = await page.goto(url("rules/missing/"));
    assert.equal(onlineMissing.status(), 404, "unknown rule URLs must preserve the server's 404");

    await context.setOffline(true);
    const offline = { controlled: true, offline: true };
    await checkPage(page, "rules", hubTitle, offline);
    for (const [id, title] of topics) await checkPage(page, `rules/${id}/`, title, offline);
    await checkPage(page, "rules/stamp-tax?offline=1", "印紙税", offline);
    assert.equal(page.url(), url("rules/stamp-tax/?offline=1"));
    await checkPage(page, "rules/license/index.html?offline=1", topics[0][1], offline);
    await assert.rejects(page.goto(url("rules/missing/"), { timeout: 10000 }), /net::ERR_FAILED/,
      "unknown offline rules must fail without falling back to the app shell");
  } finally {
    await browser.close();
  }
  console.log("Audit-TakkenRulePagesUi: OK (JS disabled, fresh topic visit, controlled navigation, offline pages and aliases, unknown paths)");
})().catch((error) => { console.error(error); process.exitCode = 1; });
