"use strict";

// 解答の手触り（feel.js）の純粋ロジックと、模試で正誤を伏せる契約を確認する。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const feel = require("./feel.js");

assert.equal(feel.comboSemitones(1), 0, "first correct answer starts at the root note");
assert.equal(feel.comboSemitones(3), 4, "combo climbs the major scale");
assert.equal(feel.comboSemitones(8), 12, "eighth combo reaches the octave");
assert.equal(feel.comboSemitones(30), 12, "pitch stays capped at one octave");

assert.deepEqual(feel.streakFromDays(["2026-12-19", "2026-12-20", "2026-12-21"], "2026-12-21"), { count: 3, activeToday: true });
assert.deepEqual(feel.streakFromDays(["2026-12-19", "2026-12-20"], "2026-12-21"), { count: 2, activeToday: false },
  "yesterday's streak stays alive until today ends");
assert.deepEqual(feel.streakFromDays(["2026-12-18", "2026-12-20", "2026-12-21"], "2026-12-21"), { count: 2, activeToday: true });
assert.deepEqual(feel.streakFromDays(["2026-12-28", "2026-12-31", "2027-01-01"], "2027-01-01"), { count: 2, activeToday: true },
  "streak crosses the year boundary");
assert.deepEqual(feel.streakFromDays(["2026-12-19"], "2026-12-21"), { count: 0, activeToday: false });
assert.deepEqual(feel.streakFromDays(["bad"], "nope"), { count: 0, activeToday: false });

assert.equal(feel.shouldShowResult({ sessionAnswers: 10 }), true);
assert.equal(feel.shouldShowResult({ sessionAnswers: 7 }), false);
assert.equal(feel.shouldShowResult({ sessionAnswers: 3, questComplete: true }), true);
assert.equal(feel.shouldShowResult({ sessionAnswers: 0 }), false);

const normalized = feel.normalizeStore({ muted: true, days: { "2026-12-21": { answers: "3", correct: 2, xp: -5 }, junk: {} }, freezes: 9, frozen: ["2026-12-20", "bad", "2026-12-20"] });
assert.deepEqual(normalized, {
  version: 2, muted: true, days: { "2026-12-21": { answers: 3, correct: 2, xp: 0 } }, streakDays: ["2026-12-21"],
  freezes: 2, frozen: ["2026-12-20"], freezeEarnedDay: "", streakShownDay: ""
}, "store is bounded and old v1 settings still load");
assert.equal(feel.normalizeStore({ version: 1, muted: false, days: {} }).freezes, 0, "v1 store upgrades without freezes");

// Long streaks: per-day stats keep 45 days, but the days that count toward the streak must outlive them.
// Regression: a drill-only day older than 45 days used to drop out and cut a 60-day streak to 54.
const shiftKey = (day, delta) => new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86400000).toISOString().slice(0, 10);
const longToday = "2027-01-03";
const sixtyDays = Array.from({ length: 60 }, (_, index) => shiftKey(longToday, index - 59));
let longStore = feel.normalizeStore(null);
sixtyDays.forEach((day) => {
  longStore = feel.normalizeStore({ ...longStore, days: { ...longStore.days, [day]: { answers: 2, correct: 1, xp: 80 } } });
});
assert.equal(Object.keys(longStore.days).length, 45, "per-day stats stay bounded");
assert.equal(longStore.streakDays.length, 60, "every studied day stays available to the streak");
const adventureWithoutDrillDay = sixtyDays.filter((_, index) => index !== 5);
assert.equal(feel.streakFromDays([...adventureWithoutDrillDay, ...longStore.streakDays], longToday).count, 60,
  "a 60-day streak crossing a month and a year stays unbroken when one old day came from drills only");
const frozenOld = feel.normalizeStore({ frozen: Array.from({ length: 50 }, (_, index) => shiftKey(longToday, -400 + index * 7)) });
assert.equal(frozenOld.frozen.length, 50, "old freeze-protected days are not cut at 45 entries");
const year = Array.from({ length: 400 }, (_, index) => shiftKey(longToday, index - 399));
assert.equal(feel.streakFromDays(feel.normalizeStore({ streakDays: year }).streakDays, longToday).count, 400, "400-day streaks survive");
assert.equal(feel.mergeStores({ streakDays: ["2026-01-01"] }, { streakDays: ["2026-01-02"] }).streakDays.length, 2, "backup merge keeps streak days from both sides");

// Streak freeze: a missed day is covered only when enough freezes remain.
assert.deepEqual(feel.bridgeWithFreezes(["2026-12-19"], [], 1, "2026-12-21"), { bridged: ["2026-12-20"], freezesLeft: 0 });
assert.deepEqual(feel.bridgeWithFreezes(["2026-12-18"], [], 2, "2026-12-21"), { bridged: ["2026-12-19", "2026-12-20"], freezesLeft: 0 });
assert.deepEqual(feel.bridgeWithFreezes(["2026-12-18"], [], 1, "2026-12-21"), { bridged: [], freezesLeft: 1 }, "two missed days need two freezes");
assert.deepEqual(feel.bridgeWithFreezes(["2026-12-20"], [], 2, "2026-12-21"), { bridged: [], freezesLeft: 2 }, "no freeze is used without a gap");
assert.deepEqual(feel.bridgeWithFreezes([], [], 2, "2026-12-21"), { bridged: [], freezesLeft: 2 }, "nothing to protect without an earlier streak");
assert.deepEqual(feel.streakFromDays(["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"], "2026-12-21").count, 4, "frozen days count toward the streak once bridged");

// Backup merge keeps the larger count per day and the union of frozen days; the sound setting stays per device.
const merged = feel.mergeStores(
  { muted: true, days: { "2026-12-20": { answers: 5, correct: 4, xp: 400 } }, freezes: 0, frozen: ["2026-12-10"] },
  { muted: false, days: { "2026-12-20": { answers: 3, correct: 3, xp: 500 }, "2026-12-19": { answers: 2, correct: 1, xp: 80 } }, freezes: 2, frozen: ["2026-12-12"] }
);
assert.equal(merged.muted, true);
assert.deepEqual(merged.days["2026-12-20"], { answers: 5, correct: 4, xp: 500 });
assert.deepEqual(merged.days["2026-12-19"], { answers: 2, correct: 1, xp: 80 });
assert.deepEqual(merged.frozen, ["2026-12-10", "2026-12-12"]);
assert.equal(merged.freezes, 2);
assert.deepEqual(feel.mergeStores({ freezes: 1 }, "junk").freezes, 1, "a malformed backup field changes nothing");
assert.deepEqual(feel.mergeStores({ freezes: 1 }, [1, 2]).freezes, 1);

assert.match(feel.streakMilestone(7), /^1週間連続！/);
assert.equal(feel.streakMilestone(8), "");
assert.match(feel.streakMilestone(100), /^100日連続！/);

assert.equal(feel.comboCall(3), "3問連続正解！");
assert.equal(feel.comboCall(4), "");
assert.equal(feel.comboCall(10), "10問連続正解！");
assert.deepEqual(feel.weekOf("2026-12-21").map((item) => item.day), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"], "2026-12-21 is a Monday");
assert.equal(feel.weekOf("2026-12-27")[0].day, "2026-12-21", "Sunday belongs to the week that started on Monday");
const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`2026-10-${String((i % 28) + 1).padStart(2, "0")}`.replace("2026-10", i < 28 ? "2026-10" : "2026-11"), { answers: 1 }]));
assert.ok(Object.keys(feel.normalizeStore({ days: many }).days).length <= 45, "feel log keeps a bounded number of days");
assert.equal(feel.STORAGE_KEY, "takken-battle-feel-v1", "feel settings live outside the main study save");

const app = fs.readFileSync("app.js", "utf8");
const mockBody = app.slice(app.indexOf("  function answerMock(index) {"), app.indexOf("  function answer(index) {"));
assert.ok(mockBody.length > 0, "answerMock must exist");
assert.doesNotMatch(mockBody, /FEEL\?\.onAnswer/, "timed exams must not reveal correctness through sound or animation");
const answerBody = app.slice(app.indexOf("  function answer(index) {"), app.indexOf("  function answer(index) {") + 20000);
const saved = answerBody.indexOf("const credited = saveEarnedXp(xpReward)");
assert.ok(saved >= 0 && saved < answerBody.indexOf("xpReward = credited") &&
  answerBody.indexOf("xpReward = credited") < answerBody.indexOf("FEEL?.onAnswer"),
  "feel uses the XP actually credited after merging concurrent saves");
const resetBody = app.slice(app.indexOf("  function resetAll() {"), app.indexOf("  function toggleMarked() {"));
assert.ok(resetBody.indexOf("saveState({ replace: true") < resetBody.indexOf("FEEL?.clearHistory()"),
  "a full reset clears the feel streak history only after the main reset is saved");
const feelSource = fs.readFileSync("feel.js", "utf8");
assert.match(feelSource, /function clearHistory\(\) \{\n    store = normalizeStore\(\{ muted: store\.muted \}\)/,
  "clearing history keeps only the sound preference");
assert.doesNotMatch(feelSource, /new Audio\(|\.mp3|\.wav|\.ogg|fetch\(/, "sounds are synthesized locally without external audio files");
const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.indexOf("feel.js?v=") > 0 && index.indexOf("feel.js?v=") < index.indexOf("app.js?v="), "feel.js loads before app.js");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"feel\.js"/, "feel.js is cached for offline use");

assert.match(app, /elements\.answerDock\.dataset\.result = mockMode \? "" :/, "timed exams keep a neutral answer dock");

const backupBody = app.slice(app.indexOf("  function createSaveBackupAsset() {"), app.indexOf("  function recordSaveBackup("));
assert.ok(backupBody.includes("{ ...SAVE_TRANSFER.createSavePackage(state), ...learningHistory() }"),
  "the JSON backup carries history alongside the integrity-checked state");
assert.match(app, /function learningHistory\(\) \{\s*return \{ feel: FEEL\?\.exportData\?\.\(\), achievements:/);
assert.match(app, /function shareSaveTransfer\(\)[\s\S]*?createSavePackage\(state\), \.\.\.learningHistory\(\)/);
const importBody = app.slice(app.indexOf("  function importSavePackage("), app.indexOf("  let pendingSaveBackupDownload"));
const write = importBody.indexOf("saveState({ replace: true, preserveExposure: true,");
assert.ok(write > 0 && write < importBody.indexOf("applyLearningHistory(parsed,"),
  "the feel record is merged only after the imported study save is written");
assert.doesNotMatch(app, /combo: nextStreak/, "feedback shares the saved combo across subjects");
assert.equal(feel.normalizeStore({ combo: 49 }).combo, 49);
assert.equal(feel.normalizeStore({ combo: 51 }).combo, 51);
const freezeUsed = { day: "2027-01-10", count: 1 };
assert.deepEqual(feel.normalizeStore(feel.normalizeStore({ freezeUsed })).freezeUsed, freezeUsed);
assert.equal(feel.shouldShowResult({ sessionAnswers: 13 }), true, "show deferred results after a timed set");

console.log("Audit-TakkenFeel: OK");
