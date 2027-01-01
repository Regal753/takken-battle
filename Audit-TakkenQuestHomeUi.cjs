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

  // 下部タブ・PCの左メニューのどちらでも、日課と現在地が初期画面で実際に押せる。
  for (const selector of ["#questHomeStart", '#questHomePath .quest-node[data-here="true"]']) {
    const visible = await page.locator(selector).evaluate((button) => {
      const box = button.getBoundingClientRect();
      return box.left >= 0 && box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth &&
        button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
    assert.ok(visible, `${label}: ${selector} must be visible and tappable`);
  }
  assert.equal(await page.locator("#questHomeWeek [aria-current=date]").count(), 1);
  assert.equal(await page.locator("#questHomeWeek .feel-week-day").count(), 7);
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
    if (nav === "exam") {
      assert.equal(await page.evaluate(() => window.scrollY), 0, "do not jump over the app's mock exam");
      assert.equal(await page.locator("#questExamResult").isVisible(), false, "no result link before the first exam");
      const actions = await page.$$eval("#questExamMenu button:not([hidden])", (buttons) => buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return rect.height >= 44 && rect.top >= 0 && rect.bottom <= innerHeight;
      }));
      assert.deepEqual(actions, [true, true], `${label}: both exam choices fit the first screen`);
      assert.match(await page.locator("#questExamGate").innerText(), /読後問題/);
      await page.locator("#questOfficialJump").click();
      await page.locator("#officialExamStartButton").waitFor();
      assert.equal(await page.locator("#officialExamStartButton").isDisabled(), true);
      assert.equal(await page.locator("#officialExamSessionForm").isVisible(), false, "setup never starts a timed exam");
    }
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
  await page.addInitScript(() => {
    window.testAudioStarts = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.testAudioStarts++;
      return start.apply(this, args);
    };
  });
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
    for (let number = 1; number <= 2; number++) {
      await page.locator(".choice-button").first().click();
      await page.locator('[data-qcheck="check"]').click();
      await page.locator('.qcheck[data-state="recorded"]').waitFor();
      assert.equal(await page.locator(".qcheck-answer, .qcheck-more").first().isVisible(), false);
      assert.equal(await page.locator(".qcheck-more").isVisible(), false);
      assert.equal(await page.locator("#choices .is-correct, #choices .is-wrong").count(), 0);
      assert.equal(await page.evaluate(() => window.testAudioStarts), 0, "no sounds during a timed exam");
      await page.locator('[data-qcheck="next"]').click();
      await page.waitForFunction((n) => document.querySelector("#questPlayCount").textContent === n + "/50", number + 1);
    }
  }
  await context.close();
}

async function auditSubjectSwitch(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(base, { waitUntil: "networkidle" });
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("takken-battle-study-clean-v2-hard")).practicalDrill);
    const tap = (selector) => page.locator(selector).first().tap();
    const leave = async () => {
      await tap("#questPlayClose");
      await page.locator("#questHomeStart").waitFor();
    };
    const practice = async (area, button) => {
      const before = await saved();
      await tap(`#questHomeAreas [data-home-nav="${area}"]`);
      await page.locator(button).waitFor();
      assert.deepEqual(await saved(), before, "opening settings must not switch or abandon a set");
      await tap(button);
      await page.locator("body[data-quest-play=drill] #practicalDrillPrompt").waitFor();
    };
    const grade = async () => {
      const forecast = "#practicalDrillForecast [data-practical-forecast]";
      if (await page.locator(forecast).first().isVisible()) await tap(forecast);
      await tap("#practicalDrillChoices .practical-drill-choice");
      await tap('[data-qcheck="check"]');
      await page.locator('.qcheck:is([data-state="correct"],[data-state="wrong"])').waitFor();
      const drill = await saved();
      assert.equal(drill.queue[drill.position], drill.currentAttempt.id);
      await leave();
      return drill;
    };
    await tap("#questHomeStart");
    const business = await grade();
    await page.reload({ waitUntil: "networkidle" });
    await practice("rights", "#rightsMasteryTwenty");
    const rights = await grade();
    assert.ok(rights.queue.every((id) => id.startsWith("sprint-rights-")));
    await practice("restrictions", "#restrictionExamStart");
    const law = await grade();
    assert.equal(law.queue.length, 8);
    assert.ok(law.queue.every((id) => id.startsWith("sprint-law-")));
    assert.equal(law.attempts, 3);
    await page.reload({ waitUntil: "networkidle" });
    const check = async (original) => {
      await page.locator('.qcheck:is([data-state="correct"],[data-state="wrong"])').waitFor();
      const current = await saved();
      for (const key of ["queue", "position", "scope", "sessionStartedAt", "presentationKey", "currentAttempt", "retryIds", "restrictionExamSession"]) {
        assert.deepEqual(current[key], original[key], `${original.scope}: ${key} survives switching`);
      }
      assert.equal(current.attempts, 3);
      assert.deepEqual(current.history, law.history);
      await leave();
    };
    await practice("business", "#businessKnockFreshStart");
    await check(business);
    await practice("rights", "#rightsMasteryTwenty");
    await check(rights);
    await tap("#questAreaToggle");
    await noOverflow(page, "subject picker");
    await page.locator("#questPaused button").filter({ hasText: "法令上の制限" }).tap();
    await check(law);
    assert.ok((await saved()).pausedAt);
    await tap('#questHome [data-home-nav="review"]');
    await tap("#practicalDrillPanel > summary");
    await page.locator('body[data-quest-play="drill"]').waitFor();
    assert.equal((await saved()).pausedAt, "", "復習から開いても診断の時計を再開する");
    await check(law);
    for (const [area, unit] of [["権利関係", "02-01"], ["法令上の制限", "03-01"]]) {
      await tap("#questAreaToggle");
      await page.locator("#questAreaUnits button").filter({ hasText: area }).tap();
      await page.locator("body[data-quest-play=chapter] .question-text").waitFor();
      assert.ok((await page.locator("#questStageLeft").textContent()).startsWith(unit));
      await leave();
      assert.equal(await page.locator("#questHomeRegion").innerText(), area);
    }
    assert.equal((await saved()).attempts, 3);
  } finally {
    await context.close();
  }
}

async function auditResumeFlows(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const key = "takken-battle-study-clean-v2-hard";
    const saved = () => page.evaluate((id) => JSON.parse(localStorage.getItem(id)), key);
    const tap = (s) => page.locator(s).first().tap();
    const leave = async () => {
      await tap("#questPlayClose");
      await page.locator("#questHomeStart").waitFor();
    };
    const launch = async (area, id, play) => {
      await tap(`#questHome [data-home-nav="${area}"]`);
      await tap(id);
      if (play) await page.locator(`body[data-quest-play="${play}"]`).waitFor();
    };
    const time = async (seconds) => {
      await page.clock.setFixedTime(new Date(Date.parse("2027-01-02T05:00:00Z") + seconds * 1000));
    };
    await time(0);
    await page.goto(base, { waitUntil: "networkidle" });
    await launch("exam", "#questExamStart", "chapter");
    const second = await context.newPage();
    await second.goto(base, { waitUntil: "networkidle" });
    await second.locator("#questHomeStart").tap();
    await second.locator("#questPlayClose").waitFor();
    await second.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForFunction((key) => {
      const mock = JSON.parse(localStorage.getItem(key)).mock;
      return !mock.hiddenAt && !mock.pausedAt;
    }, key);
    assert.equal(await page.locator("#questSaveWarning").isVisible(), false);
    await second.close({ runBeforeUnload: false });
    if ((await screen(page)).view === "home") await tap("#questHomeStart");
    await tap("#choices .choice-button");
    await tap("[data-qcheck=check]");
    await page.locator('.qcheck[data-state="recorded"]').waitFor();
    await time(70);
    await page.waitForFunction(() => document.querySelector("#questMockTime").textContent === "118:50");
    const original = await saved();
    await leave();
    await launch("restrictions", "#restrictionExamStart", "drill");
    await time(95);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    await page.locator("#questHomeStart").waitFor();
    assert.ok((await saved()).practicalDrill.pausedAt);
    await launch("tax", "#taxAuthoredTen", "drill");
    assert.equal((await saved()).practicalDrill.scope, "taxOther");
    await leave();
    for (const [button, topic, size] of [["#restrictionPrecisionStart", "precision", 8], ["#restrictionAuthoredTwenty", "authored", 20]]) {
      await launch("restrictions", button, "drill");
      const drill = (await saved()).practicalDrill;
      assert.ok(drill.presentationKey.includes(`:topic-${topic}:`));
      assert.equal(drill.queue.length, size);
      assert.ok(drill.paused["restrictions/exam"].pausedAt, "法令診断の時計は他のセットで進まない");
      await leave();
    }
    await time(995);
    await page.reload({ waitUntil: "networkidle" });
    await launch("restrictions", "#restrictionExamStart", "drill");
    assert.match(await page.locator("#practicalDrillRetryStatus").innerText(), /残り 11:35/);
    await leave();
    await launch("exam", "#questExamStart", "chapter");
    assert.equal(await page.locator("#questMockTime").innerText(), "118:50");
    assert.deepEqual((await saved()).mock.results, original.mock.results);
    assert.equal((await saved()).answered.selected, original.answered.selected);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.ok((await saved()).mock.hiddenAt);
    await time(4595);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal((await saved()).mock.pausedMs, 4525000);
    await leave();
    await launch("calculation", "#calculationDrillResetButton");
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (id, value) {
        if (id === key) {
          Storage.prototype.setItem = original;
          throw new DOMException("test", "QuotaExceededError");
        }
        return original.call(this, id, value);
      };
    }, key);
    await tap("#calculationDrillChoices button");
    await page.locator("#questSaveWarning").waitFor();
    assert.equal((await saved()).calculationDrill.attempts, 0);
    assert.ok(await page.locator("#calculationDrillFeedback").isHidden());
    const answer = await page.evaluate((id) => {
      const d = JSON.parse(localStorage.getItem(id)).calculationDrill;
      return window.TAKKEN_CALCULATION_DRILL.QUESTIONS.find((item) => item.id === d.queue[d.position]).answer;
    }, key);
    await page.locator("#calculationDrillChoices button").nth(answer).tap();
    const correct = (await saved()).calculationDrill;
    assert.equal(correct.currentAttempt.correct, true);
    assert.equal(correct.currentAttempt.confidence, "");
    await tap("#questPageBack");
    for (const [area, id, bank] of [["vocabulary", "#vocabularyStart", "vocabulary"], ["reform", "#reformStart", "reform2026"]]) {
      await launch(area, id, "drill");
      assert.equal((await saved()).practicalDrill.bankId, bank);
      await leave();
    }
    await page.reload({ waitUntil: "networkidle" });
    await tap("#questAreaToggle");
    await page.locator("#questPaused button").filter({ hasText: "計算・金額" }).tap();
    await page.locator("#calculationDrillConfidence").waitFor();
    assert.deepEqual((await saved()).calculationDrill, correct);
    await noOverflow(page, "resumed calculation");
    // 保存失敗が続いても、元のデータに触れずに退避して設定へ進める。
    await page.evaluate((storageKey) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (id, value) {
        if (id === storageKey) throw new DOMException("test", "QuotaExceededError");
        return setItem.call(this, id, value);
      };
    }, key);
    const beforeFailure = await saved();
    await tap("#questPageBack");
    await page.locator("#questSaveRecovery").waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"), tap("#questSaveBackup")]);
    const recovered = JSON.parse(fs.readFileSync(await download.path(), "utf8")).state;
    assert.deepEqual(recovered.calculationDrill, correct);
    assert.equal(recovered.questFocus, "calculation");
    assert.equal((await screen(page)).page, "calculationDrillPanel");
    await tap("#questTempHome");
    await page.locator("#questHomeStart").waitFor();
    await tap("#questSaveWarning > button");
    await tap('#questHome [data-home-nav="settings"]');
    await page.locator("#saveExportButton").waitFor();
    assert.deepEqual(await saved(), beforeFailure);
  } finally {
    await context.close();
  }
}

async function auditReviewPlans(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const saved = () => page.evaluate(() => JSON.parse(localStorage["takken-battle-study-clean-v2-hard"]));
    const question = () => page.locator("#quizCard").getAttribute("data-question-id");
    const tap = (selector) => page.locator(selector).first().tap();
    const home = () => tap("#questPlayClose");
    const nav = (area) => tap(`#questHome [data-home-nav="${area}"]`);
    const plan = async () => {
      await nav("exam");
      if (!await page.locator("#passPlanPanel").evaluate((node) => node.open)) await tap("#passPlanPanel > summary");
    };
    const grade = async () => {
      // Repeated mistakes can require the four true/false judgments first.
      for (const row of await page.locator(".cut-check-row:visible").all()) {
        await row.locator(".cut-check-button").first().tap();
      }
      await tap("#choices .choice-button");
      await tap("[data-qcheck=check]");
      await page.locator(".qcheck-guard").waitFor({ state: "detached" });
    };
    const advance = async () => {
      const id = await question();
      await tap(".qcheck-primary");
      await page.waitForFunction((id) => document.querySelector("#quizCard").dataset.questionId !== id, id);
    };
    await page.clock.setFixedTime(new Date("2027-01-12T02:00:00Z"));
    await page.goto(base, { waitUntil: "networkidle" });
    await nav("review");
    await tap("#dailyQuestButton");
    await grade();
    await advance();
    const second = await question();
    await home();
    const original = (await saved()).daily.planIds;
    await nav("vocabulary");
    await tap("#vocabularyStart");
    const vocabulary = (await saved()).practicalDrill.queue;
    assert.equal(vocabulary.length, 10);
    await home();
    await plan();
    for (const id of ["passLawGateAction", "passMockAction", "passThemeAction"]) {
      assert.ok(await page.locator(`#${id}`).isEnabled(), "用語を中断したまま別の演習に進める");
    }
    await tap("#passLawGateAction");
    assert.equal(await question(), "b020");
    await grade();
    await home();
    await page.reload({ waitUntil: "networkidle" });
    await tap("#questHomeStart");
    assert.equal(await question(), "b020");
    await advance();
    assert.equal(await question(), "b040", "改正2問の2問目は次の単元へ逸れない");
    const liveMark = (await saved()).questBookmarks.lawGate;
    assert.equal(liveMark?.id, "b040", "画面を閉じる前に2問目の位置を保存する");
    assert.equal(liveMark.open, true);
    assert.deepEqual(liveMark.plan.planIds, ["b020", "b040"]);
    await grade();
    await tap(".qcheck-primary");
    await page.locator("#dailyResultHomeButton").waitFor();
    if (await page.locator(".feel-result-continue").isVisible()) await tap(".feel-result-continue");
    await home();
    assert.deepEqual((await saved()).daily.planIds, original, "改正2問を終えても日課は未完了のまま");
    await nav("vocabulary");
    await tap("#vocabularyStart");
    assert.deepEqual((await saved()).practicalDrill.queue, vocabulary);
    await home();
    await nav("review");
    await tap("#dailyQuestButton");
    assert.equal(await question(), second);
    assert.deepEqual((await saved()).daily.planIds, original, "中断した読後セットも出題順を保つ");
    await grade();
    await tap(".qcheck-primary");
    const result = page.locator("#chapterDailyButton");
    await result.waitFor();
    if (await page.locator(".feel-result-continue").isVisible()) await tap(".feel-result-continue");
    await result.tap();
    assert.equal((await saved()).questBookmarks.daily, undefined);
    assert.equal((await saved()).questBookmarks.lawGate, undefined);
    await nav("exam");
    await tap("#questExamStart");
    await grade();
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "takken-battle-study-clean-v2-hard") {
          Storage.prototype.setItem = original;
          throw new DOMException("test", "QuotaExceededError");
        }
        return original.call(this, key, value);
      };
    });
    await tap(".qcheck-primary");
    await page.locator("#questSaveWarning").waitFor();
    await page.locator(".qcheck-primary:enabled").waitFor();
    assert.equal((await saved()).mock.position, 0, "保存失敗時は同じ解答のまま再試行");
    await advance();
    const mockId = await question();
    const secondTab = await context.newPage();
    await secondTab.goto(base, { waitUntil: "networkidle" });
    assert.equal(await question(), mockId, "別タブの起動で模試の画面が通常問題に替わらない");
    assert.equal((await saved()).runMode, "mock");
    await secondTab.close();
    await home();
    await plan();
    for (const accept of [false, true]) {
      page.once("dialog", (dialog) => accept ? dialog.accept() : dialog.dismiss());
      await page.locator("#examProfileSelect").selectOption("fiveExempt");
      const state = await saved();
      assert.equal(state.mock.results.length, accept ? 0 : 1);
      assert.equal(state.examProfile, accept ? "fiveExempt" : "general");
    }
    await tap("#questPageBack");
    let building;
    for (const topic of ["building", "agriculture", "building"]) {
      await plan();
      const selector = `[data-subject-sprint-topic="${topic}"]`;
      await page.locator(selector).evaluate((node) => {
        for (; node; node = node.parentElement) if (node.matches("details")) node.open = true;
      });
      await tap(selector);
      await page.locator('body[data-quest-play="drill"]').waitFor();
      const drill = (await saved()).practicalDrill;
      assert.ok(drill.presentationKey.includes(`topic-${topic}:`));
      if (topic === "building") {
        if (building) assert.deepEqual(drill.queue, building);
        building = drill.queue;
      }
      await home();
      await page.reload({ waitUntil: "networkidle" });
    }
    await page.locator("#studyScopeSelect").evaluate((select) => {
      select.value = "rights";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal((await saved()).studyScope, "rights");
    await plan();
    await tap("#passLawGateAction");
    await grade();
    await advance();
    const before = (await saved()).daily.date;
    await page.clock.setFixedTime(new Date("2027-01-13T02:00:00Z"));
    await page.waitForFunction((date) => JSON.parse(localStorage["takken-battle-study-clean-v2-hard"]).daily.date !== date, before);
    assert.equal((await saved()).daily.origin.date, before);
    const carried = await saved();
    assert.equal(carried.questBookmarks.lawGate.day, carried.daily.date);
    assert.ok(Object.hasOwn(carried.daily.round, "b020"), "日付をまたいでも直前の解答はそのセットに残る");
    await home();
    const newDay = await saved();
    assert.equal(newDay.studyScope, "rights");
    assert.equal(newDay.daily.planScope, "rights");
    assert.equal(newDay.daily.origin, null);
    assert.ok(newDay.daily.planIds.includes("r001"));
    // New work is rights-only. Due questions from the previous volume also belong here.
    assert.ok(newDay.daily.planIds.every(id => id.startsWith("r") ||
      (id.startsWith("b") && newDay.questionStats[id]?.attempts > 0)));
  } finally {
    await context.close();
  }
}

async function auditScopedReview(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true,
    serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "Asia/Tokyo" });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const key = "takken-battle-study-clean-v2-hard";
    const tap = (s) => page.locator(s).first().tap();
    const question = () => page.locator("#quizCard").getAttribute("data-question-id");
    const load = async (state) => {
      await page.evaluate(([key, state]) => localStorage.setItem(key, JSON.stringify(state)), [key, state]);
      await page.reload({ waitUntil: "networkidle" });
    };
    const openReview = async (selector) => {
      await tap('#questHome [data-home-nav="review"]');
      await tap(selector);
    };
    await page.clock.setFixedTime(new Date("2027-01-12T05:00:00Z"));
    await page.goto(base, { waitUntil: "networkidle" });
    const initial = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    await openReview("#passQuestButton");
    const business = await question();
    await tap("#choices .choice-button");
    await tap("#questPlayClose");
    for (const scope of ["rights", "business"]) {
      await page.locator("#studyScopeSelect").evaluate((node, scope) => {
        node.value = scope;
        node.dispatchEvent(new Event("change", { bubbles: true }));
      }, scope);
      await page.reload({ waitUntil: "networkidle" });
      await openReview("#passQuestButton");
      if (scope === "rights") assert.match(await question(), /^r/);
      else {
        assert.equal(await question(), business);
        assert.equal(await page.locator("[data-previous-choice]:visible").count(), 1);
      }
      await tap("#questPlayClose");
      assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).studyScope, key), scope);
    }

    const wrong = { attempts: 1, correct: 0, wrong: 1, lastAnsweredAt: "2027-01-11T04:00:00Z", lastStep: 1 };
    await load({ ...initial, studyScope: "all", examProfile: "fiveExempt", questionStats: { o003: wrong } });
    await tap('#questHome [data-home-nav="review"]');
    assert.ok(await page.locator("#weakQuestButton").isDisabled(), "弱点が免除問題だけなら自動出題しない");
    await tap("#questPageBack");

    const stats = {};
    for (const i of [...Array.from({ length: 17 }, (_, n) => n + 1), 101, 102]) {
      stats["b" + String(i).padStart(3, "0")] = { attempts: 1, correct: 1, wrong: 0, lastStep: 1,
        lastAnsweredAt: "2027-01-11T04:00:00Z", lastCorrectAt: "2027-01-11T04:00:00Z" };
    }
    await load({ ...initial, studyScope: "business", questionStats: stats, daily: {
      ...initial.daily, planMode: "unit", planScope: "business", planUnitId: "business-book-07",
      planIds: ["b019", "b020", "b021", "b022"], target: 4
    } });
    await openReview("#dailyQuestButton");
    for (const id of ["b019", "b020", "b021", "b022"]) {
      await page.locator(`#quizCard[data-question-id="${id}"]`).waitFor();
      const index = await page.evaluate((id) => window.TAKKEN_EXAM_QUESTIONS[id].answer, id);
      await tap(`#choices [data-index="${index}"]`);
      await tap("[data-qcheck=check]");
      await page.locator(".qcheck-guard").waitFor({ state: "detached" });
      await tap(".qcheck-primary");
    }
    await page.locator("#chapterNextButton").waitFor();
    if (await page.locator(".feel-result-continue").isVisible()) await tap(".feel-result-continue");
    assert.match(await page.locator("#chapterNextButton").innerText(), /読後4問/);
    await tap("#chapterNextButton");
    assert.equal(await question(), "b023");
    await page.waitForFunction(() => document.querySelector("#questPlayCount").textContent === "1/4");
    const next = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).daily.planIds, key);
    assert.deepEqual(next, ["b023", "b024", "b025", "b026"]);
    await tap("#questPlayClose");

    // Leave the tenth answer open, resolve the pending retry in weak practice,
    // then return to the daily result without reloading or re-answering.
    const ids = Array.from({ length: 10 }, (_, i) => "b" + String(i + 1).padStart(3, "0"));
    const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    const grade = async (id, correct) => {
      await page.locator(`#quizCard[data-question-id="${id}"]`).waitFor();
      const q = await page.evaluate(id => window.TAKKEN_EXAM_QUESTIONS[id], id);
      const rows = page.locator(".cut-check-row:visible");
      const explanations = q.statementExplanations || q.choiceExplanations || [];
      for (let n = 0; n < await rows.count(); n++) {
        const yes = String(explanations[n]).match(/[○×]/)?.[0] === "○";
        await rows.nth(n).locator("button").nth(yes ? 0 : 1).tap();
      }
      await tap(`#choices [data-index="${correct ? q.answer : (q.answer + 1) % 4}"]`);
      await tap("[data-qcheck=check]");
      await page.locator(".qcheck-guard").waitFor({ state: "detached" });
    };
    const feelKey = "takken-battle-feel-v1";
    const dailyXp = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).days["2027-01-12"].xp, feelKey);
    for (const concurrent of [false, true]) {
      await page.evaluate(k => localStorage.removeItem(k), feelKey);
      await load({ ...initial, questFocus: "daily", daily: { ...initial.daily, planMode: "coverage",
        planIds: ids, target: 10, planScope: initial.studyScope, planUnitId: "" } });
      await openReview("#dailyQuestButton");
      for (const id of ids) {
        await grade(id, id !== "b007");
        if (id !== "b010") await tap(".qcheck-primary");
      }
      assert.ok(!(await saved()).questRewardClaims["2027-01-12"]?.includes("complete"));
      await tap("#questPlayClose");
      await openReview("#weakQuestButton");
      await grade("b007", true);
      await tap("#questPlayClose");
      await openReview("#dailyQuestButton");
      assert.equal(await question(), "b010");
      const before = await saved();
      const priorXp = await dailyXp();
      if (concurrent) {
        // The other tab's finish lands immediately before our save lease is acquired.
        await page.evaluate(([key, feelKey]) => {
          const s = JSON.parse(localStorage.getItem(key));
          s.totalXp += 140;
          s.crystals += 100;
          s.questRewardClaims["2027-01-12"].push("complete");
          s.syncMeta.writerId = "other-tab";
          s.syncMeta.clock["other-tab"] = ++s.syncMeta.revision;
          s.dailyFinishedDate = "2027-01-12";
          s.finished = true;
          s.questCompletion = { kind: "daily", date: "2027-01-12", chapterId: "" };
          localStorage.setItem(key, JSON.stringify(s));
          const feel = JSON.parse(localStorage.getItem(feelKey));
          feel.days["2027-01-12"].xp += 140;
          localStorage.setItem(feelKey, JSON.stringify(feel));
        }, [key, feelKey]);
      }
      await tap(".qcheck-primary");
      await page.locator("#dailyResultHomeButton").waitFor();
      const after = await saved();
      assert.equal(after.totalXp, before.totalXp + 140);
      assert.ok(after.crystals >= before.crystals + 100);
      assert.equal(after.questRewardClaims["2027-01-12"].filter(id => id === "complete").length, 1);
      await page.reload({ waitUntil: "networkidle" });
      assert.equal((await saved()).totalXp, after.totalXp);
      assert.equal(await dailyXp(), priorXp + 140);
    }
  } finally {
    await context.close();
  }
}

async function auditPathLabels(browser, base) {
  const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
  await page.goto(`${base}?review=path-labels&view=home`, { waitUntil: "networkidle" });
  for (const width of [320, 390, 940, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const result = await page.evaluate(() => {
      const provider = window.TAKKEN_QUEST_PROVIDER;
      const units = provider.regions().flatMap((region) => region.units);
      const collisions = [];
      for (const unit of units) {
        if (!provider.start(unit.chapterIndex)) throw new Error(unit.label);
        window.TAKKEN_QUEST_HOME.open();
        const art = Array.from(document.querySelectorAll(".quest-home-guide, .quest-home-grove"),
          (node) => node.getBoundingClientRect());
        for (const label of document.querySelectorAll("#questHomePath .quest-home-step-label")) {
          const rect = label.getBoundingClientRect();
          if (!rect.height || rect.left < 0 || rect.right > innerWidth || art.some((image) =>
            rect.left < image.right && rect.right > image.left && rect.top < image.bottom && rect.bottom > image.top
          )) collisions.push([unit.label, label.textContent]);
        }
      }
      return { count: units.length, collisions };
    });
    assert.equal(result.count, 45);
    assert.deepEqual(result.collisions, [], `${width}px: unit labels must stay clear of the guide and scenery`);
  }
  await page.close();
}

async function auditUnitPath(browser, base) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "Asia/Tokyo" });
  try {
    await page.clock.install({ time: new Date("2027-01-01T14:58:00Z") });
    await page.goto(base, { waitUntil: "networkidle" });
    await page.click("#questHomeMap");
    const panel = page.locator(".quest-map-panel");
    const sections = panel.locator("section");
    const jumps = panel.locator("nav button");
    assert.equal(await jumps.count(), 5);
    for (const i of [3, 1, 4, 2, 0]) {
      await jumps.nth(i).click();
      const visible = await sections.nth(i).evaluate((section) => {
        const header = document.querySelector(".quest-map-header").getBoundingClientRect();
        const heading = section.querySelector("h3").getBoundingClientRect();
        return heading.top >= header.bottom - 1 && heading.bottom <= innerHeight;
      });
      assert.ok(visible, "section heading visible after jumping to " + i);
    }
    await panel.locator(".quest-node-label").nth(5).click();
    const check = async () => {
      await page.locator("#choices .choice-button").first().click();
      await page.click('[data-qcheck="check"]');
      await page.waitForSelector('.qcheck:is([data-state="wrong"],[data-state="correct"])');
    };
    await check();
    const answer = await page.locator(".qcheck").getAttribute("data-state");
    await page.click("#questPlayClose");
    await page.clock.fastForward("03:00");
    await page.reload({ waitUntil: "networkidle" });
    const here = page.locator('#questHomePath [aria-current="step"]');
    assert.match(await here.getAttribute("data-hint"), /単元の続き 1\/2問/);
    await here.click();
    await page.waitForSelector('.qcheck[data-state="' + answer + '"]');
    assert.equal(await page.locator("#questPlayCount").textContent(), "1/2");
    await page.click(".qcheck-primary");
    await page.waitForSelector('.qcheck[data-state="idle"]');
    await check();
    await page.click(".qcheck-primary");
    await page.waitForSelector(".chapter-upcoming");
    const next = await page.locator(".chapter-upcoming strong").textContent();
    assert.match(next, /^01-07 /);
    assert.match(await page.locator(".chapter-upcoming small").textContent(), /残り15問/);
    await page.click("#chapterDailyButton");
    const earned = await page.locator("#questHomeXp").innerText();
    const level = await page.locator("#questHomeLevel").innerText();
    await page.clock.fastForward(24 * 60 * 60 * 1000);
    await page.reload({ waitUntil: "networkidle" });
    await here.waitFor();
    assert.equal(await page.locator("#questHomeXp").innerText(), earned, "単元完了から再読込しても経験値を表示");
    assert.equal(await page.locator("#questHomeLevel").innerText(), level);
    assert.ok(next.endsWith(await here.locator(".quest-home-step-label").textContent()));
    await page.click("#questHomeMap");
    const target = panel.locator('[aria-current="step"]');
    assert.ok((await target.textContent()).includes(next));
    await target.click();
    await page.waitForSelector('.qcheck[data-state="idle"]');
    assert.equal(await page.locator("#questStageLeft").textContent(), next);
    assert.equal(await page.locator("#questPlayCount").textContent(), "1/15");
  } finally {
    await page.close();
  }
}

async function auditChapter(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator('#questHomePath .quest-node[data-here="true"]').click();
  await page.waitForFunction(() => document.body.dataset.questPlay === "chapter");
  assert.equal(await page.locator(".choice-button:visible").count() > 1, true);
  await page.locator(".choice-button").first().click();
  await page.waitForFunction(() => {
    const save = JSON.parse(localStorage.getItem("takken-battle-study-clean-v2-hard"));
    const mark = save.questBookmarks[save.chapterModeId];
    return mark?.id === document.querySelector("#quizCard").dataset.questionId &&
      Boolean(save.questChoices[save.chapterModeId + "/" + mark.id]) && !mark.answered;
  });
  await page.locator('[data-qcheck="check"]').click();
  await page.locator('.qcheck:is([data-state="wrong"],[data-state="correct"])').waitFor();
  const dock = await page.$$eval(".qcheck button:not([hidden])", (buttons) => buttons.map((button) => {
    const box = button.getBoundingClientRect();
    return { id: button.id, inside: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, fits: button.scrollWidth <= button.clientWidth + 1 };
  }));
  assert.ok(dock.length >= 2 && dock.every((button) => button.inside && button.fits), `answer dock layout ${JSON.stringify(dock)}`);
  await page.locator(".qcheck-primary").click();
  await page.waitForFunction(() => document.querySelector("#questPlayCount").textContent === "2/2");
  await page.locator(".choice-button").first().click();
  await page.locator('[data-qcheck="check"]').click();
  await page.locator('.qcheck:is([data-state="wrong"],[data-state="correct"])').waitFor();
  await page.locator(".qcheck-primary").click();
  await page.locator("[data-chapter-result]").waitFor();
  assert.equal(await page.locator("#choices").isVisible(), false, "the final choices cannot cover the unit score");
  assert.equal(await page.locator(".qcheck").isVisible(), false);
  assert.equal(await page.locator("[data-chapter-result] .answer-grid dd").count(), 4);
  await page.locator("#questPlayClose").click();
  assert.equal((await screen(page)).view, "home");
  await page.locator("#questHomePath .quest-node[aria-current=step]").waitFor();
  const nodes = page.locator("#questHomePath .quest-node");
  assert.match(await nodes.nth(0).getAttribute("data-state"), /^(read|retained)$/);
  assert.equal(await nodes.nth(1).getAttribute("aria-current"), "step", "suggest the next unit without auto-starting it");
  await page.locator("#questHomeMap").click();
  assert.equal(await page.locator(".quest-map .quest-node").nth(1).getAttribute("data-here"), "true");
  await page.locator(".quest-map-close").click();

  // 「すべてのメニュー」と確認用の別保存は、従来の1ページ表示。
  await page.locator('#questHome [data-home-nav="settings"]').click();
  const sound = page.locator("#questSoundSetting");
  assert.equal(await sound.getAttribute("aria-checked"), "true");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-checked"), "false");
  assert.equal(await page.locator("#feelSoundToggle").getAttribute("aria-pressed"), "false");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-checked"), "true");
  await page.locator("#questShowAll").click();
  assert.equal((await screen(page)).view, "");
  assert.equal(await page.locator("#todayCommandPanel").isVisible(), true);
  assert.equal(await page.locator("#questExamMenu").isVisible(), false);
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
    const viewports = [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 860 }];
    await Promise.all([...viewports.map((viewport) => auditViewport(browser, server.url, viewport)), auditChapter(browser, server.url), auditUnitPath(browser, server.url),
      auditSilentStart(browser, server.url, "exam", /令和実戦50問/), auditSilentStart(browser, server.url, "review", /事例実戦A/), auditSilentStart(browser, server.url, "review", /読後残り/)]);
    await Promise.all([auditPathLabels(browser, server.url), auditSubjectSwitch(browser, server.url),
      auditResumeFlows(browser, server.url), auditReviewPlans(browser, server.url), auditScopedReview(browser, server.url)]);
    console.log(JSON.stringify({ status: "ok", audit: "quest-home-ui", viewports: viewports.length, pages: PAGES.length, pathUnits: 45 }));
  } finally {
    await browser.close();
    await server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
