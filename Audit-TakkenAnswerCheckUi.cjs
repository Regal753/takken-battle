#!/usr/bin/env node
"use strict";

// 問題だけの画面の答え合わせ（answer-check.js）を実際のブラウザで確かめる。
// 選択肢を押しても答えにならず、「チェック」で本体の答えが記録され、緑か赤の帯から「続ける」で次へ進む。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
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

const shots = [];
async function shot(page, name) {
  const image = await page.screenshot({ type: "jpeg", quality: 55 });
  shots.push(name);
  const dir = path.join(process.cwd(), "output", "playwright", "answer-check");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.jpg`), image);
  if (process.env.TAKKEN_ANSWER_CHECK_SHOTS !== "0") console.log(`ANSWER_CHECK_SHOT ${name} ${image.toString("base64")}`);
}

async function answerWithCheck(page, scope, label) {
  const choices = page.locator(`${scope} :is(.practical-drill-choice, .choice-button)`);
  await choices.first().waitFor({ state: "visible" });
  const feedback = scope === "#practicalDrillChoices" ? "#practicalDrillFeedback" : "#feedbackBox";
  assert.equal(await page.locator(".qcheck").isVisible(), true, `${label}: the check bar is shown`);
  assert.equal(await page.locator('[data-qcheck="check"]').isDisabled(), true, `${label}: チェック waits for a choice`);
  await choices.first().click();
  assert.equal(await page.locator(".is-qcheck-pending").count(), 1, `${label}: a tap only selects`);
  assert.equal(await page.locator(feedback).evaluate((node) => node.hidden), true, `${label}: selecting alone does not answer`);
  await page.locator('[data-qcheck="check"]').click();
  await page.waitForFunction(() => ["correct", "wrong"].includes(document.querySelector(".qcheck")?.dataset.state));
  const result = await page.locator(".qcheck").getAttribute("data-state");
  assert.equal(await page.locator(feedback).evaluate((node) => node.hidden), false, `${label}: チェック records the answer`);
  assert.equal(await page.locator(feedback).isVisible(), false, `${label}: the long explanation waits behind くわしく見る`);
  if (result === "wrong") assert.match(await page.locator(".qcheck-answer").textContent(), /^正解：.+/);
  return result;
}

(async () => {
  const server = process.env.TAKKEN_BASE_URL ? { url: process.env.TAKKEN_BASE_URL, close: async () => {} } : await serve(process.cwd());
  const browser = await chromium.launch(process.env.TAKKEN_CHROME_PATH ? { headless: true, executablePath: process.env.TAKKEN_CHROME_PATH } : { headless: true, channel: "chrome" });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(String(error)));
  try {
    await page.goto(server.url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.body.dataset.questView === "home" && window.TAKKEN_ANSWER_CHECK);
    assert.equal(await page.evaluate(() => window.TAKKEN_ANSWER_CHECK.isOn()), false, "automation keeps the instant answer unless forced");

    // ノック：選ぶ→チェック→帯→続ける。
    await page.locator("#questHomeStart").click();
    await page.waitForFunction(() => document.body.dataset.questPlay === "drill");
    await page.evaluate(() => window.TAKKEN_ANSWER_CHECK.force(true));
    await shot(page, "1-drill-question");
    const before = (await page.locator(".practical-drill-prompt").innerText()).slice(0, 80);
    const drillResult = await answerWithCheck(page, "#practicalDrillChoices", "drill");
    await page.waitForTimeout(350);
    await shot(page, `2-drill-${drillResult}`);
    if (drillResult === "correct") {
      assert.deepEqual(await page.locator(".qcheck-actions button").allTextContents(), ["根拠まで言えた", "迷った"]);
    } else {
      assert.deepEqual(await page.locator(".qcheck-actions button").allTextContents(), ["続ける"]);
    }
    await page.locator('[data-qcheck="more"]').click();
    assert.equal(await page.locator("#practicalDrillFeedback").isVisible(), true, "くわしく見る opens the full explanation");
    await shot(page, "3-drill-details");
    await page.locator(".qcheck-actions .qcheck-primary").click();
    await page.waitForFunction((previous) => {
      const prompt = document.querySelector(".practical-drill-prompt");
      return prompt && prompt.innerText.slice(0, 80) !== previous && document.querySelector(".qcheck")?.dataset.state !== "correct";
    }, before, { timeout: 5000 });
    // 上の数字は次の描画で変わるので、変わるのを待ってから確かめる。
    await page.waitForFunction(() => document.querySelector("#questPlayCount")?.textContent === "2/20", null, { timeout: 3000 })
      .catch(() => {});
    assert.equal(await page.locator("#questPlayCount").textContent(), "2/20", "続ける moves to the next question");
    assert.notEqual(await page.locator(".qcheck").getAttribute("data-state"), "wrong");
    await page.locator("#questPlayClose").click();
    await page.waitForFunction(() => document.body.dataset.questView === "home");
    await page.locator(".qcheck").waitFor({ state: "hidden", timeout: 2000 }); // the bar leaves with the question screen

    // 単元の問題：同じ答え方。
    await page.locator('#questHomePath .quest-node[data-here="true"]').click();
    await page.waitForFunction(() => document.body.dataset.questPlay === "chapter");
    const question = await page.locator(".question-text").innerText();
    const chapterResult = await answerWithCheck(page, "#choices", "chapter");
    assert.equal(await page.locator(".answer-dock").isVisible(), false, "the band replaces the old answer dock");
    await page.waitForTimeout(350);
    await shot(page, `4-chapter-${chapterResult}`);
    await page.locator(".qcheck-actions .qcheck-primary").click();
    await page.waitForFunction((previous) => document.querySelector(".question-text")?.innerText !== previous, question, { timeout: 6000 });
    await page.waitForFunction(() => document.querySelector(".qcheck")?.dataset.state === "idle", null, { timeout: 3000 });
    await shot(page, "5-chapter-next");

    assert.deepEqual(errors, [], "no console errors");
    console.log(`Audit-TakkenAnswerCheckUi: OK (${shots.join(", ")})`);
  } finally {
    await context.close();
    await browser.close();
    await server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
