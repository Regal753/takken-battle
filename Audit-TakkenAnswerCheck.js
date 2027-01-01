"use strict";

// 答え合わせの帯（answer-check.js）の判定と、本体のボタンを押して任せる契約を確認する。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const check = require("./answer-check.js");

assert.equal(check.kindFor({ questView: "play", questPlay: "drill" }), "drill");
assert.equal(check.kindFor({ questView: "play", questPlay: "chapter" }), "chapter");
assert.equal(check.kindFor({ questView: "home" }), "", "only the question screen changes how answers are given");
assert.equal(check.kindFor({}), "", "the one-page view keeps the instant answer");
assert.deepEqual(check.sheetButtons({ correct: true, canAskConfidence: true }).map((item) => item.id), ["confident", "uncertain"],
  "a correct answer can still be marked as hesitant");
assert.deepEqual(check.sheetButtons({ correct: true, canAskConfidence: false }).map((item) => item.id), ["next"]);
assert.deepEqual(check.sheetButtons({ correct: false, canAskConfidence: true }).map((item) => item.id), ["next"]);
assert.equal(check.KINDS.drill.next, "#practicalDrillNextButton");
assert.equal(check.KINDS.chapter.next, "#nextButton");

const source = fs.readFileSync("answer-check.js", "utf8");
assert.doesNotMatch(source, /webdriver|state\.forced/, "browser audits exercise the same check flow as learners");
assert.match(source, /is-mock-selected/, "a saved timed answer enables a neutral next action");
assert.match(source, /try \{ button\.click\(\); \} finally \{ state\.bypass = false; \}/, "チェック answers through the app's own choice button");
assert.match(source, /button\.disabled \|\| answered\(kind\)/, "locked choices (forecast or all-choice check first) are left to the app");
assert.doesNotMatch(source, /localStorage|saveState|fetch\(|sendBeacon|innerHTML\s*=(?!\s*`)/, "the band never saves, sends or writes untrusted HTML");
const css = fs.readFileSync("quest-home.css", "utf8");
assert.match(css, /body\.qcheck-on\[data-quest-view="play"\]:not\(\.qcheck-details\) :is\(#practicalDrillFeedback, #feedbackBox\) \{ display: none !important; \}/);
const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.indexOf("answer-check.js?v=") > index.indexOf("quest-home.js?v="), "answer-check.js loads after quest-home.js");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"answer-check\.js"/, "answer-check.js is cached for offline use");

console.log("Audit-TakkenAnswerCheck: OK");
