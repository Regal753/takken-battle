#!/usr/bin/env node
"use strict";

// Focused browser proof for the dedicated business-law knock panel. This is
// intentionally independent from the broader business mastery UI audit so a
// regression in the rapid-practice loop is easy to diagnose.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

function startStaticServer(root) {
  let releaseWorker;
  let workerRequested;
  const workerGate = new Promise(resolve => { releaseWorker = resolve; });
  const workerRequest = new Promise(resolve => { workerRequested = resolve; });
  const types = { ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".webp": "image/webp" };
  const safeRoot = path.resolve(root);
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const target = path.resolve(safeRoot, relative);
    if (!target.startsWith(`${safeRoot}${path.sep}`) && target !== path.join(safeRoot, "index.html")) {
      response.writeHead(403); response.end("forbidden"); return;
    }
    const read = () => fs.readFile(target, (error, body) => {
      if (error) { response.writeHead(404); response.end("not found"); return; }
      response.writeHead(200, { "content-type": types[path.extname(target)] || "application/octet-stream", "cache-control": "no-store" });
      response.end(body);
    });
    if (pathname === "/service-worker.js") {
      workerRequested();
      void workerGate.then(read);
    } else read();
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({
      baseUrl: `http://127.0.0.1:${server.address().port}/`,
      workerRequest,
      releaseWorker,
      close: () => new Promise((done) => {
        server.closeAllConnections?.();
        server.close(done);
      })
    }));
  });
}

function reviewUrl(baseUrl) {
  const url = new URL(baseUrl);
  url.searchParams.set("review", `business-knock-${Date.now().toString(36)}`);
  url.searchParams.set("today", "1");
  return url.toString();
}

async function waitForApp(page, { requirePwa = false } = {}) {
  // Static HTML and the planner exist before app initialization. Also wait for
  // the initial PWA precache/controller in the dedicated PWA fixture. The
  // routed UI fixtures block workers so cache interception cannot race reloads.
  const handle = await page.waitForFunction(requirePwa => {
    const recovery = document.querySelector("#bankLoadDetail");
    if (recovery) return { error: recovery.textContent };
    const root = document.querySelector(".app-root");
    return document.readyState === "complete" && root && !root.hidden &&
      window.TAKKEN_BUSINESS_KNOCK?.plan &&
      document.querySelectorAll("#businessKnockUnit option").length === 10 &&
      (!requirePwa || navigator.serviceWorker?.controller) ? { ready: true } : null;
  }, requirePwa);
  const status = await handle.jsonValue();
  await handle.dispose();
  if (status.error) throw new Error("business knock app initialization failed: " + status.error);
  const drawer = page.locator("#businessLegacyDrawer");
  await drawer.waitFor({ state: "visible" });
  if (!await drawer.evaluate((node) => node.open)) await drawer.locator("summary").click();
}

async function readSavedState(page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox")
    );
    if (!key) throw new Error("business knock save key not found");
    return JSON.parse(localStorage.getItem(key));
  });
}

const resetPages = new WeakSet();
const RESET_FIXTURE_KEY = "takken-audit-business-knock-reset";

async function resetKnockState(page, history = {}, difficulty = "basic") {
  // Apply the fixture before the new document loads the app. Writing the
  // primary save in the outgoing document can race with its pending saves or
  // cross-tab reconciliation and restore the active set during reload.
  if (!resetPages.has(page)) {
    await page.addInitScript((fixtureKey) => {
      const pending = sessionStorage.getItem(fixtureKey);
      if (!pending) return;
      const { key, value } = JSON.parse(pending);
      localStorage.setItem(key, value);
      sessionStorage.removeItem(fixtureKey);
    }, RESET_FIXTURE_KEY);
    resetPages.add(page);
  }
  await page.evaluate(({ nextHistory, nextDifficulty, fixtureKey }) => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox")
    );
    const saved = JSON.parse(localStorage.getItem(key));
    saved.practicalDrill = {
      ...saved.practicalDrill,
      bankId: "business-fullscore",
      bankVersion: window.TAKKEN_BUSINESS_FULLSCORE_BANK.VERSION,
      presentationKey: "",
      presentationOverrides: {},
      planMode: "",
      knockPreset: { difficulty: nextDifficulty, mode: "untouched", size: 20, unitId: "" },
      stage: "idle",
      scope: "business",
      unitId: "",
      sessionSize: 0,
      sessionIds: [],
      queue: [],
      position: 0,
      currentAttempt: null,
      retryIds: [],
      completedAt: "",
      attempts: 0,
      correctAttempts: 0,
      history: nextHistory
    };
    sessionStorage.setItem(fixtureKey, JSON.stringify({ key, value: JSON.stringify(saved) }));
  }, { nextHistory: history, nextDifficulty: difficulty, fixtureKey: RESET_FIXTURE_KEY });
  await page.reload({ waitUntil: "networkidle" });
  await waitForApp(page);
  assert.equal((await readSavedState(page)).practicalDrill.stage, "idle", "reset fixture must replace the outgoing active set");
  assert.equal(await page.locator("#businessArchiveSize").isDisabled(), false, "reset launcher must be ready before choosing a new set");
}

async function setKnockPreset(page, { mode, size, unitId, difficulty = "basic" }) {
  const archive = difficulty !== "hard";
  const modeSelector = archive ? "#businessArchiveMode" : "#businessKnockMode";
  const unitSelector = archive ? "#businessArchiveUnit" : "#businessKnockUnit";
  const sizeSelector = archive ? "#businessArchiveSize" : "#businessKnockSize";
  await page.locator(modeSelector).selectOption(mode);
  if (mode === "unit") {
    await page.locator(unitSelector).selectOption(unitId);
  }
  await page.locator(sizeSelector).selectOption(String(size));
}

async function startKnock(page, preset) {
  await setKnockPreset(page, preset);
  await page.locator(preset.difficulty === "hard" ? "#businessKnockStart" : "#businessArchiveKnockStart").click();
  await page.locator("#practicalDrillSession").waitFor({ state: "visible" });
  assert.equal(await page.locator("#practicalDrillForecast").isHidden(), true, "business-fullscore must not inherit the guarantee pre-answer forecast");
  assert.equal(await page.locator(".practical-drill-choice:enabled").count(), 4, "business-fullscore choices must remain immediately answerable");
  return readSavedState(page);
}

async function cancelKnock(page) {
  const accepted = new Promise((resolve, reject) => {
    page.once("dialog", (dialog) => {
      const message = dialog.message();
      dialog.accept().then(() => resolve(message), reject);
    });
  });
  await page.locator("#practicalDrillDiscardButton").click();
  assert.match(await accepted, /セットを破棄/);
  await page.locator("#practicalDrillSession").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#todayCommandStatus").textContent(), "セットを破棄しました。解答履歴は残しています。");
}

async function currentPresented(page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox")
    );
    const saved = JSON.parse(localStorage.getItem(key));
    const id = saved.practicalDrill.queue[saved.practicalDrill.position];
    const bank = window.TAKKEN_BUSINESS_HARD_BANK.QUESTIONS_BY_ID[id] ? window.TAKKEN_BUSINESS_HARD_BANK : window.TAKKEN_BUSINESS_FULLSCORE_BANK;
    const question = bank.QUESTIONS_BY_ID[id];
    const presentationKey = saved.practicalDrill.presentationOverrides?.[id] || saved.practicalDrill.presentationKey;
    const presented = bank.presentQuestion(question, presentationKey);
    return { id, answer: presented.answer, choices: [...presented.choices] };
  });
}

async function answerAndAdvance(page, kind = "confident") {
  const question = await currentPresented(page);
  const selected = kind === "wrong" ? (question.answer + 1) % 4 : question.answer;
  await page.locator(".practical-drill-choice").nth(selected).click();
  await page.locator("#practicalDrillFeedback").waitFor({ state: "visible" });
  if (kind === "confident" || kind === "uncertain") {
    await page.locator(`[data-practical-confidence="${kind}"]`).click();
  }
  await page.locator("#practicalDrillNextButton").click();
  return question;
}

async function completeTenWithTwoRetries(page) {
  const wrong = await answerAndAdvance(page, "wrong");
  const uncertain = await answerAndAdvance(page, "uncertain");
  for (let index = 0; index < 8; index += 1) await answerAndAdvance(page, "confident");
  let saved = await readSavedState(page);
  assert.equal(saved.practicalDrill.stage, "retry", "wrong and uncertain answers must enter the same-set retry queue");
  assert.deepEqual(saved.practicalDrill.queue, [wrong.id, uncertain.id]);
  const retriedWrong = await answerAndAdvance(page, "confident");
  const retriedUncertain = await answerAndAdvance(page, "confident");
  assert.equal(retriedWrong.id, wrong.id);
  assert.equal(retriedUncertain.id, uncertain.id);
  assert.notEqual(retriedWrong.answer, wrong.answer, "retry must move the correct answer away from the memorized position");
  assert.notEqual(retriedUncertain.answer, uncertain.answer, "uncertain retry must move the correct answer away from the memorized position");
  assert.notDeepEqual(retriedWrong.choices, wrong.choices, "retry choices must be re-presented");
  assert.notDeepEqual(retriedUncertain.choices, uncertain.choices, "uncertain retry choices must be re-presented");
  await page.locator("#practicalDrillComplete").waitFor({ state: "visible" });
  return { wrong, uncertain, saved: await readSavedState(page) };
}

async function horizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function assertNextQuestionViewport(page, viewport, difficulty = "basic") {
  await page.setViewportSize(viewport);
  await resetKnockState(page, {}, difficulty);
  await startKnock(page, { mode: "all-random", size: 10, difficulty });
  const presented = await currentPresented(page);
  await page.locator(".practical-drill-choice").nth(presented.answer).click();
  await page.locator("#practicalDrillFeedback").waitFor({ state: "visible" });
  await page.locator('[data-practical-confidence="confident"]').click();
  await page.locator("#practicalDrillNextButton").scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    window.__takkenOriginalScrollTo = window.scrollTo;
    window.__takkenNextScrollCalls = [];
    window.scrollTo = function (...args) {
      window.__takkenNextScrollCalls.push(args);
      return window.__takkenOriginalScrollTo.apply(window, args);
    };
  });
  await page.locator("#practicalDrillNextButton").click();
  await page.waitForFunction(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox")
    );
    return key && JSON.parse(localStorage.getItem(key)).practicalDrill.position === 1;
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const nextViewport = await page.evaluate(() => {
    const choice = document.querySelector(".practical-drill-choice:enabled");
    const choiceRect = choice?.getBoundingClientRect();
    const promptRect = document.querySelector("#practicalDrillPrompt")?.getBoundingClientRect();
    const calls = [...(window.__takkenNextScrollCalls || [])];
    window.scrollTo = window.__takkenOriginalScrollTo;
    delete window.__takkenOriginalScrollTo;
    delete window.__takkenNextScrollCalls;
    return {
      calls,
      activeChoice: document.activeElement?.classList.contains("practical-drill-choice") || false,
      activePrompt: document.activeElement?.id === "practicalDrillPrompt",
      choiceTop: choiceRect?.top ?? -1,
      choiceBottom: choiceRect?.bottom ?? -1,
      promptTop: promptRect?.top ?? -1,
      promptBottom: promptRect?.bottom ?? -1,
      viewportHeight: window.innerHeight
    };
  });
  const label = `${viewport.width}x${viewport.height}`;
  assert.deepEqual(nextViewport.calls, [], `${label}: next question must not force an upward window.scrollTo: ${JSON.stringify(nextViewport.calls)}`);
  if (difficulty === "hard") {
    assert.equal(nextViewport.activePrompt, true, `${label}: hard next question must focus the scenario, not skip to the choices`);
    assert.ok(nextViewport.promptTop >= 0 && nextViewport.promptTop < nextViewport.viewportHeight - 68, `${label}: the beginning of the new case must be visible: ${JSON.stringify(nextViewport)}`);
  } else {
    assert.equal(nextViewport.activeChoice, true, `${label}: next question must retain keyboard focus after the minimal edge correction`);
    assert.ok(nextViewport.choiceBottom > 0 && nextViewport.choiceTop < nextViewport.viewportHeight, `${label}: next answer must remain in the viewport: ${JSON.stringify(nextViewport)}`);
  }
  await cancelKnock(page);
  return nextViewport;
}

async function forcePracticalQuestion(page, { bankId, id, presentationKey = "premise-readability-v28-a" }) {
  await page.evaluate(({ nextBankId, nextId, nextPresentationKey }) => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox")
    );
    const saved = JSON.parse(localStorage.getItem(key));
    const fullScore = nextBankId === "business-fullscore";
    saved.practicalDrill = {
      ...saved.practicalDrill,
      bankId: nextBankId,
      bankVersion: fullScore
        ? window.TAKKEN_BUSINESS_FULLSCORE_BANK.VERSION
        : window.TAKKEN_PRACTICAL_VARIATIONS.VERSION,
      presentationKey: fullScore ? nextPresentationKey : "",
      presentationOverrides: {},
      planMode: fullScore ? "knock" : "legacy",
      stage: "active",
      scope: fullScore ? "business" : "all",
      unitId: "",
      sessionSize: fullScore ? 10 : 4,
      sessionIds: [nextId],
      queue: [nextId],
      position: 0,
      currentAttempt: null,
      retryIds: [],
      completedAt: "",
      attempts: 0,
      correctAttempts: 0,
      history: {}
    };
    localStorage.setItem(key, JSON.stringify(saved));
  }, { nextBankId: bankId, nextId: id, nextPresentationKey: presentationKey });
  await page.reload({ waitUntil: "networkidle" });
  await waitForApp(page);
  await page.locator("#practicalDrillSession").waitFor({ state: "visible" });
}

async function presentedFixture(page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
      !candidate.includes("backup") && !candidate.includes("-before-") &&
      !candidate.includes("previous") && !candidate.includes("corrupt") &&
      !candidate.endsWith("event-outbox")
    );
    const saved = JSON.parse(localStorage.getItem(key));
    const fullScore = saved.practicalDrill.bankId === "business-fullscore";
    const bank = window.TAKKEN_BUSINESS_HARD_BANK.QUESTIONS_BY_ID[saved.practicalDrill.queue[0]]
      ? window.TAKKEN_BUSINESS_HARD_BANK : window.TAKKEN_BUSINESS_FULLSCORE_BANK;
    const question = fullScore
      ? bank.QUESTIONS_BY_ID[saved.practicalDrill.queue[0]]
      : window.TAKKEN_PRACTICAL_VARIATIONS.QUESTIONS.find((item) => item.id === saved.practicalDrill.queue[0]);
    const presentationKey = saved.practicalDrill.presentationOverrides?.[question.id] || saved.practicalDrill.presentationKey;
    const presented = fullScore
      ? bank.presentQuestion(question, presentationKey)
      : question;
    return {
      id: presented.id,
      formatKey: presented.formatKey || "legacy",
      text: presented.text,
      choices: [...presented.choices],
      premise: presented.premise || "",
      displayModel: presented.displayModel || null
    };
  });
}

(async () => {
  const local = await startStaticServer(process.cwd());
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const hardScreenshots = path.join(process.cwd(), "output", "playwright", "business-hard");
  fs.mkdirSync(hardScreenshots, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await page.addInitScript(() => {
    const NativeDate = Date;
    const fixed = new NativeDate("2026-08-24T10:00:00+09:00").getTime();
    class FixedDate extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    }
    window.Date = FixedDate;
  });
  const errors = [];
  const failedRequests = [];
  page.on("requestfailed", request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });

  try {
    // PWA startup remains covered with workers enabled, independently of the
    // routed, rapidly reloaded UI fixtures below.
    const pwaPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
    // Reproduce the gap in the old static-DOM readiness predicate without a
    // timer: keep first registration pending until the server observes it.
    await pwaPage.goto(reviewUrl(local.baseUrl), { waitUntil: "domcontentloaded", timeout: 20000 });
    await local.workerRequest;
    await pwaPage.waitForFunction(() => document.querySelectorAll("#businessKnockUnit option").length === 10);
    assert.equal(await pwaPage.evaluate(() => Boolean(window.TAKKEN_BUSINESS_KNOCK?.plan && document.querySelector("#businessKnockStart"))), true);
    assert.equal(await pwaPage.evaluate(() => Boolean(navigator.serviceWorker.controller)), false);
    let ready = false;
    const pendingReady = waitForApp(pwaPage, { requirePwa: true }).then(() => { ready = true; });
    await pwaPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(ready, false, "app readiness must not permit reload while initial PWA installation is pending");
    local.releaseWorker();
    await pendingReady;
    assert.equal(await pwaPage.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
    await pwaPage.close();
    await page.goto(reviewUrl(local.baseUrl), { waitUntil: "networkidle", timeout: 20000 });
    await waitForApp(page);
    assert.equal(await page.locator("#todayCommandTitle").textContent(), "今日の宅建業法 残り20問");
    assert.equal(await page.locator("#todayCommandStartButton").textContent(), "残り20問をノック開始");
    assert.equal(await page.locator("#todayCommandPracticalButton").isHidden(), true, "the next subject must stay hidden until the fixed business knock is done");
    assert.equal(await page.locator("#missionBattleStatus").textContent(), "解答済 0 / 20");
    assert.match(await page.locator("#missionOfficialStatus").textContent(), /^解答済 0 \/ 12$/, "Monday prioritizes the 12-question tax/other repair block");
    assert.equal(
      await page.locator("#passPlanPanel .pass-plan-summary > div:first-child span").textContent(),
      "2027年に向けた本番形式・合格状況"
    );
    assert.equal(await page.locator("#businessKnockPanel").isVisible(), true);
    assert.equal(await page.locator("#businessArchiveMode").inputValue(), "all-random", "legacy drawer starts at its explicit all-random control");
    assert.equal(await page.locator("#businessKnockUntouched").textContent(), "180");
    assert.equal(await page.locator("#businessKnockFreshStart").textContent(), "新問20問を開始（未接触だけ）");
    assert.match(await page.locator("#businessKnockFreshStatus").textContent(), /未接触.*180問/);
    assert.match(await page.locator("#businessKnockPanel").textContent(), /宅建業法ノック道場/);
    assert.equal(await page.locator("#guaranteeSpecialCard").isHidden(), true, "the retired guarantee intensive card must not compete with the current dojo");
    assert.equal(await page.locator("#todayCommandGuaranteeButton").isHidden(), true, "the retired guarantee intensive CTA must stay out of today's command");
    assert.equal(await page.locator("#businessArchiveSize option").count(), 4);
    assert.deepEqual(await page.locator("#businessArchiveSize option").evaluateAll((options) => options.map((option) => option.value)), ["10", "20", "50", "100"]);
    assert.equal(await page.locator("#businessArchiveUnitField").isVisible(), false, "archive unit select must stay hidden outside unit mode");
    await page.locator("#businessArchiveMode").selectOption("unit");
    assert.equal(await page.locator("#businessArchiveUnitField").isVisible(), true, "archive unit mode must reveal its select");
    await page.locator("#businessArchiveMode").selectOption("untouched");
    assert.equal(await page.locator("#businessArchiveUnitField").isVisible(), false, "leaving archive unit mode must hide its select again");
    const targetHeights = await page.locator("#businessLegacyDrawer button, #businessLegacyDrawer select").evaluateAll((nodes) => nodes
      .filter((node) => !node.closest("[hidden]") && node.getBoundingClientRect().height > 0)
      .map((node) => Math.round(node.getBoundingClientRect().height)));
    assert.ok(targetHeights.every((height) => height >= 44), `touch target under 44px: ${targetHeights.join(", ")}`);
    assert.equal(await page.locator("#businessKnockSize option").count(), 4);
    assert.deepEqual(await page.locator("#businessKnockSize option").evaluateAll((options) => options.map((option) => option.value)), ["10", "20", "50", "100"]);
    assert.equal(await page.locator("#businessKnockUnitField").isVisible(), false, "main hard unit select must stay hidden outside unit mode");
    await page.locator("#businessKnockMode").selectOption("unit");
    assert.equal(await page.locator("#businessKnockUnitField").isVisible(), true, "main hard unit mode must reveal its select");
    await page.locator("#businessKnockMode").selectOption("untouched");
    assert.equal(await page.locator("#businessKnockUnitField").isVisible(), false, "leaving main hard unit mode must hide its select again");
    const hardTargetHeights = await page.locator("#businessKnockPanel button, #businessKnockPanel select").evaluateAll((nodes) => nodes
      .filter((node) => !node.closest("[hidden]") && node.getBoundingClientRect().height > 0)
      .map((node) => Math.round(node.getBoundingClientRect().height)));
    assert.ok(hardTargetHeights.every((height) => height >= 44), `main hard touch target under 44px: ${hardTargetHeights.join(", ")}`);
    assert.equal(await horizontalOverflow(page), 0);

    // The top command must enter the required 20-question knock, label each
    // progress number unambiguously, and include knock-only work in transfer
    // summaries even when the core quiz counter is still zero.
    await page.locator("#todayCommandStartButton").click();
    await page.locator("#practicalDrillSession").waitFor({ state: "visible" });
    let commandSaved = await readSavedState(page);
    assert.equal(commandSaved.practicalDrill.sessionSize, 20);
    assert.equal(commandSaved.practicalDrill.sessionIds.every((id) => /^hard(?:54|55)-\d{3}$/.test(id)), true, "daily20 must contain only hard cases");
    const commandDiversity = await page.evaluate((ids) => ids.map((id) => {
      const question = window.TAKKEN_BUSINESS_HARD_BANK.QUESTIONS_BY_ID[id];
      return { id, anchors: [...(question?.sourceAnchorIds || [])], unitId: question?.unitId || "" };
    }), commandSaved.practicalDrill.sessionIds);
    const adjacentAnchorRepeats = commandDiversity.slice(1).filter((item, index) =>
      item.anchors.some((anchor) => commandDiversity[index].anchors.includes(anchor))
    );
    assert.deepEqual(adjacentAnchorRepeats, [], `today's knock must separate variants of the same source rule: ${JSON.stringify(adjacentAnchorRepeats)}`);
    assert.equal(await page.locator("#practicalDrillProgress").textContent(), "第1問 / 全20問");
    assert.match(await page.locator("#practicalDrillSummary").textContent(), /^高難度・事例ノック累計 接触 0 \/ 180/);
    assert.match(await page.locator("#practicalDrillUnit").textContent(), /論点と根拠は解答後/);
    assert.equal(commandDiversity.some((item) => item.unitId === "business-book-05"), false, "hard daily must exclude guarantee material");
    assert.equal(await page.locator("#practicalDrillCancelButton").textContent(), "一時停止して上へ");
    assert.match(await page.locator("#practicalDrillCancelButton").getAttribute("aria-label"), /問題順、解答、再出題は保存/);
    assert.equal(await page.locator("#practicalDrillDiscardButton").textContent(), "セットを破棄");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "practicalDrillPrompt", "hard start must show the beginning of the scenario");
    const commandQuestion = await currentPresented(page);
    const commandChoice = page.locator(".practical-drill-choice").nth(commandQuestion.answer);
    await page.evaluate(() => document.fonts.ready);
    await commandChoice.scrollIntoViewIfNeeded();
    await commandChoice.click({ trial: true });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const practicalAnswerBefore = await page.evaluate((answerIndex) => {
      window.__takkenOriginalPracticalScrollTo = window.scrollTo;
      window.__takkenOriginalPracticalScrollBy = window.scrollBy;
      window.__takkenOriginalPracticalReveal = Element.prototype.scrollIntoView;
      window.__takkenPracticalAnswerScrollCalls = [];
      window.__takkenPracticalAnswerCorrections = [];
      window.__takkenPracticalAnswerReveals = [];
      window.scrollTo = function (...args) {
        window.__takkenPracticalAnswerScrollCalls.push(args);
        return window.__takkenOriginalPracticalScrollTo.apply(window, args);
      };
      window.scrollBy = function (...args) {
        window.__takkenPracticalAnswerCorrections.push(args);
        return window.__takkenOriginalPracticalScrollBy.apply(this, args);
      };
      Element.prototype.scrollIntoView = function (...args) {
        window.__takkenPracticalAnswerReveals.push(args);
        return window.__takkenOriginalPracticalReveal.apply(this, args);
      };
      const rect = document.querySelectorAll(".practical-drill-choice")[answerIndex].getBoundingClientRect();
      return { scrollY: window.scrollY, top: rect.top, bottom: rect.bottom, viewport: innerHeight };
    }, commandQuestion.answer);
    const commandChoiceBox = await commandChoice.boundingBox();
    assert.ok(commandChoiceBox, "practical answer must have a visible click box");
    await page.mouse.click(commandChoiceBox.x + commandChoiceBox.width / 2, commandChoiceBox.y + commandChoiceBox.height / 2);
    await page.locator("#practicalDrillFeedback").waitFor({ state: "visible" });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const practicalAnswerAfter = await page.evaluate((answerIndex) => {
      const rect = document.querySelectorAll(".practical-drill-choice")[answerIndex].getBoundingClientRect();
      const result = {
        scrollY: window.scrollY,
        top: rect.top, bottom: rect.bottom, viewport: innerHeight,
        calls: [...(window.__takkenPracticalAnswerScrollCalls || [])],
        corrections: [...window.__takkenPracticalAnswerCorrections],
        reveals: [...window.__takkenPracticalAnswerReveals],
        activeId: document.activeElement?.id || ""
      };
      window.scrollTo = window.__takkenOriginalPracticalScrollTo;
      window.scrollBy = window.__takkenOriginalPracticalScrollBy;
      Element.prototype.scrollIntoView = window.__takkenOriginalPracticalReveal;
      delete window.__takkenOriginalPracticalScrollTo;
      delete window.__takkenPracticalAnswerScrollCalls;
      delete window.__takkenOriginalPracticalScrollBy;
      delete window.__takkenOriginalPracticalReveal;
      delete window.__takkenPracticalAnswerCorrections;
      delete window.__takkenPracticalAnswerReveals;
      return result;
    }, commandQuestion.answer);
    assert.equal(practicalAnswerAfter.activeId, "practicalDrillFeedback");
    assert.deepEqual(practicalAnswerAfter.calls, [], `practical answer must not force window.scrollTo: ${JSON.stringify(practicalAnswerAfter)}`);
    assert.deepEqual(practicalAnswerAfter.reveals, [], "practical answer must not reveal feedback by scrolling");
    assert.ok(practicalAnswerAfter.corrections.length <= 2, "practical viewport correction must be bounded to two frames");
    assert.ok(practicalAnswerAfter.corrections.every(([x, y]) => x === 0 && Number.isFinite(y)), "practical correction must remain vertical and finite");
    assert.equal(await page.locator("#practicalDrillVerdict").getAttribute("role"), "status");
    assert.equal(await page.locator("#practicalDrillVerdict").getAttribute("aria-live"), "polite");
    assert.ok(
      Math.abs(practicalAnswerAfter.top - practicalAnswerBefore.top) <= 2 &&
        practicalAnswerAfter.top >= -1 && practicalAnswerAfter.bottom <= practicalAnswerAfter.viewport + 1,
      `practical answer must preserve the selected-choice viewport: ${JSON.stringify({ practicalAnswerBefore, practicalAnswerAfter })}`
    );
    await page.reload({ waitUntil: "networkidle" });
    await waitForApp(page);
    commandSaved = await readSavedState(page);
    assert.equal(commandSaved.attempts, 0, "a practical answer must not rewrite the core quiz counter");
    assert.equal(commandSaved.practicalDrill.attempts, 1);
    assert.equal(commandSaved.practicalDrill.correctAttempts, 1);
    assert.equal(Object.keys(commandSaved.practicalDrill.history || {}).length, 1);
    assert.equal(commandSaved.practicalDrill.currentAttempt?.id, commandQuestion.id, "reload must retain the single current attempt without duplicating it");
    const hardSavedSnapshot = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((candidate) =>
        candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
        !candidate.includes("backup") && !candidate.includes("-before-") &&
        !candidate.includes("previous") && !candidate.includes("corrupt") &&
        !candidate.endsWith("event-outbox"));
      return { key, value: localStorage.getItem(key) };
    });
    const missingHardPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await missingHardPage.addInitScript(({ key, value }) => localStorage.setItem(key, value), hardSavedSnapshot);
    await missingHardPage.route(/business-hard-bank\.js/, (route) => route.abort());
    await missingHardPage.goto(page.url(), { waitUntil: "networkidle" });
    await missingHardPage.locator("#bankLoadRecovery").waitFor({ state: "visible" });
    await assert.rejects(() => waitForApp(missingHardPage), /business knock app initialization failed/, "readiness must report bank recovery instead of timing out on a hidden drawer");
    assert.equal(await missingHardPage.locator(".app-root").isVisible(), false, "a missing bank must stop the entire uninitialized study UI");
    assert.equal(await missingHardPage.evaluate(key => localStorage.getItem(key), hardSavedSnapshot.key), hardSavedSnapshot.value, "missing hard bank must preserve the complete raw save, not only the queue");
    const missingHardSaved = await readSavedState(missingHardPage);
    assert.deepEqual(missingHardSaved.practicalDrill.queue, commandSaved.practicalDrill.queue, "missing hard asset must retain the exact saved queue");
    assert.deepEqual(missingHardSaved.practicalDrill.currentAttempt, commandSaved.practicalDrill.currentAttempt, "missing hard asset must preserve the saved selected answer");
    assert.deepEqual(missingHardSaved.practicalDrill.history, commandSaved.practicalDrill.history, "missing hard asset must preserve hard answer history");
    assert.match(await missingHardPage.locator("#bankLoadDetail").textContent(), /業法の高難度/);
    assert.equal(await missingHardPage.locator(".practical-drill-choice").count(), 0, "missing hard asset must not substitute easy questions");
    assert.equal(await missingHardPage.locator("#businessKnockStart").isVisible(), false, "a fresh hard start must not be available when its asset is missing");
    assert.equal(await missingHardPage.locator("#businessKnockFreshStart").isVisible(), false, "direct fresh CTA must also be unavailable when its asset is missing");
    await missingHardPage.unroute(/business-hard-bank\.js/);
    await Promise.all([missingHardPage.waitForNavigation({ waitUntil: "networkidle" }), missingHardPage.locator("#bankLoadRetry").click()]);
    await waitForApp(missingHardPage);
    const recoveredHardSaved = await readSavedState(missingHardPage);
    assert.deepEqual(recoveredHardSaved.practicalDrill, commandSaved.practicalDrill, "recovering the hard bank must restore the complete drill, selected answer, history and position");
    await cancelKnock(missingHardPage);
    const explicitBasicFallback = await startKnock(missingHardPage, { mode: "untouched", size: 10 });
    assert.equal(explicitBasicFallback.practicalDrill.sessionIds.every(id => id.startsWith("bf-business-")), true, "only an explicit basic choice may enter the intact legacy bank");
    await missingHardPage.close();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (payload) => { window.__takkenKnockShare = payload; }
      });
    });
    await page.locator(".public-mode-note > summary").click();
    await page.locator("#saveShareButton").click();
    await page.waitForFunction(() => Boolean(window.__takkenKnockShare?.text));
    const knockShare = await page.evaluate(async () => {
      const token = new URLSearchParams(new URL(window.__takkenKnockShare.url).hash.slice(1)).get("savegz");
      const savePackage = await window.TAKKEN_SAVE_TRANSFER.decodeCompressedPackage(token);
      return {
        text: window.__takkenKnockShare.text,
        status: document.querySelector("#saveTransferStatus")?.textContent || "",
        attempts: savePackage.state.practicalDrill.attempts,
        correct: savePackage.state.practicalDrill.correctAttempts,
        history: Object.keys(savePackage.state.practicalDrill.history || {}).length
      };
    });
    assert.match(knockShare.text, /実践ノック1問接触・1解答・正解1/);
    assert.match(knockShare.status, /実践ノック1問接触・1解答・正解1/);
    assert.deepEqual(
      { attempts: knockShare.attempts, correct: knockShare.correct, history: knockShare.history },
      { attempts: 1, correct: 1, history: 1 }
    );
    await page.locator("#practicalDrillCancelButton").click();
    await page.locator("#practicalDrillSession").waitFor({ state: "hidden" });
    const paused = await readSavedState(page);
    assert.equal(paused.practicalDrill.stage, "active", "pause must keep the active session");
    assert.equal(paused.practicalDrill.position, 0, "pause must keep the current position");
    assert.equal(paused.practicalDrill.currentAttempt.selected, commandQuestion.answer, "pause must keep the answered feedback state");
    await page.locator("#todayCommandStartButton").click();
    await page.locator("#practicalDrillSession").waitFor({ state: "visible" });
    await page.waitForFunction(() => document.activeElement?.id === "practicalDrillFeedback");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "practicalDrillFeedback", "resume must focus the saved feedback");

    // A failed persistent write must keep both the visible session and the
    // previously persisted active set instead of announcing a false discard.
    await page.evaluate(() => {
      window.__takkenOriginalStorageSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => {
        throw new DOMException("storage unavailable", "QuotaExceededError");
      };
    });
    const failedDiscardAccepted = new Promise((resolve, reject) => {
      page.once("dialog", (dialog) => dialog.accept().then(resolve, reject));
    });
    await page.locator("#practicalDrillDiscardButton").click();
    await failedDiscardAccepted;
    await page.evaluate(() => {
      Storage.prototype.setItem = window.__takkenOriginalStorageSetItem;
      delete window.__takkenOriginalStorageSetItem;
    });
    assert.equal(await page.locator("#practicalDrillSession").isVisible(), true, "failed discard must restore the active panel");
    assert.equal(
      await page.locator("#todayCommandStatus").textContent(),
      "セットを破棄できませんでした。保存管理を確認して再試行してください。"
    );
    const retainedAfterFailedDiscard = await readSavedState(page);
    assert.equal(retainedAfterFailedDiscard.practicalDrill.stage, "active", "failed discard must retain persisted session state");
    assert.equal(retainedAfterFailedDiscard.practicalDrill.currentAttempt?.id, commandQuestion.id);
    await cancelKnock(page);

    // The visible remaining label must start exactly that many new questions,
    // not silently restore the default 20-question selector value.
    await resetKnockState(page);
    const todayAnsweredId = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((candidate) =>
        candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
        !candidate.includes("backup") && !candidate.includes("-before-") &&
        !candidate.includes("previous") && !candidate.includes("corrupt") &&
        !candidate.endsWith("event-outbox")
      );
      const saved = JSON.parse(localStorage.getItem(key));
      const id = window.TAKKEN_BUSINESS_HARD_BANK.QUESTIONS[0].id;
      saved.practicalDrill.knockPreset = { difficulty: "basic", mode: "unit", size: 100, unitId: "business-book-01", lastPresentationOffset: null };
      saved.practicalDrill.history[id] = {
        attempts: 1,
        correct: 0,
        wrong: 1,
        lastConfidence: "wrong",
        lastAnsweredAt: "2026-08-24T01:00:00.000Z"
      };
      localStorage.setItem(key, JSON.stringify(saved));
      return id;
    });
    await page.reload({ waitUntil: "networkidle" });
    await waitForApp(page);
    assert.equal(await page.locator("#todayCommandStartButton").textContent(), "残り19問をノック開始");
    await page.locator("#todayCommandStartButton").click();
    const remainingSession = await readSavedState(page);
    assert.equal(remainingSession.practicalDrill.sessionSize, 19, "daily remaining CTA must start only the displayed remainder");
    assert.equal(remainingSession.practicalDrill.sessionIds.length, 19, "daily route must ignore a stale unit/100 preset");
    assert.equal(remainingSession.practicalDrill.sessionIds.every((id) => /^hard(?:54|55)-/.test(id)), true, "daily route must ignore the manual basic preference");
    assert.equal(remainingSession.practicalDrill.sessionIds.includes(todayAnsweredId), false, "today's answered id must not consume one of the visible remaining questions");
    await cancelKnock(page);

    // Moving on from a long explanation must not trigger the old large upward
    // scroll. Prove the minimal edge correction on regular and narrow phones.
    await assertNextQuestionViewport(page, { width: 390, height: 844 });
    await assertNextQuestionViewport(page, { width: 320, height: 700 });
    await assertNextQuestionViewport(page, { width: 390, height: 844 }, "hard");
    await assertNextQuestionViewport(page, { width: 320, height: 700 }, "hard");
    await page.setViewportSize({ width: 390, height: 844 });

    // Hard rounds use their own explanations and diagnostics, and never add
    // their180 IDs to the legacy134 retention gate.
    await resetKnockState(page, {}, "hard");
    await startKnock(page, { mode: "untouched", size: 10, difficulty: "hard" });
    const hardCompleted = await completeTenWithTwoRetries(page);
    assert.equal(hardCompleted.saved.practicalDrill.sessionIds.every((id) => /^hard(?:54|55)-/.test(id)), true);
    assert.equal(hardCompleted.saved.practicalDrill.history[hardCompleted.wrong.id].wrong, 1);
    assert.ok(Object.keys(hardCompleted.saved.practicalDrill.history[hardCompleted.wrong.id].mistakeTags).length > 0, "hard wrong answers must record compatible diagnostic tags");
    assert.equal(await page.locator("#businessTransferGate").textContent(), "0 / 134", "hard practice cannot inflate the134 gate");
    assert.equal(await page.locator("#businessKnockAttempts").textContent(), "12");
    assert.equal(await page.locator("#businessKnockUntouched").textContent(), "170");
    const hardFixtures = await page.evaluate(() => ["hard54", "hard55"].flatMap(generation => ["single", "count", "combination"].map(formatKey => {
      const question = window.TAKKEN_BUSINESS_HARD_BANK.QUESTIONS.find(q => q.formatKey === formatKey && q.id.startsWith(`${generation}-`));
      if (!question) throw new Error(`missing ${generation} ${formatKey} fixture`);
      return { id: question.id, generation, formatKey };
    })));
    for (const fixture of hardFixtures) {
      await forcePracticalQuestion(page, { bankId: "business-fullscore", id: fixture.id });
      const expected = await presentedFixture(page);
      const prompt = page.locator("#practicalDrillPrompt");
      const visiblePrompt = await prompt.textContent();
      assert.equal(visiblePrompt.split(expected.premise).length - 1, 1, `${fixture.formatKey}: shared case premise must occur exactly once before answering`);
      if (fixture.formatKey === "single") {
        assert.equal(await prompt.textContent(), expected.displayModel.intro);
        assert.equal(await page.locator('.practical-drill-choice[data-structured="true"]').count(), 4);
      } else {
        assert.equal(await prompt.getAttribute("data-structured"), "true");
        assert.equal(await prompt.locator(".practical-prompt-item").count(), 4, `${fixture.formatKey}: all4 statements must be visible`);
        assert.deepEqual(await prompt.locator(".practical-prompt-judgment p").allTextContents(), expected.displayModel.items.map(item => item.judgment));
      }
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        await prompt.evaluate(node => node.scrollIntoView({ block: "start" }));
        assert.equal(await horizontalOverflow(page), 0, `${fixture.formatKey}: hard case overflow at ${width}`);
        await page.screenshot({ path: path.join(hardScreenshots, `${fixture.generation}-${fixture.formatKey}-${width}.png`) });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const current = await currentPresented(page);
      await page.locator(".practical-drill-choice").nth(current.answer).click();
      assert.equal(await page.locator(".practical-statement-review-card").count(), 4);
      if (fixture.formatKey !== "single") assert.deepEqual(await page.locator(".practical-statement-review-card header strong").allTextContents(), ["ア", "イ", "ウ", "エ"], "hard aggregate explanation labels must match the displayed statements");
      assert.equal(await horizontalOverflow(page), 0);
    }

    // A genuine pre-v54 active queue has no difficulty field. Adding the new
    // default must not rotate or erase the already selected legacy answer.
    await resetKnockState(page);
    await startKnock(page, { mode: "all-random", size: 20 });
    const oldQuestion = await currentPresented(page);
    await page.locator(".practical-drill-choice").nth(oldQuestion.answer).click();
    await page.locator('[data-practical-confidence="confident"]').click();
    const oldSaved = await readSavedState(page);
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((candidate) =>
        candidate.startsWith("takken-battle-study-clean-v2-hard-review-") &&
        !candidate.includes("backup") && !candidate.includes("-before-") &&
        !candidate.includes("previous") && !candidate.includes("corrupt") &&
        !candidate.endsWith("event-outbox"));
      const saved = JSON.parse(localStorage.getItem(key));
      saved.stateSchemaVersion = 13;
      delete saved.practicalDrill.knockPreset.difficulty;
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await page.reload({ waitUntil: "networkidle" });
    await waitForApp(page);
    const migratedOld = await readSavedState(page);
    assert.equal(migratedOld.stateSchemaVersion, 21, "the answered v53 session must migrate to schema21");
    assert.deepEqual(migratedOld.practicalDrill.queue, oldSaved.practicalDrill.queue);
    assert.deepEqual(migratedOld.practicalDrill.currentAttempt, oldSaved.practicalDrill.currentAttempt);
    assert.deepEqual(migratedOld.practicalDrill.history, oldSaved.practicalDrill.history);
    assert.equal(migratedOld.practicalDrill.knockPreset.difficulty, "hard", "future rounds adopt hard default while the current old round is retained");
    assert.match(await page.locator("#practicalDrillSummary").textContent(), /^基礎変形ノック累計/);
    await cancelKnock(page);

    // A v54/schema14 hard54 set keeps its nonzero position, rotated choices,
    // answered state, history, and exact pre-upgrade backup in schema18.
    await forcePracticalQuestion(page, { bankId: "business-fullscore", id: "hard54-001", presentationKey: "v54-saved-hard54-order" });
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key => /^takken-battle-study-clean-v2-hard-review-/.test(key) && !/backup|-before-|previous|corrupt|event-outbox/.test(key));
      const saved = JSON.parse(localStorage.getItem(key));
      saved.practicalDrill.sessionIds = ["hard54-001", "hard54-002", "hard54-003"];
      saved.practicalDrill.queue = [...saved.practicalDrill.sessionIds];
      saved.practicalDrill.position = 1;
      saved.practicalDrill.sessionSize = 3;
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await page.reload({ waitUntil: "networkidle" });
    const v54Question = await currentPresented(page);
    assert.equal(v54Question.id, "hard54-002");
    await page.locator(".practical-drill-choice").nth(v54Question.answer).click();
    await page.locator('[data-practical-confidence="confident"]').click();
    const v54Saved = await readSavedState(page);
    const v54Raw = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key => /^takken-battle-study-clean-v2-hard-review-/.test(key) && !/backup|-before-|previous|corrupt|event-outbox/.test(key));
      const saved = JSON.parse(localStorage.getItem(key));
      saved.stateSchemaVersion = 14;
      const raw = JSON.stringify(saved);
      localStorage.setItem(key, raw);
      return { key, raw };
    });
    await page.reload({ waitUntil: "networkidle" });
    const migratedV54 = await readSavedState(page);
    assert.equal(migratedV54.stateSchemaVersion, 21);
    assert.deepEqual(migratedV54.practicalDrill, v54Saved.practicalDrill, "schema14 hard54 progress must survive without queue, answer, rotation, or history changes");
    assert.deepEqual(await currentPresented(page), v54Question);
    assert.equal(await page.locator("#practicalDrillFeedback").isVisible(), true);
    assert.equal(await page.evaluate(({ key }) => localStorage.getItem(`${key}-before-upgrade-v14-to-v21`), v54Raw), v54Raw.raw);
    await cancelKnock(page);

    // The direct fresh CTA ignores a basic/weak preset and completed daily20:
    // all old60 are already answered today, so all20 must come from new120.
    const freshFixtures = await page.evaluate(() => {
      const questions = window.TAKKEN_BUSINESS_HARD_BANK.QUESTIONS;
      const entry = { attempts: 1, correct: 0, wrong: 1, uncertain: 0, lastCorrect: false, lastConfidence: "wrong", lastAnsweredAt: "2026-08-24T01:00:00.000Z" };
      return {
        allIds: questions.map(q => q.id),
        oldHistory: Object.fromEntries(questions.filter(q => q.id.startsWith("hard54-")).map(q => [q.id, { ...entry }])),
        almostHistory: Object.fromEntries(questions.slice(0, -7).map(q => [q.id, { ...entry }])),
        allHistory: Object.fromEntries(questions.map(q => [q.id, { ...entry }]))
      };
    });
    assert.equal(freshFixtures.allIds.length, 180);
    assert.equal(Object.keys(freshFixtures.oldHistory).length, 60);
    await resetKnockState(page, freshFixtures.oldHistory, "hard");
    assert.match(await page.locator("#businessKnockFreshStatus").textContent(), /未接触は残り120問/);
    assert.equal(await page.locator("#businessKnockUntouched").textContent(), "120");
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.locator("#businessKnockPanel").evaluate(node => node.scrollIntoView({ block: "start" }));
      assert.equal(await horizontalOverflow(page), 0);
      await page.screenshot({ path: path.join(hardScreenshots, `fresh-cta-${width}.png`) });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await setKnockPreset(page, { mode: "weak-due", size: 100 });
    await setKnockPreset(page, { difficulty: "hard", mode: "weak-due", size: 100 });
    await page.locator("#businessKnockFreshStart").click();
    const fresh20 = await readSavedState(page);
    assert.equal(fresh20.practicalDrill.sessionSize, 20, "fresh CTA is not capped by the already-completed daily remainder");
    assert.equal(fresh20.practicalDrill.sessionIds.length, 20);
    assert.equal(new Set(fresh20.practicalDrill.sessionIds).size, 20);
    assert.equal(fresh20.practicalDrill.sessionIds.every(id => /^hard55-/.test(id)), true);
    assert.equal(fresh20.practicalDrill.knockPreset.mode, "untouched");
    assert.equal(fresh20.practicalDrill.knockPreset.difficulty, "hard");
    assert.equal(fresh20.practicalDrill.knockPreference.mode, "weak-due");
    assert.equal(fresh20.practicalDrill.knockPreference.size, 100);
    assert.equal(await page.locator("#businessKnockMode").inputValue(), "weak-due");
    assert.equal(await page.locator("#businessKnockSize").inputValue(), "100");
    assert.equal(await page.locator("#businessKnockUntouched").textContent(), "120");
    const freshQuestion = await currentPresented(page);
    await page.locator(".practical-drill-choice").nth(freshQuestion.answer).click();
    await page.locator('[data-practical-confidence="confident"]').click();
    const freshAnswered = await readSavedState(page);
    await page.locator("#practicalDrillCancelButton").click();
    await page.locator("#businessKnockFreshStart").click();
    assert.deepEqual((await readSavedState(page)).practicalDrill, freshAnswered.practicalDrill, "fresh CTA must resume an active answered set, not overwrite it");
    assert.equal(await page.locator("#practicalDrillFeedback").isVisible(), true);
    await page.reload({ waitUntil: "networkidle" });
    assert.deepEqual((await readSavedState(page)).practicalDrill, freshAnswered.practicalDrill, "hard55 queue and answered state must survive reload");
    const freshSavedSnapshot = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key => /^takken-battle-study-clean-v2-hard-review-/.test(key) && !/backup|-before-|previous|corrupt|event-outbox/.test(key));
      return { key, value: localStorage.getItem(key) };
    });
    const missingFreshPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await missingFreshPage.addInitScript(({ key, value }) => localStorage.setItem(key, value), freshSavedSnapshot);
    await missingFreshPage.route(/business-hard-bank\.js/, route => route.abort());
    await missingFreshPage.goto(page.url(), { waitUntil: "networkidle" });
    const missingFresh = await readSavedState(missingFreshPage);
    assert.deepEqual(missingFresh.practicalDrill.queue, freshAnswered.practicalDrill.queue);
    assert.deepEqual(missingFresh.practicalDrill.currentAttempt, freshAnswered.practicalDrill.currentAttempt);
    assert.deepEqual(missingFresh.practicalDrill.history, freshAnswered.practicalDrill.history, "missing hard asset must retain both old60 and new55 answer history");
    assert.equal(await missingFreshPage.locator(".practical-drill-choice").count(), 0);
    await missingFreshPage.close();
    await cancelKnock(page);

    await resetKnockState(page, freshFixtures.almostHistory, "hard");
    assert.equal(await page.locator("#businessKnockFreshStart").textContent(), "新問7問を開始（未接触だけ）");
    assert.match(await page.locator("#businessKnockFreshStatus").textContent(), /未接触は残り7問/);
    await page.locator("#businessKnockFreshStart").click();
    const fresh7 = await readSavedState(page);
    assert.equal(fresh7.practicalDrill.sessionSize, 7);
    assert.deepEqual([...fresh7.practicalDrill.sessionIds].sort(), freshFixtures.allIds.slice(-7).sort(), "the last partial set cannot backfill answered questions");
    await cancelKnock(page);
    await resetKnockState(page, freshFixtures.allHistory, "hard");
    assert.equal(await page.locator("#businessKnockFreshStart").isDisabled(), true);
    assert.equal(await page.locator("#businessKnockFreshStart").textContent(), "未接触の新問はありません");
    assert.match(await page.locator("#businessKnockFreshStatus").textContent(), /180問すべてに接触済み/);
    assert.equal(await page.locator("#businessKnockUntouched").textContent(), "0");
    const exhausted = await readSavedState(page);
    await page.locator("#businessKnockFreshStart").evaluate(button => button.click());
    assert.deepEqual((await readSavedState(page)).practicalDrill, exhausted.practicalDrill, "exhausted fresh CTA must not silently start an answered review set");

    // Fresh, untouched starts must select precisely the requested unique count.
    for (const size of [10, 20, 50, 100]) {
      await resetKnockState(page);
      const saved = await startKnock(page, { mode: "untouched", size });
      assert.equal(saved.practicalDrill.planMode, "knock");
      assert.equal(saved.practicalDrill.sessionSize, size);
      assert.equal(saved.practicalDrill.queue.length, size);
      assert.equal(new Set(saved.practicalDrill.queue).size, size);
      assert.equal(saved.practicalDrill.sessionIds.length, size);
      await cancelKnock(page);
    }

    // A unit plan cannot leak a question from another unit.
    await resetKnockState(page);
    const unitId = await page.locator("#businessArchiveUnit option").nth(3).getAttribute("value");
    const unitSaved = await startKnock(page, { mode: "unit", unitId, size: 100 });
    const unitQueue = await page.evaluate((ids) => ids.map((id) => window.TAKKEN_BUSINESS_FULLSCORE_BANK.QUESTIONS_BY_ID[id].unitId), unitSaved.practicalDrill.queue);
    assert.ok(unitQueue.length > 0);
    assert.ok(unitQueue.every((value) => value === unitId), `unit leak: ${JSON.stringify(unitQueue)}`);
    await cancelKnock(page);

    // Weak/due must place a true retry before a due item.
    const fixture = await page.evaluate(() => {
      const [retry, due] = window.TAKKEN_BUSINESS_FULLSCORE_BANK.QUESTIONS;
      const now = new Date();
      const twoDaysAgo = new Date(now); twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
      return {
        retry: retry.id,
        due: due.id,
        history: {
          [retry.id]: { attempts: 1, wrong: 1, correct: 0, uncertain: 0, lastConfidence: "wrong", lastAnsweredAt: now.toISOString(), reviewLevel: 0, masteryDueKey: "", confidentDayKeys: [] },
          [due.id]: { attempts: 1, wrong: 0, correct: 1, uncertain: 0, lastConfidence: "confident", lastAnsweredAt: twoDaysAgo.toISOString(), reviewLevel: 1, masteryDueKey: yesterday.toISOString().slice(0, 10), confidentDayKeys: [twoDaysAgo.toISOString().slice(0, 10)] }
        }
      };
    });
    await resetKnockState(page, fixture.history);
    const weakDue = await startKnock(page, { mode: "weak-due", size: 10 });
    assert.deepEqual(weakDue.practicalDrill.queue.slice(0, 2), [fixture.retry, fixture.due]);
    await cancelKnock(page);

    // Random 100 is still a complete, duplicate-free sampled set.
    await resetKnockState(page);
    const random100 = await startKnock(page, { mode: "all-random", size: 100 });
    assert.equal(random100.practicalDrill.queue.length, 100);
    assert.equal(new Set(random100.practicalDrill.queue).size, 100);
    const plannedRandom100 = await page.evaluate(({ presentationKey }) => {
      const match = String(presentationKey || "").match(/:knock:(.+):[a-d]$/);
      if (!match) return [];
      return [...window.TAKKEN_BUSINESS_KNOCK.plan({
        questions: window.TAKKEN_BUSINESS_FULLSCORE_BANK.QUESTIONS,
        history: {},
        mode: "all-random",
        size: 100,
        now: new Date(),
        seed: match[1]
      }).ids];
    }, { presentationKey: random100.practicalDrill.presentationKey });
    assert.deepEqual(random100.practicalDrill.queue, plannedRandom100, "the runner must preserve the planner's seeded random order");
    const stableSession = {
      queue: [...random100.practicalDrill.queue],
      key: random100.practicalDrill.presentationKey,
      position: random100.practicalDrill.position,
      attempt: random100.practicalDrill.currentAttempt,
      question: await currentPresented(page),
      choices: await page.locator(".practical-drill-choice").allTextContents()
    };
    // Clicking the launcher while active must resume instead of replacing the session.
    await page.locator("#businessArchiveKnockStart").click();
    let saved = await readSavedState(page);
    assert.deepEqual(saved.practicalDrill.queue, stableSession.queue);
    assert.equal(saved.practicalDrill.presentationKey, stableSession.key);
    await page.reload({ waitUntil: "networkidle" });
    await waitForApp(page);
    saved = await readSavedState(page);
    assert.deepEqual(saved.practicalDrill.queue, stableSession.queue);
    assert.equal(saved.practicalDrill.presentationKey, stableSession.key);
    assert.equal(saved.practicalDrill.position, stableSession.position);
    assert.deepEqual(await page.locator(".practical-drill-choice").allTextContents(), stableSession.choices);
    assert.deepEqual(await currentPresented(page), stableSession.question);
    await cancelKnock(page);

    // Complete a normal set. Correct same-day repetitions begin (but do not leap)
    // the spaced-repetition chain; wrong/uncertain cases are separately exercised below.
    await resetKnockState(page);
    const firstCycle = await startKnock(page, { mode: "untouched", size: 10 });
    const firstCycleKey = firstCycle.practicalDrill.presentationKey;
    for (let index = 0; index < 10; index += 1) await answerAndAdvance(page, "confident");
    await page.locator("#practicalDrillComplete").waitFor({ state: "visible" });
    saved = await readSavedState(page);
    assert.equal(saved.practicalDrill.stage, "complete");
    firstCycle.practicalDrill.sessionIds.forEach((id) => {
      assert.equal(saved.practicalDrill.history[id].reviewLevel, 1, "same-day correct answers must only establish level 1");
      assert.equal(saved.practicalDrill.history[id].confidentDayKeys.length, 1);
    });
    await page.locator("#practicalDrillRestartButton").click();
    await page.locator("#practicalDrillSession").waitFor({ state: "visible" });
    const secondCycle = await readSavedState(page);
    assert.equal(secondCycle.practicalDrill.planMode, "knock");
    assert.notEqual(secondCycle.practicalDrill.presentationKey, firstCycleKey);
    const choiceOrderChanged = await page.evaluate(({ firstKey, secondKey }) => window.TAKKEN_BUSINESS_FULLSCORE_BANK.QUESTIONS.some((question) => {
      const a = window.TAKKEN_BUSINESS_FULLSCORE_BANK.presentQuestion(question, firstKey).choices.join("|");
      const b = window.TAKKEN_BUSINESS_FULLSCORE_BANK.presentQuestion(question, secondKey).choices.join("|");
      return a !== b;
    }), { firstKey: firstCycleKey, secondKey: secondCycle.practicalDrill.presentationKey });
    assert.equal(choiceOrderChanged, true, "a new knock cycle must rotate at least one question's choices");
    await cancelKnock(page);

    // Both an outright miss and an uncertain correct answer repeat before completing,
    // then return to a single same-day mastery level rather than inflating it.
    await resetKnockState(page);
    await startKnock(page, { mode: "all-random", size: 10 });
    const retries = await completeTenWithTwoRetries(page);
    saved = retries.saved;
    assert.equal(saved.practicalDrill.history[retries.wrong.id].wrong, 1);
    assert.equal(saved.practicalDrill.history[retries.uncertain.id].uncertain, 1);
    assert.equal(saved.practicalDrill.history[retries.wrong.id].lastConfidence, "confident");
    assert.equal(saved.practicalDrill.history[retries.uncertain.id].lastConfidence, "confident");
    assert.equal(saved.practicalDrill.history[retries.wrong.id].reviewLevel, 1);
    assert.equal(saved.practicalDrill.history[retries.uncertain.id].reviewLevel, 1);
    assert.equal(saved.practicalDrill.retryIds.length, 0);
    const persistedPreset = { ...saved.practicalDrill.knockPreset };
    await page.locator("#practicalDrillChangeButton").click();
    saved = await readSavedState(page);
    assert.equal(saved.practicalDrill.stage, "idle");
    assert.deepEqual(saved.practicalDrill.knockPreset, persistedPreset, "cancel/settings must preserve the next knock preset");
    await page.reload({ waitUntil: "networkidle" });
    await waitForApp(page);
    saved = await readSavedState(page);
    assert.deepEqual(saved.practicalDrill.knockPreset, persistedPreset);

    // Long source-backed questions must expose the premise and judgment as
    // separate, scannable blocks.  Exercise each non-single format directly
    // instead of waiting for the planner's random order.
    const structuredFixtures = await page.evaluate(() => ["combination", "count", "case"].map((formatKey) => {
      const question = window.TAKKEN_BUSINESS_FULLSCORE_BANK.QUESTIONS.find((item) => item.formatKey === formatKey);
      if (!question) throw new Error(`missing ${formatKey} structured fixture`);
      return { formatKey, id: question.id };
    }));
    for (const fixture of structuredFixtures) {
      await forcePracticalQuestion(page, { bankId: "business-fullscore", id: fixture.id });
      const expected = await presentedFixture(page);
      const prompt = page.locator("#practicalDrillPrompt");
      const premiseUses = new Map();
      expected.displayModel.items.forEach((block, blockIndex) => {
        new Set(block.premises).forEach((text) => {
          if (!premiseUses.has(text)) premiseUses.set(text, []);
          premiseUses.get(text).push(blockIndex);
        });
      });
      const expectedSharedItems = [...premiseUses.entries()]
        .filter(([, blockIndexes]) => blockIndexes.length > 1)
        .map(([text, blockIndexes], index) => ({
          id: `practicalSharedPremise${index + 1}`,
          text,
          blockIndexes
        }));
      const sharedItemTexts = new Set(expectedSharedItems.map((group) => group.text));
      const expectedItemBlocks = expected.displayModel.items.map((item, blockIndex) => ({
        label: item.label,
        premises: item.premises.filter((text) => !sharedItemTexts.has(text)),
        judgment: item.judgment,
        describedBy: expectedSharedItems
          .filter((group) => group.blockIndexes.includes(blockIndex))
          .map((group) => group.id)
          .join(" ") || null
      }));
      assert.equal(await prompt.getAttribute("data-structured"), "true", `${fixture.formatKey} prompt must be structured`);
      assert.equal(await prompt.locator(".practical-prompt-intro").textContent(), expected.displayModel.intro);
      assert.equal(await prompt.locator(".practical-prompt-item").count(), expected.displayModel.items.length);
      assert.equal(
        await prompt.locator(".practical-prompt-premise").count(),
        expectedItemBlocks.filter((item) => item.premises.length).length
      );
      assert.equal(await prompt.locator(".practical-prompt-judgment").count(), expected.displayModel.items.length);
      assert.deepEqual(await prompt.locator(".practical-prompt-shared-row").evaluateAll((rows) => rows.map((row) => ({
        id: row.id,
        targets: row.querySelector(".practical-prompt-shared-targets")?.textContent,
        text: row.querySelector(".practical-prompt-shared-text")?.textContent
      }))), expectedSharedItems.map((group) => ({
        id: group.id,
        targets: `記述 ${group.blockIndexes.map((index) => expected.displayModel.items[index].label).join("・")}`,
        text: group.text
      })), `${fixture.formatKey} repeated premises must render once above their statements`);
      assert.doesNotMatch(await prompt.textContent(), /【(?:前提|判断)】/, `${fixture.formatKey} must not leave raw premise markers in the learner UI`);
      const actualBlocks = await prompt.locator(".practical-prompt-item").evaluateAll((items) => items.map((item) => ({
        label: item.querySelector(".practical-prompt-marker")?.textContent,
        premises: [...item.querySelectorAll(".practical-prompt-premise li")].map((node) => node.textContent),
        judgment: item.querySelector(".practical-prompt-judgment p")?.textContent,
        describedBy: item.getAttribute("aria-describedby")
      })));
      assert.deepEqual(actualBlocks, expectedItemBlocks, `${fixture.formatKey} source judgments and premises must survive rendering`);
    }

    // A single-statement question keeps its short intro. Repeated premises are
    // lifted above the alternatives once, while the judgments keep rotating
    // with the corresponding source-backed choices.
    const singleFixture = await page.evaluate(() => {
      const question = window.TAKKEN_BUSINESS_FULLSCORE_BANK.QUESTIONS.find((item) => item.formatKey === "single");
      if (!question) throw new Error("missing single structured fixture");
      return { id: question.id };
    });
    await forcePracticalQuestion(page, { bankId: "business-fullscore", id: singleFixture.id });
    const singleExpected = await presentedFixture(page);
    const singlePrompt = page.locator("#practicalDrillPrompt");
    const premiseUses = new Map();
    singleExpected.displayModel.choiceBlocks.forEach((block, choiceIndex) => {
      new Set(block.premises).forEach((text) => {
        if (!premiseUses.has(text)) premiseUses.set(text, []);
        premiseUses.get(text).push(choiceIndex);
      });
    });
    const expectedShared = [...premiseUses.entries()]
      .filter(([, choiceIndexes]) => choiceIndexes.length > 1)
      .map(([text, choiceIndexes], index) => ({
        id: `practicalSharedPremise${index + 1}`,
        text,
        choiceIndexes
      }));
    const sharedTexts = new Set(expectedShared.map((group) => group.text));
    assert.ok(expectedShared.length > 0, "single fixture must exercise repeated-premise compaction");
    assert.equal(await singlePrompt.getAttribute("data-structured"), "true", "single prompt with repeated premises must be structured");
    assert.equal(await singlePrompt.locator(".practical-prompt-intro").textContent(), singleExpected.displayModel.intro, "single question intro must remain visible verbatim");
    assert.deepEqual(await singlePrompt.locator(".practical-prompt-shared-row").evaluateAll((rows) => rows.map((row) => ({
      id: row.id,
      targets: row.querySelector(".practical-prompt-shared-targets")?.textContent,
      text: row.querySelector(".practical-prompt-shared-text")?.textContent
    }))), expectedShared.map((group) => ({
      id: group.id,
      targets: `選択肢 ${group.choiceIndexes.map((index) => index + 1).join("・")}`,
      text: group.text
    })), "repeated premises must render once with the correct choice numbers");
    const singleChoices = page.locator(".practical-drill-choice");
    const singleChoiceOptions = page.locator(".practical-choice-option");
    assert.equal(await singleChoices.count(), 4);
    assert.equal(
      await singleChoiceOptions.count(),
      singleExpected.displayModel.choiceBlocks.filter((block) => block.premises.some((text) => !sharedTexts.has(text))).length,
      "only structured choices with a unique premise need a noninteractive option wrapper"
    );
    assert.deepEqual(await singleChoices.evaluateAll((buttons) => buttons.map((button, index) => {
      const option = button.closest(".practical-choice-option");
      const premise = option?.querySelector(".practical-choice-premise");
      return {
        structured: button?.getAttribute("data-structured") || null,
        aria: button?.getAttribute("aria-label") || null,
        describedBy: button?.getAttribute("aria-describedby") || null,
        premiseId: premise?.id || null,
        premiseLabel: premise?.querySelector(".practical-choice-label")?.textContent || null,
        premise: premise?.querySelector(".practical-choice-premise-text")?.textContent || null,
        judgment: button?.querySelector(".practical-choice-judgment")?.textContent || "",
        index
      };
    })), singleExpected.choices.map((_choice, index) => {
      const ownPremise = singleExpected.displayModel.choiceBlocks[index].premises
        .filter((text) => !sharedTexts.has(text)).join("／") || null;
      const sharedIds = expectedShared.filter((group) => group.choiceIndexes.includes(index)).map((group) => group.id);
      const premiseId = ownPremise ? `practicalChoicePremise${index + 1}` : null;
      return {
        structured: "true",
        aria: null,
        describedBy: [...sharedIds, ...(premiseId ? [premiseId] : [])].join(" ") || null,
        premiseId,
        premiseLabel: ownPremise ? `選択肢 ${index + 1} の前提` : null,
        premise: ownPremise,
        judgment: singleExpected.displayModel.choiceBlocks[index].judgment,
        index
      };
    }), "single choices must preserve their presented order and keep each unique premise outside its answer button");

    assert.equal(await horizontalOverflow(page), 0, "390px structured question must not horizontally overflow");
    const structuredMetrics390 = await singleChoices.evaluateAll((buttons) => buttons.map((button) => {
      const option = button.closest(".practical-choice-option");
      return {
      height: Math.round(button.getBoundingClientRect().height || 0),
      premiseFont: option?.querySelector(".practical-choice-premise")
        ? Number.parseFloat(getComputedStyle(option.querySelector(".practical-choice-premise")).fontSize)
        : null,
      judgmentFont: Number.parseFloat(getComputedStyle(button.querySelector(".practical-choice-judgment")).fontSize)
      };
    }));
    assert.ok(structuredMetrics390.every((item) => item.height >= 44 && (item.premiseFont === null || item.premiseFont >= 13) && item.judgmentFont >= 15), `390px structured choice metrics too small: ${JSON.stringify(structuredMetrics390)}`);

    await page.setViewportSize({ width: 320, height: 700 });
    await page.locator("#practicalDrillSession").scrollIntoViewIfNeeded();
    assert.equal(await horizontalOverflow(page), 0, "320px structured question must not horizontally overflow");
    const structuredMetrics320 = await singleChoices.evaluateAll((buttons) => buttons.map((button) => {
      const option = button.closest(".practical-choice-option");
      return {
      height: Math.round(button.getBoundingClientRect().height || 0),
      premiseFont: option?.querySelector(".practical-choice-premise")
        ? Number.parseFloat(getComputedStyle(option.querySelector(".practical-choice-premise")).fontSize)
        : null,
      judgmentFont: Number.parseFloat(getComputedStyle(button.querySelector(".practical-choice-judgment")).fontSize)
      };
    }));
    assert.ok(structuredMetrics320.every((item) => item.height >= 44 && (item.premiseFont === null || item.premiseFont >= 13) && item.judgmentFont >= 15), `320px structured choice metrics too small: ${JSON.stringify(structuredMetrics320)}`);

    // Existing non-fullscore questions do not have a display model.  They must
    // stay legible through the raw-text fallback rather than disappear.
    const legacyFixture = await page.evaluate(() => {
      const question = window.TAKKEN_PRACTICAL_VARIATIONS.QUESTIONS.find((item) => !item.displayModel);
      if (!question) throw new Error("missing legacy fallback fixture");
      return { id: question.id };
    });
    await forcePracticalQuestion(page, { bankId: "legacy-practical", id: legacyFixture.id });
    const legacyExpected = await presentedFixture(page);
    const legacyPrompt = page.locator("#practicalDrillPrompt");
    assert.equal(await legacyPrompt.getAttribute("data-structured"), null, "legacy prompt must take the raw fallback path");
    assert.equal(await legacyPrompt.textContent(), legacyExpected.text, "legacy prompt text must remain complete");
    assert.deepEqual(await page.locator(".practical-drill-choice").allTextContents(), legacyExpected.choices.map((choice, index) => `${index + 1}. ${choice}`));
    assert.ok((await page.locator(".practical-drill-choice").evaluateAll((buttons) => buttons.every((button) => !button.hasAttribute("data-structured")))), "legacy choices must not pretend to be structured blocks");
    assert.equal(await horizontalOverflow(page), 0, "320px legacy fallback must not horizontally overflow");

    // Restore the launcher state before checking its compact controls.
    await resetKnockState(page);
    await page.locator("#businessLegacyDrawer").scrollIntoViewIfNeeded();
    assert.equal(await horizontalOverflow(page), 0);
    const compactHeights = await page.locator("#businessLegacyDrawer button, #businessLegacyDrawer select").evaluateAll((nodes) => nodes
      .filter((node) => !node.closest("[hidden]") && node.getBoundingClientRect().height > 0)
      .map((node) => Math.round(node.getBoundingClientRect().height)));
    assert.ok(compactHeights.every((height) => height >= 44), `320px touch target under 44px: ${compactHeights.join(", ")}`);

    // The dojo is additive: a missing planner asset must disable only the dojo,
    // while the existing 134-question mastery route remains usable.
    const fallbackPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await fallbackPage.route(/business-knock\.js/, (route) => route.abort());
    await fallbackPage.goto(reviewUrl(local.baseUrl), { waitUntil: "networkidle", timeout: 20000 });
    await fallbackPage.waitForFunction(() => document.querySelectorAll("#businessMasteryGrid article").length === 11);
    assert.equal(await fallbackPage.locator("#businessMasteryFull").isDisabled(), false, "core 134-question route must survive a missing knock planner");
    assert.equal(await fallbackPage.locator("#businessKnockStart").isDisabled(), true, "only the knock launcher must fail closed");
    await fallbackPage.close();

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ status: "ok", initialPwaReadyBeforeReload: true, workerEnabledStartupCovered: true, routedUiWorkersBlocked: true, bankRecoveryReported: true, sequentialTopCommand: true, explicitProgressLabels: true, knockOnlyTransferSummary: true, hardDaily20: true, hardSeparate180Stats: true, freshOnly20: true, freshPartial7: true, freshExhaustionNoFallback: true, freshActiveResumePreserved: true, hard54Schema14Migration: true, hard55AnsweredReload: true, hardMissingAssetSavePreserved: true, hardLegacyAnsweredMigration: true, hardFormats: ["single", "count", "combination"], hardCaseWidths: [320, 390, 1440], hardScreenshots, nextQuestionKeepsViewport: true, plannerSizes: [10, 20, 50, 100], unitFiltered: true, weakDuePrioritized: true, random100Unique: true, randomOrderPreserved: true, reloadPreserved: true, retryLoop: true, retryAnswerPositionsRotated: true, sameDayLevelCapped: true, structuredPromptFormats: ["combination", "count", "case"], singleChoiceBlocks: 4, legacyRawFallback: true, coreFallbackWithoutKnock: true, overflow390: 0, overflow320: 0, errors: 0 }));
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      url: location.href, readyState: document.readyState,
      rootHidden: document.querySelector('.app-root')?.hidden, controlled: Boolean(navigator.serviceWorker?.controller),
      recovery: document.querySelector('#bankLoadDetail')?.textContent || null,
      drawer: document.querySelector('#businessLegacyDrawer')?.outerHTML.slice(0, 500),
      units: document.querySelectorAll('#businessKnockUnit option').length,
      banks: Object.fromEntries(Object.entries(window).filter(([key]) => key.startsWith('TAKKEN_')).map(([key, value]) => [key, {
        questions: value?.QUESTIONS?.length, items: Array.isArray(value) ? value.length : undefined,
        version: value?.VERSION
      }]))
    })).catch(cause => ({ captureError: String(cause) }));
    diagnostic.errors = errors;
    diagnostic.failedRequests = failedRequests;
    console.error('BUSINESS_KNOCK_FAILURE_DIAGNOSTIC ' + JSON.stringify(diagnostic));
    fs.writeFileSync(path.join(hardScreenshots, 'failure.json'), JSON.stringify(diagnostic, null, 2));
    await page.screenshot({ path: path.join(hardScreenshots, 'failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally {
    local.releaseWorker();
    await browser.close();
    await local.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
