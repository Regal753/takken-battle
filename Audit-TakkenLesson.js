"use strict";

// レッスン画面（lesson.js）の判定と、正誤・記録を本体の関数に任せる契約を確認する。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const lesson = require("./lesson.js");

assert.equal(lesson.progressRatio({ position: 0, total: 20 }), 0);
assert.equal(lesson.progressRatio({ position: 0, total: 20, answered: true }), 0.05);
assert.equal(lesson.progressRatio({ position: 19, total: 20, answered: true }), 1);
assert.equal(lesson.progressRatio({ position: 30, total: 20, answered: true }), 1, "the bar never overflows");
assert.equal(lesson.progressRatio({ position: 3, total: 0 }), 0, "an empty set shows an empty bar");

assert.deepEqual(lesson.sheetActions(null), []);
assert.deepEqual(lesson.sheetActions({ correct: true, confidence: "" }).map((item) => item.id), ["confident", "uncertain"],
  "a correct answer still records whether the reason could be given");
assert.deepEqual(lesson.sheetActions({ correct: true, confidence: "confident" }).map((item) => item.id), ["next"]);
assert.deepEqual(lesson.sheetActions({ correct: false, confidence: "wrong" }).map((item) => item.id), ["next"]);

const summary = lesson.lessonSummary([
  { id: "a", correct: true }, { id: "b", correct: false }, { id: "c", correct: true }, { id: "b", correct: true }
], 0, 125000);
assert.equal(summary.answered, 3, "a retried question counts once");
assert.equal(summary.correct, 2, "the first answer decides the accuracy");
assert.equal(summary.accuracy, 67);
assert.equal(summary.retried, 1);
assert.equal(summary.time, "2:05");
assert.equal(lesson.completeTitle({ answered: 3, correct: 3, accuracy: 100 }), "パーフェクト！");
assert.equal(lesson.completeTitle({ answered: 5, correct: 4, accuracy: 80 }), "レッスン完了！");
assert.equal(lesson.completeTitle({ answered: 5, correct: 1, accuracy: 20 }), "おつかれさま！");
assert.equal(lesson.PREF_KEY, "takken-battle-lesson-v1", "the screen preference lives outside the main study save");
assert.equal(lesson.QUIZ_LESSON_SIZE, 10, "a unit lesson is ten questions");

const app = fs.readFileSync("app.js", "utf8");
const start = app.indexOf("window.TAKKEN_LESSON_PROVIDER");
const provider = app.slice(start, app.indexOf("  const TOPIC_REFS = {", start));
assert.match(provider, /answer: \(index\) => answerPracticalDrill\(index\)/, "knock answers go through the drill's own save path");
assert.match(provider, /confidence: \(value\) => setPracticalConfidence\(value\)/);
assert.match(provider, /next: \(\) => advancePracticalDrill\(\)/);
assert.match(provider, /forecast: \(value\) => setPracticalForecast\(value\)/);
assert.match(provider, /grounding: active && restrictionGroundingRequired\(drill\)/, "grounding checks stay on the full screen");
assert.match(provider, /answer: \(index\) => answer\(index\)/, "unit questions go through the quiz card's own answer path");
assert.match(provider, /setConfidence\(state\.answered\.id, value\)/, "a hesitant correct answer is recorded through the app");
assert.match(provider, /grounding: Boolean\(question && !answered && isCutCheckLocked\(question\)\)/, "the all-choice check stays on the full screen");
assert.match(provider, /const question = isMockMode\(\) \|\| state\.finished \? null : currentQuestion\(\);/, "never during a timed exam");
assert.doesNotMatch(provider, /saveState\(|state\.[a-zA-Z]+ =/, "the lesson provider never writes the study state itself");
assert.match(app, /if \(force && window\.TAKKEN_LESSON\?\.open\(\)\) return;/, "only a learner-started set opens the lesson screen");

const source = fs.readFileSync("lesson.js", "utf8");
assert.match(source, /root\.navigator\?\.webdriver \|\| readPref\(\)\.classic/, "automation and the classic preference keep the full screen");
assert.match(source, /app\.setAttribute\("inert", ""\)/, "the study screen behind the lesson is inert while it is open");
assert.match(source, /event\.key === "Tab"/, "keyboard focus stays inside the lesson");
assert.match(source, /if \(!after\.attempt\) \{\n\s+\/\/ 保存に失敗/, "a failed save hands the learner back to the full screen");
assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|innerHTML\s*=(?!\s*`)/, "the lesson sends nothing and writes no untrusted HTML");
assert.doesNotMatch(source, /#58cc02|58CC02/i, "no borrowed brand green");

const css = fs.readFileSync("styles.css", "utf8");
assert.match(css, /\.lesson-foot\[data-state="correct"\]/);
assert.match(css, /\.lesson-foot\[data-state="wrong"\]/);
assert.doesNotMatch(css, /#58cc02/i, "no borrowed brand green");
const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.indexOf("lesson.js?v=") > 0 && index.indexOf("lesson.js?v=") < index.indexOf("app.js?v="), "lesson.js loads before app.js");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"lesson\.js"/, "lesson.js is cached for offline use");

console.log("Audit-TakkenLesson: OK");
