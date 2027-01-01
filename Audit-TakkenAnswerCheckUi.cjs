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
  if (process.env.TAKKEN_ANSWER_CHECK_SHOTS === "1") console.log(`ANSWER_CHECK_SHOT ${name} ${image.toString("base64")}`);
}

async function answerWithCheck(page, scope, label) {
  const choices = page.locator(`${scope} :is(.practical-drill-choice, .choice-button)`);
  await choices.first().waitFor({ state: "visible" });
  const feedback = scope === "#practicalDrillChoices" ? "#practicalDrillFeedback" : "#feedbackBox";
  assert.equal(await page.locator(".qcheck").isVisible(), true, `${label}: the check bar is shown`);
  assert.equal(await page.locator('[data-qcheck="check"]').isDisabled(), true, `${label}: チェック waits for a choice`);
  await choices.first().click();
  assert.equal(await choices.first().getAttribute("aria-pressed"), "true");
  await choices.nth(1).click();
  assert.equal(await choices.first().getAttribute("aria-pressed"), "false");
  await choices.nth(1).click();
  assert.equal(await page.locator('[data-qcheck="check"]').isDisabled(), true, "a second tap clears the selection");
  await choices.first().click();
  assert.equal(await page.locator(".is-qcheck-pending").count(), 1, `${label}: a tap only selects`);
  assert.equal(await page.locator(feedback).evaluate((node) => node.hidden), true, `${label}: selecting alone does not answer`);
  // 同じ場所を続けて押しても、自己評価や次問に二度目のクリックを渡さない。
  const check = await page.locator('[data-qcheck="check"]').boundingBox();
  await page.mouse.dblclick(check.x + check.width / 2, check.y + check.height / 2, { delay: 35 });
  await page.waitForFunction(() => ["correct", "wrong"].includes(document.querySelector(".qcheck")?.dataset.state),
    null, { timeout: 3000 });
  const result = await page.locator(".qcheck").getAttribute("data-state");
  assert.equal(await page.locator(feedback).evaluate((node) => node.hidden), false, `${label}: チェック records the answer`);
  assert.equal(await page.locator(feedback).isVisible(), false, `${label}: the long explanation waits behind くわしく見る`);
  if (result === "wrong") assert.match(await page.locator(".qcheck-answer").textContent(), /^正解：.+/);
  return result;
}

// 模擬セーブをブラウザごとに分ける。音量設定・正誤・解説・集計を実際の操作で検証する。
async function auditLesson(browser, url) {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(() => {
    window.testTones = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (at) {
      window.testTones.push({ at, type: this.type, state: this.context.state });
      return start.call(this, at);
    };
  });
  const tones = () => page.evaluate(() => window.testTones.length);
  try {
    await page.goto(url, { waitUntil: "networkidle" });
    await page.keyboard.press("1");
    assert.ok(await page.locator("#feedbackBox").evaluate((box) => box.hidden), "home never answers a hidden unit");
    await page.click("#questHomeStart");
    await page.waitForSelector('.qcheck[data-state="idle"]');
    await page.click("#questPlaySound");
    await page.waitForSelector('#questPlaySound[aria-pressed="false"]');
    await page.keyboard.press("1");
    assert.equal(await page.locator("#practicalDrillChoices [aria-pressed=true]").count(), 1);
    assert.ok(await page.locator("#feedbackBox").evaluate((box) => box.hidden), "drill keyboard input never answers a hidden unit");
    await page.click("#questPlayClose");
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#questHomeStart");
    await page.waitForSelector('#questPlaySound[aria-pressed="false"]');
    assert.equal(await page.locator("[data-qcheck=check]").isDisabled(), true, "resuming cannot submit a stale selection");

    let correct = 0;
    for (let count = 1; count <= 10; count++) {
      await page.waitForFunction((n) => document.querySelector("#questPlayCount").textContent === n + "/20" &&
        document.querySelector(".qcheck").dataset.state === "idle", count);
      await page.keyboard.press(count === 3 ? "4" : "1");
      assert.equal(await page.locator(".is-qcheck-pending").count(), 1);
      if (count === 3) {
        // Only just reveal the last choice above the initial bar. The verdict will be taller.
        await page.locator(".is-qcheck-pending").evaluate((node) => {
          const delta = node.getBoundingClientRect().bottom - document.querySelector(".qcheck").getBoundingClientRect().top;
          window.scrollBy({ top: delta + 12, behavior: "instant" });
        });
      }
      const selectedTones = await tones();
      if (count === 2) assert.ok(selectedTones > 0, "a selection plays a short sound");
      await page.keyboard.press("Enter");
      await page.waitForSelector('.qcheck:is([data-state="correct"],[data-state="wrong"])');
      const verdict = await page.locator(".qcheck").getAttribute("data-state");
      if (verdict === "correct") correct++;
      if (count === 1) {
        assert.equal(await tones(), 0, "mute survives reload and silences selection and verdict");
        await page.click("#questPlaySound");
        await page.waitForSelector('#questPlaySound[aria-pressed="true"]');
        await page.evaluate(() => { window.testTones.length = 0; });
      } else {
        assert.ok(await tones() > selectedTones, "a saved verdict creates a separate sound");
      }
      await page.locator(".qcheck").evaluate((sheet) => Promise.all(sheet.getAnimations().map((animation) => animation.finished)));
      const inside = await page.locator(".qcheck-primary").evaluate((node) => {
        const box = node.getBoundingClientRect();
        return box.x >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && box.height >= 44;
      });
      assert.ok(inside, "the primary action stays reachable with a long verdict");
      if (count === 3) {
        await page.waitForFunction(() => {
          const selected = document.querySelector('#practicalDrillChoices [aria-pressed="true"]');
          const top = document.querySelector(".qcheck").getBoundingClientRect().top;
          return selected && selected.getBoundingClientRect().bottom <= top;
        }, null, { timeout: 3000 });
      }
      if (count === 10) {
        await page.click('[data-qcheck="more"]');
        await page.waitForTimeout(850);
        assert.ok(await page.locator("#practicalDrillFeedback").isVisible());
        assert.equal(await page.locator(".feel-result").count(), 0, "the milestone waits for the learner to continue");
      }
      await page.click(".qcheck-primary");
    }
    await page.waitForSelector(".feel-streak-panel");
    await page.waitForTimeout(850);
    assert.equal(await page.locator(".feel-streak-number").innerText(), "1");
    await page.click(".feel-result-continue");
    await page.waitForSelector(".feel-result-stats");
    await page.waitForTimeout(850);
    assert.deepEqual(await page.locator(".feel-result-stat.is-xp strong, .feel-result-stat.is-accuracy strong").allTextContents(),
      [correct + "/10", correct * 10 + "%"], "the displayed score reflects all ten answers after the streak card");
    assert.notEqual(await page.locator(".feel-result-stat.is-time strong").innerText(), "0:00");
    await page.click(".feel-result-continue");
    assert.equal(await page.locator("#questPlayCount").textContent(), "11/20");
    await page.click("#questPlayClose");
    await page.waitForSelector('#questHomeWeek [aria-current="date"][data-state="done"]');
    assert.equal(await page.locator("#questHomeStreak").innerText(), "1");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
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
    assert.equal(await page.evaluate(() => window.TAKKEN_ANSWER_CHECK.isOn()), false, "home has no answer band");

    // ノック：選ぶ→チェック→帯→続ける。
    await page.locator("#questHomeStart").click();
    await page.waitForFunction(() => document.body.dataset.questPlay === "drill");
    await page.locator(".qcheck").waitFor();
    assert.equal(await page.evaluate(() => window.TAKKEN_ANSWER_CHECK.isOn()), true, "the actual lesson uses the check flow");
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

    await auditLesson(browser, server.url);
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
