#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright");
const transfer = require("./save-transfer.js");

const baseUrl = process.env.TAKKEN_BASE_URL || "http://127.0.0.1:8783/";
const url = new URL("?review=storage-protection", baseUrl);
const storageId = "takken-battle-study-clean-v2-hard-review-storage-protection";
const now = Date.parse("2026-12-12T12:00:00+09:00");
const oneHour = 3600000;
const sevenDays = 7 * 24 * oneHour;

async function openApp(page, time = now) {
  await page.clock.setFixedTime(time);
  await page.goto(url.toString(), { waitUntil: "networkidle" });
  const protection = page.locator("#saveProtectionStatus");
  await protection.waitFor({ state: "attached" });
  const boot = await page.evaluate(() => ({
    protection: document.querySelector("#saveProtectionStatus")?.textContent,
    recovery: document.querySelector("#bankLoadDetail")?.textContent,
    saveError: document.querySelector("#saveTransferStatus")?.textContent
  }));
  assert.match(boot.protection, /自動保護/, JSON.stringify(boot));
}

async function prepare(browser, { mode, exportedAt = "", width = 390 }) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, timezoneId: "Asia/Tokyo", reducedMotion: "reduce",
    serviceWorkers: "block", acceptDownloads: true
  });
  const errors = [];
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(String(error))));
  await context.addInitScript(({ origin, id, mode, exportedAt }) => {
    if (location.origin !== origin) return;
    if (!localStorage.getItem(id)) {
      localStorage.setItem(id, JSON.stringify({
        stateSchemaVersion: 19,
        attempts: 1,
        correct: 1,
        questionStats: { b001: { attempts: 1, correct: 1, lastAnsweredAt: "2026-10-01T00:00:00Z" } },
        saveMeta: { lastExportedAt: exportedAt, lastExportHash: "" }
      }));
    }
    window.persistActivations = [];
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
    if (mode === "storage-getter-throws") {
      Object.defineProperty(navigator, "storage", { get() { throw new Error("storage unavailable"); } });
      return;
    }
    if (mode === "no-storage") {
      Object.defineProperty(navigator, "storage", { value: undefined });
      return;
    }
    Object.defineProperty(navigator.storage, "persist", {
      value: mode === "no-persist" ? undefined : () => {
        window.persistActivations.push(navigator.userActivation.isActive);
        if (mode === "throws") throw new Error("persistence unavailable");
        if (mode === "rejects") return Promise.reject(new Error("persistence rejected"));
        if (mode === "pending") return new Promise(() => {});
        return Promise.resolve(mode === "granted");
      }
    });
  }, { origin: url.origin, id: storageId, mode, exportedAt });
  return { context, errors };
}

const readSave = (page) => page.evaluate((id) => JSON.parse(localStorage.getItem(id)), storageId);
const persistActivations = (page) => page.evaluate(() => window.persistActivations);

async function checkPersistence(browser, mode, supported) {
  const { context, errors } = await prepare(browser, { mode });
  try {
    const page = await context.newPage();
    await openApp(page);
    assert.deepEqual(await persistActivations(page), [], "startup must not request browser permission");
    const choice = page.locator(".choice-button").first();
    await choice.evaluate((button) => {
      for (let node = button.parentElement; node; node = node.parentElement) {
        if (node instanceof HTMLDetailsElement) node.open = true;
      }
    });
    await choice.click();
    await page.locator("#feedbackBox").waitFor({ state: "visible" });
    assert.deepEqual(await persistActivations(page), supported ? [true] : []);
    const saved = await readSave(page);
    assert.equal(saved.stateSchemaVersion, 20);
    assert.equal(saved.attempts, 2, "answer saves in addition to the old attempt");
    assert.ok(saved.questionStats.b001.correct >= 1, "old question history survives the update");
    assert.ok(saved.answered, "the answer must be saved before navigation");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.locator("#storageNotice").isHidden(), true);
    assert.deepEqual((await readSave(page)).answered, saved.answered);
    assert.equal(await page.locator("#quizCard").getAttribute("data-question-id"), saved.answered.id);
    await page.locator('[data-study-nav="settings"]').click();
    assert.deepEqual(await persistActivations(page), [], "reload in the same tab must not request again");
    assert.deepEqual(errors, []);
  } catch (error) {
    throw new Error(`Persistence scenario ${mode} failed: ${errors.join("; ")}`, { cause: error });
  } finally {
    await context.close();
  }
}

async function checkBackupReminder(browser) {
  const exportedAt = new Date(now - sevenDays + oneHour).toISOString();
  const { context, errors } = await prepare(browser, { mode: "no-persist", exportedAt, width: 320 });
  try {
    const page = await context.newPage();
    await openApp(page);
    const notice = page.locator("#storageNotice");
    const protection = page.locator("#saveProtectionStatus");
    assert.match(await page.locator(".app-header .brand p").innerText(), /2027年受験向け\s*オリジナル問題の法令基準日\s*2026年4月1日/);
    assert.match(await page.locator('meta[name="description"]').getAttribute("content"), /2027年.*2026年4月1日/);
    assert.equal(await page.locator("#passReadinessTitle").textContent(), "2026年の判定期間は終了");
    assert.equal(await notice.isVisible(), true);
    assert.match(await notice.innerText(), /この端末のブラウザに自動保存/);
    assert.match(await protection.textContent(), /JSONバックアップ6日前/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.locator("#storageNoticeDismiss").click();
    assert.equal(await notice.isHidden(), true);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await notice.isHidden(), true, "first-run note remains dismissed below seven days");

    await openApp(page, now + oneHour);
    assert.equal(await notice.isVisible(), true);
    assert.match(await notice.innerText(), /JSONバックアップ7日前/);
    assert.doesNotMatch(await notice.innerText(), /この端末のブラウザに自動保存/);
    const otherTab = await context.newPage();
    await openApp(otherTab, now + oneHour);
    assert.equal(await otherTab.locator("#storageNotice").isHidden(), true, "an already displayed reminder does not return");
    await otherTab.reload({ waitUntil: "networkidle" });
    assert.equal(await otherTab.locator("#storageNotice").isHidden(), true);
    await otherTab.close();

    await page.locator("#storageNoticeOpenBackup").click();
    assert.equal(await page.evaluate(() => document.activeElement?.id), "saveExportButton");
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#saveExportButton").click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^takken-battle-save-\d{8}\.json$/);
    const contents = transfer.validatePackage(JSON.parse(await fs.readFile(await download.path(), "utf8")));
    assert.equal(contents.state.attempts, 1, "the JSON contains the restored progress");
    assert.match(await protection.textContent(), /JSONバックアップ1時間以内/);
    assert.equal((await readSave(page)).saveMeta.lastExportedAt, new Date(now + oneHour).toISOString());
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await notice.isHidden(), true);

    await openApp(page, now + oneHour + sevenDays);
    assert.match(await notice.innerText(), /JSONバックアップ7日前/, "a new export starts a new reminder interval");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await notice.isHidden(), true, "the new reminder is also once per export");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

(async () => {
  const chromePath = process.env.TAKKEN_CHROME_PATH;
  const browser = await chromium.launch(chromePath
    ? { executablePath: chromePath, headless: true }
    : { channel: "chrome", headless: true });
  try {
    const unsupported = ["no-storage", "no-persist", "storage-getter-throws"];
    const supported = ["denied", "throws", "rejects", "pending", "granted"];
    for (const mode of unsupported) await checkPersistence(browser, mode, false);
    for (const mode of supported) await checkPersistence(browser, mode, true);
    await checkBackupReminder(browser);
    console.log(JSON.stringify({
      status: "ok", oldSchema: 19, currentSchema: 20, persistenceCases: [...unsupported, ...supported],
      reminder: "first-run once; seven-day boundary and once per export; valid JSON download",
      viewportWidths: [320, 390], pageErrors: 0
    }));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.stack || error);
  if (error.cause) console.error(error.cause.stack || error.cause);
  process.exitCode = 1;
});
