"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const vm = require("node:vm");
const { chromium } = require("playwright");
const reward = require("./reward-system.js");

const base = process.env.TAKKEN_BASE_URL || "http://127.0.0.1:8783/";
const refs = {
  19: process.env.TAKKEN_SCHEMA19_APP_REF || "ad6fba980ba2f269f9fd110771cade97a3642a67",
  20: "59d9b9a9c6f65db13d55f436bf7b49a0063f7be8"
};
const clock = new Date("2027-01-10T02:00:00.000Z");
const first = "b001";
const getSaved = ({ page, key }) => page.evaluate((id) => JSON.parse(localStorage.getItem(id)), key);
const dueCount = (page) => page.locator("#todaySpacedReviewCount").textContent();

function retainedStats(step, firstDay = "2027-01-01", lastDay = "2027-01-02") {
  const at = `${lastDay}T02:00:00.000Z`;
  return {
    attempts: 2, correct: 2, wrong: 0, lastStep: step, lastCorrectStep: step,
    lastAnsweredAt: at, lastCorrectAt: at, lastClearAt: at, lastConfidence: "clear", lastConfidenceAt: at,
    correctDayKeys: [firstDay, lastDay], clearDayKeys: [firstDay, lastDay],
    clearAtHistory: [`${firstDay}T02:00:00.000Z`, at]
  };
}

function exportFixture(schema, state) {
  const env = { TextEncoder, module: { exports: {} } };
  const source = execFileSync("git", ["show", `${refs[schema]}:save-transfer.js`], { encoding: "utf8" });
  vm.runInNewContext(source, env);
  return env.module.exports.createSavePackage(state);
}

async function answer(page, wrong = false) {
  const current = await page.evaluate(() => {
    const id = document.querySelector("#quizCard").dataset.questionId;
    const question = window.TAKKEN_EXAM_QUESTIONS[id];
    const truths = (question.statementExplanations || question.choiceExplanations || [])
      .map((line) => line.match(/[○×]/)?.[0] === "○");
    return { id, answer: question.answer, truths };
  });
  const rows = page.locator(".cut-check-row");
  for (let index = 0, count = await rows.count(); index < count; index += 1) {
    await rows.nth(index).locator(".cut-check-button").nth(current.truths[index] ? 0 : 1).click();
  }
  await page.locator(`.choice-button[data-index="${wrong ? (current.answer + 1) % 4 : current.answer}"]`).click();
  await page.locator("#feedbackBox").waitFor({ state: "visible" });
  return current.id;
}

async function next(page, id) {
  await page.locator("#nextButton").click();
  await page.waitForFunction((previous) => document.querySelector("#quizCard").dataset.questionId !== previous, id);
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.TAKKEN_CHROME_PATH
    ? { executablePath: process.env.TAKKEN_CHROME_PATH } : { channel: "chrome" }) });
  const errors = [];
  async function open(label, width, state = null) {
    const key = `takken-battle-study-clean-v2-hard-review-${label}`;
    const context = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: "Asia/Tokyo",
      reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(`${label}: ${error.message}`));
    await page.clock.setFixedTime(clock);
    if (state) await page.addInitScript(({ id, json }) => {
      if (!localStorage.getItem(id)) localStorage.setItem(id, json);
    }, { id: key, json: JSON.stringify(state) });
    await page.goto(`${base}?review=${label}`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.TAKKEN_SPACED_REVIEW && document.querySelector("#quizCard").dataset.questionId)
      .catch(async (error) => {
        const recovery = await page.locator("#bankLoadRecovery, #saveTransferStatus").allTextContents();
        throw new Error(`${label}: runtime did not boot (${JSON.stringify({ errors, recovery })})`, { cause: error });
      });
    return { context, page, key };
  }
  async function importSave(page, json) {
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#saveImportInput").setInputFiles({ name: "fixture.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(json)) });
    await page.waitForFunction(() => document.querySelector("#saveTransferStatus").textContent.includes("引継ぎ完了"));
  }

  const questionStats = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [
    `b${String(i + 1).padStart(3, "0")}`, retainedStats((i + 1) * 2)
  ]));
  questionStats.b021 = retainedStats(42, "2027-01-08", "2027-01-09");
  const fixture = { stateSchemaVersion: 20, examContentVersion: 4, progressionVersion: 2, studyScope: "business",
    questionStats, attempts: 42, correct: 42, step: 42, totalXp: 4200, crystals: 320, loot: { license: 3 } };
  try {
    for (const [schema, width] of [[19, 320], [20, 390]]) {
      const item = await open(`import${schema}`, width);
      const { page } = item;
      const oldState = { ...fixture, stateSchemaVersion: schema };
      await importSave(page, exportFixture(schema, oldState));
      assert.equal(await dueCount(page), "忘れかけ（復習期限）20問");
      const visible = await page.locator("#todaySpacedReviewCount").evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight &&
          document.documentElement.scrollWidth <= innerWidth;
      });
      assert.ok(visible, `due count clipped or offscreen at ${width}px`);
      const saved = await getSaved(item);
      assert.equal(saved.stateSchemaVersion, 20);
      for (const key of ["attempts", "correct", "step", "totalXp", "crystals", "loot"]) assert.deepEqual(saved[key], fixture[key]);
      assert.deepEqual(saved.questionStats[first].clearAtHistory, questionStats[first].clearAtHistory);
      assert.equal(saved.questionStats[first].spacedReview, undefined, "legacy schedule derives without writing it into question history");
      await item.context.close();
    }

    const local = await open("local19", 390, { ...fixture, stateSchemaVersion: 19 });
    assert.equal(await dueCount(local.page), "忘れかけ（復習期限）20問");
    assert.deepEqual((await getSaved(local)).questionStats[first].clearAtHistory, questionStats[first].clearAtHistory);
    const v19Backup = await local.page.evaluate((id) => JSON.parse(localStorage.getItem(`${id}-before-upgrade-v19-to-v20`)), local.key);
    assert.equal(v19Backup.stateSchemaVersion, 19);
    assert.equal(v19Backup.totalXp, fixture.totalXp);
    await local.context.close();

    const item = await open("review20", 390, fixture);
    const { page } = item;
    assert.equal(await dueCount(page), "忘れかけ（復習期限）20問");
    await page.locator("#todaySpacedReviewButton").click();
    const plan = (await getSaved(item)).daily.planIds;
    assert.equal(plan.length, 10);
    assert.equal(plan.slice(0, 8).every((id) => questionStats[id] && id !== "b021"), true);
    assert.equal(plan.slice(8).every((id) => !questionStats[id]), true);
    assert.equal(await answer(page, true), first);
    let saved = await getSaved(item);
    assert.equal(saved.questionStats[first].spacedReview.intervalDays, 1);
    assert.equal(saved.marked[first], true, "a retained lapse returns to weaknesses");
    assert.equal(await dueCount(page), "忘れかけ（復習期限）19問");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal((await getSaved(item)).questionStats[first].spacedReview.retryStep, saved.step);
    await next(page, first);
    for (const expected of plan.slice(1, 4)) {
      assert.equal(await answer(page), expected);
      await next(page, expected);
    }
    assert.equal(await answer(page), first, "same item returns only after three other questions");
    assert.equal((await getSaved(item)).questionStats[first].spacedReview.intervalDays, 1);
    await next(page, first);
    assert.equal(await answer(page), plan[4]);
    await page.locator("#dockUnsureButton").click();
    saved = await getSaved(item);
    assert.equal(saved.questionStats[plan[4]].spacedReview.intervalDays, 1, "勘・迷い resets the next interval");
    const exported = await page.evaluate((id) => window.TAKKEN_SAVE_TRANSFER.createSavePackage(JSON.parse(localStorage.getItem(id))), item.key);
    await page.reload({ waitUntil: "networkidle" });
    assert.deepEqual((await getSaved(item)).daily.planIds, plan, "mixed plan survives reload in order");
    await page.clock.setFixedTime(new Date("2027-01-11T02:00:00.000Z"));
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await dueCount(page), "忘れかけ（復習期限）18問", "yesterday's lapse and hesitation both return");
    await item.context.close();

    const roundTrip = await open("roundtrip20", 390);
    await importSave(roundTrip.page, exported);
    assert.deepEqual((await getSaved(roundTrip)).questionStats[first].spacedReview, exported.state.questionStats[first].spacedReview);
    assert.deepEqual((await getSaved(roundTrip)).daily.planIds, plan);
    await roundTrip.context.close();

    const longStats = retainedStats(2, "2026-11-25", "2026-12-10");
    longStats.spacedReview = { anchorDay: "2026-12-10", intervalDays: 30, at: longStats.lastAnsweredAt, retryStep: 0 };
    const long = await open("longreview", 390, { ...fixture, attempts: 2, correct: 2, step: 2, questionStats: { [first]: longStats } });
    await long.page.locator('[data-study-nav="review"]').click();
    await long.page.locator("#weakQuestButton").click();
    assert.equal(await answer(long.page), first, "the review menu serves an overdue retained item even with no weaknesses");
    const result = (await getSaved(long)).answered;
    assert.ok(result.rewardBreakdown.some(({ label }) => label === "長期復習"));
    assert.ok(result.xpReward >= reward.BATTLE_REWARDS.correct.xp + reward.BATTLE_REWARDS.firstClear.xp);
    assert.equal((await getSaved(long)).questionStats[first].spacedReview.intervalDays, 60);
    await long.context.close();
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ status: "ok", widths: [320, 390], oldJsonImports: [19, 20], localMigration: "19->20",
      currentRoundTrip: true, backlogMix: [8, 2], sameDayRetryGap: 3, nextDayLapseAndHesitation: true, longReward: result.xpReward }));
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
