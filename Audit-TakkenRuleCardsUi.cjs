"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdirSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");

const base = process.env.TAKKEN_BASE_URL || "http://127.0.0.1:8783/";
const screenshots = path.join(__dirname, "output", "playwright", "rule-cards");
const oldRef = "59d9b9a9c6f65db13d55f436bf7b49a0063f7be8";
const oldModule = { TextEncoder, module: { exports: {} } };
vm.runInNewContext(execFileSync("git", ["show", `${oldRef}:save-transfer.js`], { encoding: "utf8" }), oldModule);

async function runPhone(browser, width) {
  const name = `rule-phone-${width}`;
  const key = `takken-battle-study-clean-v2-hard-review-${name}`;
  const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "Asia/Tokyo", serviceWorkers: "block" });
  const page = await context.newPage();
  try {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2027-01-10T02:00:00.000Z"));
    const url = new URL(base);
    url.searchParams.set("review", name);
    await page.goto(url.toString(), { waitUntil: "networkidle" });
    const saved = () => page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key);
    const quiz = page.locator("#quizCard");
    await page.waitForFunction(() => window.TAKKEN_RULE_CARDS && document.querySelector("#quizCard")?.dataset.questionId);

    const oldSave = width === 390;
    if (oldSave) {
      const previous = { stateSchemaVersion: 20, examContentVersion: 4, progressionVersion: 2,
        studyScope: "business", attempts: 1, correct: 0, step: 1, totalXp: 15,
        questionStats: { b001: { attempts: 1, correct: 0, wrong: 1, lastStep: 1, lastWrongStep: 1,
          lastAnsweredAt: "2027-01-01T02:00:00.000Z", lastWrongAt: "2027-01-01T02:00:00.000Z" } } };
      const fixture = oldModule.module.exports.createSavePackage(previous);
      page.once("dialog", (dialog) => dialog.accept());
      await page.locator("#saveImportInput").setInputFiles({ name: "old-v20.json", mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(fixture)) });
      await page.waitForFunction(() => document.querySelector("#saveTransferStatus").textContent.includes("引継ぎ完了"));
      const imported = await saved();
      assert.equal(imported.stateSchemaVersion, 21);
      assert.equal(imported.questionStats.b001.attempts, 1);
      assert.equal(imported.questionStats.b001.wrong, 1);
      assert.equal(imported.totalXp, 15);
      assert.deepEqual(imported.ruleTransferFirstAnswers, {});
    }

    const chapter = page.locator("#chapterSelect");
    if (!(await chapter.isVisible())) await page.locator("#themeDrawer > summary").click();
    const option = await chapter.evaluate((select) => [...select.options]
      .find((item) => item.textContent.includes("01-01 宅建業法の基本")).value);
    await chapter.selectOption(option);
    await page.waitForFunction(() => document.querySelector("#quizCard").dataset.questionId === "b001");

    const original = await page.evaluate(() => window.TAKKEN_EXAM_QUESTIONS.b001);
    const cutCheckRows = page.locator(".cut-check-row");
    for (let index = 0, count = await cutCheckRows.count(); index < count; index += 1) {
      await cutCheckRows.nth(index).locator(".cut-check-button").nth(original.choiceTruths[index] ? 0 : 1).click();
      const next = index + 1 < count ? cutCheckRows.nth(index + 1).locator("button").first() : page.locator("#choices button").first();
      assert.ok(await next.evaluate(button => button === document.activeElement));
    }
    const selected = oldSave ? original.answer : (original.answer + 1) % original.choices.length;
    await page.locator(`#choices .choice-button[data-index="${selected}"]`).click();
    const panel = page.locator(".rule-feedback");
    await panel.waitFor();
    const how = panel.locator(".rule-how");
    assert.equal(await panel.getAttribute("data-rule-id"), "license");
    assert.equal(await how.evaluate((node) => node.open), !oldSave);
    if (oldSave) {
      assert.equal(await panel.locator(".rule-chosen-trap").count(), 0);
    } else {
      const reason = original.ruleChoiceReasons[selected] || original.choiceExplanations[selected].replace(/^\d+\s+[○×]\s+/, "");
      assert.ok((await panel.locator(".rule-chosen-trap").innerText()).includes(reason));
      assert.equal(await how.locator("li").count(), 3);
      await panel.locator(".rule-mistake-notes summary").press("Enter");
      for (const selector of [".mistake-target-button", ".mistake-cause-button"]) {
        const option = panel.locator(selector).first();
        await option.press("Enter");
        assert.ok(await option.isVisible());
        assert.ok(await option.evaluate(button => button === document.activeElement));
        assert.equal(await option.getAttribute("aria-pressed"), "true");
      }
      await panel.locator(".rule-mistake-notes summary").press("Enter");
    }
    const comparison = panel.locator(".rule-card-view");
    await comparison.locator("summary").press("Enter");
    assert.match(await comparison.innerText(), /自ら行う：売買 ○・交換 ○・貸借 ×/);
    await comparison.locator("summary").click();
    assert.equal(await quiz.getAttribute("data-question-id"), "b001");
    const metrics = panel.locator(".rule-transfer-stats");
    assert.match(await metrics.innerText(), oldSave ? /同一問題正答率 100%（1\/1）/ : /同一問題正答率 —（0問）/);
    assert.match(await metrics.innerText(), /初見類題正答率 —（0問）/);
    if (process.env.TAKKEN_RULE_SCREENSHOTS) {
      mkdirSync(screenshots, { recursive: true });
      await panel.screenshot({ path: path.join(screenshots, `explanation-${width}.png`) });
    }

    const before = await saved();
    const practice = panel.locator(".rule-transfer-practice");
    const start = practice.getByRole("button", { name: "条件を変えてもう1問" });
    const pick = practice.locator(".rule-transfer-choices button");
    await start.click();
    const id = await practice.getAttribute("data-question-id");
    assert.ok(id);
    const transfer = await page.evaluate((questionId) => window.TAKKEN_RULE_TRANSFERS.find((q) => q.id === questionId), id);
    assert.equal(transfer.ruleId, original.ruleIds[0]);
    assert.equal(await pick.count(), 4);
    assert.equal(await practice.locator(".rule-transfer-verdict").count(), 0);
    assert.ok((await pick.evaluateAll((buttons) => buttons.map((button) => button.offsetHeight))).every((height) => height >= 44));
    if (process.env.TAKKEN_RULE_SCREENSHOTS) {
      await practice.screenshot({ path: path.join(screenshots, `transfer-${width}.png`) });
    }
    await page.reload({ waitUntil: "networkidle" });
    await pick.first().waitFor();
    assert.equal(await practice.getAttribute("data-question-id"), id);
    const beforeTransferAnswer = await saved();
    assert.deepEqual(beforeTransferAnswer.ruleTransferFirstAnswers, {});
    for (const field of ["attempts", "correct", "spacedReview"]) {
      assert.deepEqual(beforeTransferAnswer.questionStats.b001[field], before.questionStats.b001[field]);
    }

    if (!oldSave) {
      await page.evaluate((storageKey) => {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
          if (name === storageKey) throw new Error("Simulated full storage");
          return write.call(this, name, value);
        };
        window.restoreAuditWrite = () => { Storage.prototype.setItem = write; };
      }, key);
      await pick.nth(transfer.answer).click();
      assert.match(await practice.getByRole("alert").innerText(), /保存できません/);
      assert.equal(await practice.locator(".rule-transfer-verdict").count(), 0);
      assert.deepEqual((await saved()).ruleTransferFirstAnswers, {});
      await page.evaluate(() => window.restoreAuditWrite());
    }

    await pick.nth(transfer.answer).click();
    assert.match(await practice.locator(".rule-transfer-verdict").innerText(), /^正解/);
    assert.equal(await practice.locator(".rule-transfer-reasons li").count(), 4);
    assert.match(await metrics.innerText(), /初見類題正答率 100%（1\/1）/);
    const after = await saved();
    assert.equal(after.stateSchemaVersion, 21);
    assert.equal(after.ruleTransferFirstAnswers[id].selected, transfer.answer);
    assert.deepEqual(Object.keys(after.ruleTransferFirstAnswers), [id]);
    for (const field of ["questionStats", "officialExamExposure", "practicalDrill", "daily", "attempts", "correct", "totalXp"]) {
      assert.deepEqual(after[field], beforeTransferAnswer[field], `transfer must not modify ${field}`);
    }
    await page.reload({ waitUntil: "networkidle" });
    await practice.locator(".rule-transfer-verdict").waitFor();
    assert.deepEqual((await saved()).ruleTransferFirstAnswers, after.ruleTransferFirstAnswers);

    await start.click();
    const second = await practice.getAttribute("data-question-id");
    assert.notEqual(second, id);
    const wrong = await page.evaluate((questionId) => (window.TAKKEN_RULE_TRANSFERS.find((q) => q.id === questionId).answer + 1) % 4, second);
    await pick.nth(wrong).click();
    assert.match(await practice.locator(".rule-transfer-verdict").innerText(), /^不正解/);
    assert.match(await metrics.innerText(), /初見類題正答率 50%（1\/2）/);
    await start.click();
    const third = await practice.getAttribute("data-question-id");
    assert.equal(new Set([id, second, third]).size, 3);
    await pick.first().click();
    assert.equal(await start.count(), 0);
    assert.match(await practice.innerText(), /この論点の類題 3問を解答済み/);
    if (!oldSave) {
      const transferAnswers = (await saved()).ruleTransferFirstAnswers;
      const asset = /\/rule-transfer-questions\.js\?v=/;
      await page.route(asset, (route) => route.abort());
      await page.reload({ waitUntil: "networkidle" });
      assert.match(await practice.innerText(), /類題を読み込めませんでした/);
      assert.deepEqual((await saved()).ruleTransferFirstAnswers, transferAnswers);
      await page.unroute(asset);
      await page.reload({ waitUntil: "networkidle" });
      assert.match(await practice.innerText(), /この論点の類題 3問を解答済み/);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.locator("#nextButton").click();
    await page.waitForFunction(() => document.querySelector("#quizCard").dataset.questionId !== "b001");
    assert.equal(await panel.count(), 0);
    assert.equal(Object.keys((await saved()).ruleTransferFirstAnswers).length, 3);
    assert.deepEqual(errors, []);
    return { width, oldV20Import: oldSave, answerWriteRollback: !oldSave, normalAdvance: await quiz.getAttribute("data-question-id") };
  } finally {
    await context.close();
  }
}

(async () => {
  const launch = process.env.TAKKEN_CHROME_PATH ? { executablePath: process.env.TAKKEN_CHROME_PATH } : { channel: "chrome" };
  const browser = await chromium.launch({ ...launch, headless: true });
  try {
    const phones = [];
    for (const width of [320, 390]) phones.push(await runPhone(browser, width));
    console.log(JSON.stringify({ status: "ok", phones, sameCardOnly: true, reloadBeforeAndAfterAnswer: true,
      firstAttemptsOnly: true, officialExposureAndSpacedReviewUnchanged: true, overflow: 0 }));
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
