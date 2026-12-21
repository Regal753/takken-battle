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

const normalized = feel.normalizeStore({ muted: true, days: { "2026-12-21": { answers: "3", correct: 2, xp: -5 }, junk: {} } });
assert.deepEqual(normalized, { version: 1, muted: true, days: { "2026-12-21": { answers: 3, correct: 2, xp: 0 } } });
const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`2026-10-${String((i % 28) + 1).padStart(2, "0")}`.replace("2026-10", i < 28 ? "2026-10" : "2026-11"), { answers: 1 }]));
assert.ok(Object.keys(feel.normalizeStore({ days: many }).days).length <= 45, "feel log keeps a bounded number of days");
assert.equal(feel.STORAGE_KEY, "takken-battle-feel-v1", "feel settings live outside the main study save");

const app = fs.readFileSync("app.js", "utf8");
const mockBody = app.slice(app.indexOf("  function answerMock(index) {"), app.indexOf("  function answer(index) {"));
assert.ok(mockBody.length > 0, "answerMock must exist");
assert.doesNotMatch(mockBody, /FEEL\?\.onAnswer/, "timed exams must not reveal correctness through sound or animation");
const answerBody = app.slice(app.indexOf("  function answer(index) {"), app.indexOf("  function answer(index) {") + 20000);
assert.ok(answerBody.indexOf("if (!saveState())") < answerBody.indexOf("FEEL?.onAnswer"), "feel only reacts after the answer is saved");
const resetBody = app.slice(app.indexOf("  function resetAll() {"), app.indexOf("  function toggleMarked() {"));
assert.ok(resetBody.indexOf("saveState({ replace: true") < resetBody.indexOf("FEEL?.clearHistory()"),
  "a full reset clears the feel streak history only after the main reset is saved");
const feelSource = fs.readFileSync("feel.js", "utf8");
assert.match(feelSource, /function clearHistory\(\) \{\n    store = normalizeStore\(\{ muted: store\.muted, days: \{\} \}\)/,
  "clearing history keeps only the sound preference");
assert.doesNotMatch(feelSource, /new Audio\(|\.mp3|\.wav|\.ogg|fetch\(/, "sounds are synthesized locally without external audio files");
const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.indexOf("feel.js?v=") > 0 && index.indexOf("feel.js?v=") < index.indexOf("app.js?v="), "feel.js loads before app.js");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"feel\.js"/, "feel.js is cached for offline use");

console.log("Audit-TakkenFeel: OK");
