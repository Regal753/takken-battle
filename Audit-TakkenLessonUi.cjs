#!/usr/bin/env node
"use strict";

// レッスン画面の実機確認：ノックを始めて全画面で開き、選ぶ→チェック→結果の帯→続けるで
// 本体のセーブが1問ずつ進むこと、正誤の色、×で一時停止して閉じることを確かめる。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

function startStaticServer(root) {
  const types = { ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".webp": "image/webp", ".json": "application/json" };
  const safeRoot = path.resolve(root);
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const target = path.resolve(safeRoot, relative);
    if (!target.startsWith(`${safeRoot}${path.sep}`)) { response.writeHead(403); response.end("forbidden"); return; }
    fs.readFile(target, (error, body) => {
      if (error) { response.writeHead(404); response.end("not found"); return; }
      response.writeHead(200, { "content-type": types[path.extname(target)] || "application/octet-stream", "cache-control": "no-store" });
      response.end(body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({
      baseUrl: `http://127.0.0.1:${server.address().port}/`,
      close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(done); })
    }));
  });
}

async function savedDrill(page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox"));
    return JSON.parse(localStorage.getItem(key)).practicalDrill;
  });
}

async function presentedAnswer(page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox"));
    const drill = JSON.parse(localStorage.getItem(key)).practicalDrill;
    const id = drill.queue[drill.position];
    const bank = window.TAKKEN_BUSINESS_HARD_BANK?.QUESTIONS_BY_ID?.[id] ? window.TAKKEN_BUSINESS_HARD_BANK : window.TAKKEN_BUSINESS_FULLSCORE_BANK;
    const question = bank.QUESTIONS_BY_ID[id];
    const presented = bank.presentQuestion(question, drill.presentationOverrides?.[id] || drill.presentationKey);
    return { id, answer: presented.answer };
  });
}

const shots = [];
async function shot(page, name) {
  const image = await page.screenshot({ type: "jpeg", quality: 55 });
  shots.push(name);
  const dir = path.join(process.cwd(), "output", "playwright", "lesson");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.jpg`), image);
  if (process.env.TAKKEN_LESSON_SHOTS !== "0") console.log(`LESSON_SHOT ${name} ${image.toString("base64")}`);
}

(async () => {
  const local = await startStaticServer(process.cwd());
  const browser = await chromium.launch(process.env.TAKKEN_CHROME_PATH
    ? { headless: true, executablePath: process.env.TAKKEN_CHROME_PATH }
    : { headless: true, channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", colorScheme: "light" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  try {
    const url = new URL(local.baseUrl);
    url.searchParams.set("review", `lesson-${Date.now().toString(36)}`);
    url.searchParams.set("today", "1");
    await page.goto(url.toString(), { waitUntil: "networkidle", timeout: 20000 });
    await page.waitForFunction(() => document.querySelector(".app-root") && !document.querySelector(".app-root").hidden &&
      window.TAKKEN_LESSON && window.TAKKEN_LESSON_PROVIDER && document.querySelector("#todayCommandStartButton"));
    await page.locator("#todayCommandStartButton").click();
    await page.locator("#practicalDrillSession").waitFor({ state: "visible" });
    assert.equal(await page.locator(".lesson:not([hidden])").count(), 0, "automation keeps the full screen unless the lesson is opened explicitly");
    assert.equal(await page.locator(".lesson-resume").count(), 1, "the full screen offers a way back to the lesson screen");

    assert.equal(await page.evaluate(() => window.TAKKEN_LESSON.open({ force: true })), true);
    const lesson = page.locator(".lesson");
    await lesson.waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => document.querySelector(".app-root").hasAttribute("inert")), true, "the page behind is inert");
    assert.equal(await page.locator(".lesson-choice").count(), 4);
    assert.equal(await page.locator('[data-lesson="check"]').isDisabled(), true, "チェック waits for a choice");
    assert.ok((await page.locator(".lesson-prompt").innerText()).trim().length > 20, "the question text is shown");
    const box = await lesson.boundingBox();
    assert.ok(box.width >= 389 && box.height >= 843, "the lesson covers the whole screen");
    await shot(page, "1-question");

    // 1問目：正解を選ぶ。
    const first = await presentedAnswer(page);
    const before = await savedDrill(page);
    await page.locator(`.lesson-choice[data-lesson-choice="${first.answer}"]`).click();
    assert.equal(await page.locator(".lesson-choice.is-selected").count(), 1);
    assert.equal(await page.locator('[data-lesson="check"]').isDisabled(), false);
    assert.equal((await savedDrill(page)).attempts, before.attempts, "selecting alone does not answer");
    await shot(page, "2-selected");
    await page.locator('[data-lesson="check"]').click();
    assert.equal(await page.locator(".lesson-foot").getAttribute("data-state"), "correct");
    assert.equal(await page.locator(".lesson-verdict").textContent(), "正解！");
    assert.equal(await page.locator(".lesson-choice.is-correct").count(), 1);
    const afterFirst = await savedDrill(page);
    assert.equal(afterFirst.attempts, before.attempts + 1, "チェック records exactly one answer");
    assert.equal(afterFirst.currentAttempt.correct, true);
    assert.deepEqual(await page.locator(".lesson-actions button").allTextContents(), ["根拠まで言えた", "迷った"]);
    await page.waitForTimeout(400);
    await shot(page, "3-correct");
    await page.locator('[data-lesson="confident"]').click();
    const afterNext = await savedDrill(page);
    assert.equal(afterNext.position, before.position + 1, "続ける moves to the next question");
    assert.equal(afterNext.history[first.id].lastConfidence, "confident", "the reason check is still recorded");
    assert.equal(await page.locator(".lesson-foot").getAttribute("data-state"), "idle");

    // 2問目：まちがえる。
    const second = await presentedAnswer(page);
    const wrong = (second.answer + 1) % 4;
    await page.locator(`.lesson-choice[data-lesson-choice="${wrong}"]`).click();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".lesson-foot").getAttribute("data-state"), "wrong");
    assert.equal(await page.locator(".lesson-verdict").textContent(), "おしい！");
    assert.match(await page.locator(".lesson-answer").textContent(), /^正解：/);
    assert.equal(await page.locator(".lesson-choice.is-wrong").count(), 1);
    assert.equal(await page.locator(`.lesson-choice[data-lesson-choice="${second.answer}"]`).getAttribute("class"), "lesson-choice is-correct");
    assert.ok((await savedDrill(page)).retryIds.includes(second.id), "a wrong answer is queued for the retry round");
    await page.waitForTimeout(400);
    await shot(page, "4-wrong");
    await page.locator('[data-lesson="more"]').click();
    assert.equal(await page.locator(".lesson-detail").isVisible(), true);
    assert.ok((await page.locator(".lesson-detail").innerText()).length > 40, "the full explanation is one tap away");
    await shot(page, "5-detail");
    await page.locator('[data-lesson="next"]').click();
    assert.equal((await savedDrill(page)).position, before.position + 2);

    // ×で一時停止して閉じる。
    await page.locator('[data-lesson="close"]').click();
    await lesson.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.querySelector(".app-root").hasAttribute("inert")), false, "closing restores the page");
    assert.equal((await savedDrill(page)).stage, "active", "closing pauses without discarding the set");
    await shot(page, "6-closed");

    // ホーム：道のりから単元を選び、その単元の問題をレッスン画面で解く。
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("home-mode")), false,
      "automation keeps the full study screen unless home is opened explicitly");
    assert.equal(await page.evaluate(() => window.TAKKEN_HOME.show()), true);
    await page.locator(".home").waitFor({ state: "visible" });
    assert.equal(await page.locator("#quizCard").isVisible(), false, "home replaces the dense page");
    assert.ok(await page.locator(".home-node").count() >= 40, "every unit is on the path");
    assert.equal(await page.locator(".home-step.is-current").count(), 1, "one unit says where to start");
    assert.ok((await page.locator(".home-start").textContent()).trim().length > 0, "today's lesson has a start button");
    await shot(page, "7-home");
    await page.locator(".home-step.is-current .home-node").click();
    await page.locator(".home-pop-start").waitFor({ state: "visible" });
    await shot(page, "8-home-pop");
    await page.locator(".home-pop-start").click();
    await page.waitForFunction(() => window.TAKKEN_LESSON.isOpen() && window.TAKKEN_LESSON.kind() === "quiz");
    assert.equal(await page.locator(".lesson-choice").count(), await page.locator("#choices .choice-button").count());
    assert.match(await page.locator(".lesson-kind").textContent(), /1問目 \/ 10問/);
    const quizBefore = await page.evaluate(() => window.TAKKEN_LESSON_PROVIDER.quiz.snapshot().questionId);
    await page.locator('.lesson-choice[data-lesson-choice="0"]').click();
    await page.locator('[data-lesson="check"]').click();
    assert.ok(["correct", "wrong"].includes(await page.locator(".lesson-foot").getAttribute("data-state")));
    assert.equal(await page.evaluate(() => Boolean(window.TAKKEN_LESSON_PROVIDER.quiz.snapshot().attempt)), true, "the unit answer is recorded");
    await page.waitForTimeout(400);
    await shot(page, "9-quiz-answered");
    await page.locator(".lesson-actions .lesson-btn-primary").click();
    await page.locator('.lesson-foot[data-state="idle"]').waitFor({ timeout: 6000 });
    assert.notEqual(await page.evaluate(() => window.TAKKEN_LESSON_PROVIDER.quiz.snapshot().questionId), quizBefore, "続ける moves to the next unit question");
    assert.match(await page.locator(".lesson-kind").textContent(), /2問目 \/ 10問/);
    await page.locator('[data-lesson="close"]').click();
    await page.locator(".home").waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("home-mode")), true, "closing a unit lesson returns home");
    await page.locator(".home-all").click();
    assert.equal(await page.locator("#quizCard").isVisible(), true, "the full study menu is one tap away");
    assert.equal(await page.locator(".home-back").isVisible(), true, "and home is one tap back");

    assert.deepEqual(errors, [], "no page errors");
    console.log(`Audit-TakkenLessonUi: OK (${shots.join(", ")})`);
  } finally {
    await browser.close();
    await local.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
